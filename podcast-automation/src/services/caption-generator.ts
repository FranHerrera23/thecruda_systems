/**
 * Caption Generator service for CTD Podcast Automation
 * Uses Claude to generate social media captions based on video content
 */

import Anthropic from '@anthropic-ai/sdk';
import type { AnthropicConfig, GeneratedCaptions, SocialCaption } from '../types';
import { buildCaptionPrompt, buildAnalysisPrompt } from '../prompts/voice-guidelines';
import { logger } from '../utils/logger';

interface RawCaptionResponse {
  instagram?: { caption?: string; hashtags?: string[] };
  tiktok?: { caption?: string; hashtags?: string[] };
  youtube?: { caption?: string; hashtags?: string[] };
  twitter?: { caption?: string; hashtags?: string[] };
  linkedin?: { caption?: string; hashtags?: string[] };
}

interface VideoAnalysisResponse {
  mainTopic?: string;
  keyMoments?: Array<{
    timestamp?: string;
    description?: string;
    quotable?: string;
  }>;
  emotionalTone?: string;
  targetAudience?: string;
  viralPotential?: string;
  suggestedHooks?: string[];
}

export class CaptionGeneratorService {
  private client: Anthropic;
  private model: string = 'claude-sonnet-4-20250514';

  constructor(config: AnthropicConfig) {
    this.client = new Anthropic({
      apiKey: config.apiKey,
    });
    logger.debug('Caption Generator service initialized');
  }

  /**
   * Generate captions for all social media platforms
   */
  async generateCaptions(
    transcript: string,
    additionalContext?: string
  ): Promise<GeneratedCaptions> {
    logger.info('Generating captions with Claude...');

    const prompt = buildCaptionPrompt(transcript, additionalContext);

    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    // Extract text content from response
    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    // Parse JSON response
    const captions = this.parseResponse(responseText);
    logger.info('Captions generated successfully');

    return captions;
  }

  /**
   * Analyze video content for insights
   */
  async analyzeContent(transcript: string): Promise<VideoAnalysisResponse> {
    logger.info('Analyzing content with Claude...');

    const prompt = buildAnalysisPrompt(transcript);

    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    try {
      // Try to extract JSON from the response
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as VideoAnalysisResponse;
      }
      throw new Error('No JSON found in response');
    } catch (error) {
      logger.error('Failed to parse analysis response', error);
      return {
        mainTopic: 'Unable to analyze',
        suggestedHooks: [],
      };
    }
  }

  /**
   * Regenerate a single platform caption
   */
  async regenerateCaption(
    platform: keyof GeneratedCaptions,
    transcript: string,
    feedback?: string
  ): Promise<SocialCaption> {
    logger.info(`Regenerating ${platform} caption...`);

    let prompt = `Generate ONLY a ${platform} caption for this CTD Podcast clip.

## Video Content
${transcript}`;

    if (feedback) {
      prompt += `\n\n## Feedback on previous version\n${feedback}`;
    }

    prompt += `\n\nReturn ONLY a JSON object with "caption" and "hashtags" fields.`;

    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    try {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]) as { caption?: string; hashtags?: string[] };
        return this.formatCaption(platform, data);
      }
      throw new Error('No JSON found');
    } catch (error) {
      logger.error('Failed to parse regenerated caption', error);
      throw new Error('Failed to generate caption');
    }
  }

  /**
   * Improve an existing caption based on feedback
   */
  async improveCaption(
    platform: keyof GeneratedCaptions,
    existingCaption: string,
    feedback: string
  ): Promise<SocialCaption> {
    logger.info(`Improving ${platform} caption based on feedback...`);

    const prompt = `Improve this ${platform} caption for CTD Podcast based on the feedback provided.

## Current Caption
${existingCaption}

## Feedback
${feedback}

## Instructions
- Maintain the CTD Podcast voice and style
- Address the specific feedback
- Keep it platform-appropriate

Return ONLY a JSON object with "caption" and "hashtags" fields.`;

    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    try {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]) as { caption?: string; hashtags?: string[] };
        return this.formatCaption(platform, data);
      }
      throw new Error('No JSON found');
    } catch (error) {
      logger.error('Failed to parse improved caption', error);
      throw new Error('Failed to improve caption');
    }
  }

  private parseResponse(responseText: string): GeneratedCaptions {
    try {
      // Try to extract JSON from the response
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const data = JSON.parse(jsonMatch[0]) as RawCaptionResponse;

      return {
        instagram: this.formatCaption('instagram', data.instagram || {}),
        tiktok: this.formatCaption('tiktok', data.tiktok || {}),
        youtube: this.formatCaption('youtube', data.youtube || {}),
        twitter: this.formatCaption('twitter', data.twitter || {}),
        linkedin: this.formatCaption('linkedin', data.linkedin || {}),
      };
    } catch (error) {
      logger.error('Failed to parse caption response', error);
      throw new Error('Failed to parse generated captions');
    }
  }

  private formatCaption(
    platform: keyof GeneratedCaptions,
    data: { caption?: string; hashtags?: string[] }
  ): SocialCaption {
    const caption = data.caption || '';
    const hashtags = (data.hashtags || []).map((h: string) =>
      h.startsWith('#') ? h.slice(1) : h
    );

    return {
      caption,
      hashtags,
      characterCount: caption.length,
      platform,
    };
  }

  /**
   * Set the model to use
   */
  setModel(model: string): void {
    this.model = model;
  }

  /**
   * Get current model
   */
  getModel(): string {
    return this.model;
  }
}

export function createCaptionGeneratorService(
  config: AnthropicConfig
): CaptionGeneratorService {
  return new CaptionGeneratorService(config);
}
