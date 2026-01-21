/**
 * Video Analyzer service for CTD Podcast Automation
 * Handles video transcription and analysis using Google Cloud Video Intelligence
 */

import { VideoIntelligenceServiceClient } from '@google-cloud/video-intelligence';
import type { OAuth2Client } from 'google-auth-library';
import type { VideoAnalysis, TranscriptionResult, TranscriptSegment } from '../types';
import { logger } from '../utils/logger';

export class VideoAnalyzerService {
  private client: VideoIntelligenceServiceClient | null = null;

  constructor() {
    // Client will be initialized when needed
  }

  /**
   * Initialize with credentials
   */
  initialize(authClient?: OAuth2Client): void {
    // VideoIntelligenceServiceClient uses application default credentials
    // or can be configured with a service account
    this.client = new VideoIntelligenceServiceClient();
    logger.debug('Video Intelligence service initialized');
  }

  /**
   * Transcribe video from Google Cloud Storage URI
   */
  async transcribeFromGCS(gcsUri: string): Promise<TranscriptionResult> {
    if (!this.client) {
      this.initialize();
    }

    logger.info(`Starting transcription for: ${gcsUri}`);

    const request = {
      inputUri: gcsUri,
      features: ['SPEECH_TRANSCRIPTION'] as const,
      videoContext: {
        speechTranscriptionConfig: {
          languageCode: 'es-US', // Spanish (US) - primary for CTD
          enableAutomaticPunctuation: true,
          enableWordTimeOffsets: true,
          alternativeLanguageCodes: ['en-US'], // Also support English
        },
      },
    };

    const [operation] = await this.client!.annotateVideo(request);
    logger.info('Transcription started, waiting for completion...');

    const [response] = await operation.promise();
    const annotationResults = response.annotationResults?.[0];

    if (!annotationResults?.speechTranscriptions) {
      throw new Error('No transcription results returned');
    }

    const segments: TranscriptSegment[] = [];
    let fullText = '';
    let totalConfidence = 0;
    let segmentCount = 0;

    for (const transcription of annotationResults.speechTranscriptions) {
      for (const alternative of transcription.alternatives || []) {
        if (alternative.transcript) {
          fullText += alternative.transcript + ' ';
          totalConfidence += alternative.confidence || 0;
          segmentCount++;

          // Extract word-level timing if available
          if (alternative.words) {
            const startTime = alternative.words[0]?.startTime;
            const endTime =
              alternative.words[alternative.words.length - 1]?.endTime;

            segments.push({
              startTime: this.parseGoogleDuration(startTime),
              endTime: this.parseGoogleDuration(endTime),
              text: alternative.transcript,
              confidence: alternative.confidence || 0,
            });
          }
        }
      }
    }

    const result: TranscriptionResult = {
      text: fullText.trim(),
      confidence: segmentCount > 0 ? totalConfidence / segmentCount : 0,
      segments,
    };

    logger.info(
      `Transcription completed: ${result.text.length} characters, ${result.confidence.toFixed(2)} confidence`
    );

    return result;
  }

  /**
   * Transcribe video from local file or buffer
   * Note: For large files, upload to GCS first
   */
  async transcribeFromBuffer(
    videoBuffer: Buffer,
    mimeType: string = 'video/mp4'
  ): Promise<TranscriptionResult> {
    if (!this.client) {
      this.initialize();
    }

    logger.info(`Starting transcription for buffer (${videoBuffer.length} bytes)`);

    const request = {
      inputContent: videoBuffer.toString('base64'),
      features: ['SPEECH_TRANSCRIPTION'] as const,
      videoContext: {
        speechTranscriptionConfig: {
          languageCode: 'es-US',
          enableAutomaticPunctuation: true,
          enableWordTimeOffsets: true,
          alternativeLanguageCodes: ['en-US'],
        },
      },
    };

    const [operation] = await this.client!.annotateVideo(request);
    logger.info('Transcription started, waiting for completion...');

    const [response] = await operation.promise();
    const annotationResults = response.annotationResults?.[0];

    if (!annotationResults?.speechTranscriptions) {
      throw new Error('No transcription results returned');
    }

    let fullText = '';
    let totalConfidence = 0;
    let count = 0;

    for (const transcription of annotationResults.speechTranscriptions) {
      for (const alternative of transcription.alternatives || []) {
        if (alternative.transcript) {
          fullText += alternative.transcript + ' ';
          totalConfidence += alternative.confidence || 0;
          count++;
        }
      }
    }

    return {
      text: fullText.trim(),
      confidence: count > 0 ? totalConfidence / count : 0,
    };
  }

  /**
   * Analyze video for labels, objects, and scenes
   */
  async analyzeVideo(gcsUri: string): Promise<VideoAnalysis> {
    if (!this.client) {
      this.initialize();
    }

    logger.info(`Starting video analysis for: ${gcsUri}`);

    // First get transcription
    const transcription = await this.transcribeFromGCS(gcsUri);

    // Then get labels/objects
    const request = {
      inputUri: gcsUri,
      features: ['LABEL_DETECTION', 'SHOT_CHANGE_DETECTION'] as const,
    };

    const [operation] = await this.client!.annotateVideo(request);
    const [response] = await operation.promise();
    const annotationResults = response.annotationResults?.[0];

    // Extract topics from labels
    const topics: string[] = [];
    if (annotationResults?.segmentLabelAnnotations) {
      for (const label of annotationResults.segmentLabelAnnotations) {
        if (label.entity?.description) {
          topics.push(label.entity.description);
        }
      }
    }

    // Extract key moments from shot changes
    const keyMoments: VideoAnalysis['keyMoments'] = [];
    if (annotationResults?.shotAnnotations) {
      for (let i = 0; i < Math.min(annotationResults.shotAnnotations.length, 5); i++) {
        const shot = annotationResults.shotAnnotations[i];
        const startTime = this.parseGoogleDuration(shot.startTimeOffset);
        const endTime = this.parseGoogleDuration(shot.endTimeOffset);

        keyMoments.push({
          timestamp: `${this.formatTimestamp(startTime)}-${this.formatTimestamp(endTime)}`,
          description: `Scene ${i + 1}`,
          significance: i === 0 ? 'high' : 'medium',
        });
      }
    }

    return {
      transcript: transcription.text,
      keyMoments,
      topics: topics.slice(0, 10),
      sentiment: 'neutral', // Would need additional analysis for sentiment
    };
  }

  /**
   * Simple mock transcription for testing without API calls
   */
  async mockTranscribe(filename: string): Promise<TranscriptionResult> {
    logger.warn('Using mock transcription - for testing only');

    return {
      text: `This is a mock transcription for file: ${filename}. In a real scenario, this would contain the actual speech content from the video.`,
      confidence: 0.95,
      segments: [
        {
          startTime: 0,
          endTime: 5,
          text: 'This is a mock transcription.',
          confidence: 0.95,
        },
      ],
    };
  }

  private parseGoogleDuration(duration: unknown): number {
    if (!duration || typeof duration !== 'object') return 0;

    const d = duration as { seconds?: string | number; nanos?: number };
    const seconds = typeof d.seconds === 'string'
      ? parseInt(d.seconds, 10)
      : (d.seconds || 0);
    const nanos = d.nanos || 0;

    return seconds + nanos / 1e9;
  }

  private formatTimestamp(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Check if service is initialized
   */
  isInitialized(): boolean {
    return this.client !== null;
  }
}

export function createVideoAnalyzerService(): VideoAnalyzerService {
  return new VideoAnalyzerService();
}
