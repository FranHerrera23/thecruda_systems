/**
 * Video Analyzer service for CTD Podcast Automation
 * Simplified version - uses filename-based analysis
 * Video Intelligence API integration can be added later if needed
 */

import type { VideoAnalysis, TranscriptionResult, TranscriptSegment } from '../types';
import { logger } from '../utils/logger';

export class VideoAnalyzerService {
  private initialized: boolean = false;

  constructor() {
    // Service will be initialized when needed
  }

  /**
   * Initialize the service
   */
  initialize(): void {
    this.initialized = true;
    logger.debug('Video Analyzer service initialized');
  }

  /**
   * Analyze video based on filename
   * For now, this extracts context from the filename
   * Full video transcription can be added later with Google Cloud Video Intelligence
   */
  async analyzeFromFilename(filename: string): Promise<VideoAnalysis> {
    logger.info(`Analyzing video context from filename: ${filename}`);

    // Extract meaningful info from filename
    const cleanName = filename
      .replace(/\.[^/.]+$/, '') // Remove extension
      .replace(/[-_]/g, ' ')     // Replace dashes/underscores with spaces
      .replace(/\d{4}-\d{2}-\d{2}/g, '') // Remove dates
      .trim();

    return {
      transcript: `CTD Podcast clip: ${cleanName}`,
      keyMoments: [],
      topics: this.extractTopicsFromFilename(cleanName),
      sentiment: 'positive',
    };
  }

  /**
   * Extract potential topics from filename
   */
  private extractTopicsFromFilename(name: string): string[] {
    const topics: string[] = [];
    const lowerName = name.toLowerCase();

    // Common podcast topics
    const topicKeywords: Record<string, string> = {
      'business': 'business',
      'entrepreneur': 'entrepreneurship',
      'startup': 'startups',
      'success': 'success mindset',
      'money': 'finance',
      'invest': 'investing',
      'marketing': 'marketing',
      'sales': 'sales',
      'growth': 'growth',
      'leadership': 'leadership',
      'motivation': 'motivation',
      'mindset': 'mindset',
      'health': 'health',
      'fitness': 'fitness',
      'tech': 'technology',
      'ai': 'artificial intelligence',
      'crypto': 'cryptocurrency',
      'real estate': 'real estate',
    };

    for (const [keyword, topic] of Object.entries(topicKeywords)) {
      if (lowerName.includes(keyword)) {
        topics.push(topic);
      }
    }

    // If no topics found, add general ones
    if (topics.length === 0) {
      topics.push('podcast', 'conversation', 'insights');
    }

    return topics.slice(0, 5);
  }

  /**
   * Mock transcription for testing
   */
  async mockTranscribe(filename: string): Promise<TranscriptionResult> {
    logger.info(`Creating context for: ${filename}`);

    const cleanName = filename
      .replace(/\.[^/.]+$/, '')
      .replace(/[-_]/g, ' ')
      .trim();

    return {
      text: `CTD Podcast discussion about: ${cleanName}`,
      confidence: 0.95,
      segments: [
        {
          startTime: 0,
          endTime: 60,
          text: `CTD Podcast clip: ${cleanName}`,
          confidence: 0.95,
        },
      ],
    };
  }

  /**
   * Check if service is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }
}

export function createVideoAnalyzerService(): VideoAnalyzerService {
  return new VideoAnalyzerService();
}
