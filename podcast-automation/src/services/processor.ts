/**
 * Main processing pipeline for CTD Podcast Automation
 * Orchestrates the full clip processing workflow
 */

import type {
  Config,
  ClipMetadata,
  ProcessingResult,
  DriveFile,
  SheetRow,
} from '../types';
import { GoogleDriveService } from './google-drive';
import { GoogleSheetsService } from './google-sheets';
import { VideoAnalyzerService } from './video-analyzer';
import { CaptionGeneratorService } from './caption-generator';
import { TranscriptionService } from './transcription';
import { logger } from '../utils/logger';

export interface ProcessorServices {
  drive: GoogleDriveService;
  sheets: GoogleSheetsService;
  videoAnalyzer: VideoAnalyzerService;
  captionGenerator: CaptionGeneratorService;
  transcription: TranscriptionService | null;
}

export class ClipProcessor {
  private services: ProcessorServices;
  private config: Config;
  private isInitialized = false;

  constructor(config: Config) {
    this.config = config;

    this.services = {
      drive: new GoogleDriveService(config.google),
      sheets: new GoogleSheetsService(config.google),
      videoAnalyzer: new VideoAnalyzerService(),
      captionGenerator: new CaptionGeneratorService(config.anthropic),
      transcription: config.openai.apiKey
        ? new TranscriptionService(config.openai.apiKey)
        : null,
    };
  }

  /**
   * Initialize all services with authentication
   */
  async initialize(tokenPath?: string): Promise<boolean> {
    logger.header('Initializing CTD Podcast Processor');

    try {
      // Load Drive tokens
      if (tokenPath) {
        const loaded = await this.services.drive.loadTokens(tokenPath);
        if (!loaded) {
          logger.warn('No tokens found. Authorization required.');
          return false;
        }
      }

      // Initialize Sheets with Drive's auth client
      if (this.services.drive.isAuthenticated()) {
        this.services.sheets.initialize(this.services.drive.getAuthClient());
      }

      // Initialize Video Analyzer
      this.services.videoAnalyzer.initialize();

      this.isInitialized = true;
      logger.success('All services initialized');
      return true;
    } catch (error) {
      logger.error('Failed to initialize services', error);
      return false;
    }
  }

  /**
   * Process all pending clips
   */
  async processAllPending(): Promise<ProcessingResult[]> {
    if (!this.isInitialized) {
      throw new Error('Processor not initialized');
    }

    logger.header('Processing Pending Clips');

    const results: ProcessingResult[] = [];
    const pendingRows = await this.services.sheets.getPendingRows();

    logger.info(`Found ${pendingRows.length} pending clips`);

    if (pendingRows.length === 0) {
      logger.info('No clips to process');
      return results;
    }

    const maxClips = this.config.processing.maxClipsPerRun;
    const clipsToProcess = pendingRows.slice(0, maxClips);

    for (let i = 0; i < clipsToProcess.length; i++) {
      const row = clipsToProcess[i];
      logger.info(`Processing clip ${i + 1}/${clipsToProcess.length}: ${row.filename}`);

      const result = await this.processRow(row);
      results.push(result);

      // Add delay between clips
      if (i < clipsToProcess.length - 1) {
        await this.delay(this.config.processing.processDelayMs);
      }
    }

    logger.header('Processing Complete');
    const successCount = results.filter((r) => r.success).length;
    logger.info(`Processed ${results.length} clips: ${successCount} successful, ${results.length - successCount} failed`);

    return results;
  }

  /**
   * Process a single clip by filename
   */
  async processClip(filename: string): Promise<ProcessingResult> {
    if (!this.isInitialized) {
      throw new Error('Processor not initialized');
    }

    logger.header(`Processing: ${filename}`);

    // Find the row in the sheet
    const row = await this.services.sheets.findRowByFilename(filename);

    if (!row) {
      // Check if file exists in Drive and add to sheet
      const files = await this.services.drive.listVideoFiles();
      const file = files.find((f) => f.name === filename);

      if (!file) {
        return {
          success: false,
          clip: this.createClipMetadata(filename, ''),
          error: 'File not found in Drive or Sheet',
          processingTime: 0,
        };
      }

      // Add new row with filename and default platforms
      const rowNumber = await this.services.sheets.addRow(file.name);

      const newRow = await this.services.sheets.getRow(rowNumber);
      if (!newRow) {
        return {
          success: false,
          clip: this.createClipMetadata(filename, file.id),
          error: 'Failed to create sheet row',
          processingTime: 0,
        };
      }

      return this.processRow(newRow);
    }

    return this.processRow(row);
  }

  /**
   * Process a single row from the sheet
   * Downloads video, transcribes with Whisper, generates captions
   */
  private async processRow(row: SheetRow): Promise<ProcessingResult> {
    const startTime = Date.now();
    const clip = this.createClipMetadataFromRow(row);

    try {
      let transcriptText: string;

      // Check if transcription service is available (OpenAI API key configured)
      if (this.services.transcription) {
        // Find file in Drive by filename
        logger.info('Finding video in Drive...');
        const driveFiles = await this.services.drive.listVideoFiles();
        const driveFile = driveFiles.find((f) => f.name === row.filename);

        if (!driveFile) {
          throw new Error(`Video file "${row.filename}" not found in Drive folder`);
        }

        // Download video content
        logger.info('Downloading video from Drive...');
        const videoBuffer = await this.services.drive.getFileContent(driveFile.id);
        logger.info(`Downloaded ${(videoBuffer.length / 1024 / 1024).toFixed(2)} MB`);

        // Transcribe with Whisper
        logger.info('Transcribing video with Whisper...');
        transcriptText = await this.services.transcription.transcribeFromBuffer(
          videoBuffer,
          row.filename
        );
        logger.info(`Transcription complete: ${transcriptText.length} characters`);
      } else {
        // Fallback to mock transcription if no OpenAI API key
        logger.warn('No OpenAI API key configured - using filename-based analysis');
        const mockResult = await this.services.videoAnalyzer.mockTranscribe(row.filename);
        transcriptText = mockResult.text;
      }

      // Generate captions from real transcript
      logger.info('Generating captions with Claude...');
      const captions = await this.services.captionGenerator.generateCaptions(
        transcriptText,
        `Filename: ${row.filename}\nPlatforms: ${row.platforms}`
      );

      // Update sheet with captions
      await this.services.sheets.updateCaptions(row.rowNumber, captions);

      const processingTime = Date.now() - startTime;
      logger.success(`Completed processing ${row.filename} in ${(processingTime / 1000).toFixed(1)}s`);

      return {
        success: true,
        clip: { ...clip, status: 'completed', processedAt: new Date() },
        captions,
        processingTime,
      };
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      logger.error(`Failed to process ${row.filename}: ${errorMessage}`);

      await this.services.sheets.addNote(row.rowNumber, `Error: ${errorMessage}`);

      return {
        success: false,
        clip: { ...clip, status: 'error' },
        error: errorMessage,
        processingTime,
      };
    }
  }

  /**
   * Regenerate captions for a specific row
   */
  async regenerateCaptions(rowNumber: number): Promise<ProcessingResult> {
    if (!this.isInitialized) {
      throw new Error('Processor not initialized');
    }

    const row = await this.services.sheets.getRow(rowNumber);
    if (!row) {
      throw new Error(`Row ${rowNumber} not found`);
    }

    logger.header(`Regenerating captions for row ${rowNumber}`);

    try {
      let transcriptText: string;

      // Check if transcription service is available
      if (this.services.transcription) {
        const driveFiles = await this.services.drive.listVideoFiles();
        const driveFile = driveFiles.find((f) => f.name === row.filename);

        if (driveFile) {
          logger.info('Downloading and transcribing video...');
          const videoBuffer = await this.services.drive.getFileContent(driveFile.id);
          transcriptText = await this.services.transcription.transcribeFromBuffer(
            videoBuffer,
            row.filename
          );
        } else {
          const mockResult = await this.services.videoAnalyzer.mockTranscribe(row.filename);
          transcriptText = mockResult.text;
        }
      } else {
        const mockResult = await this.services.videoAnalyzer.mockTranscribe(row.filename);
        transcriptText = mockResult.text;
      }

      // Generate new captions
      const captions = await this.services.captionGenerator.generateCaptions(
        transcriptText,
        `Filename: ${row.filename}\nPlatforms: ${row.platforms}\n\nNote: Regenerating captions - please provide fresh, different variations.`
      );

      // Update captions
      await this.services.sheets.updateCaptions(rowNumber, captions);
      await this.services.sheets.addNote(rowNumber, 'Captions regenerated');

      logger.success(`Regenerated captions for row ${rowNumber}`);

      return {
        success: true,
        clip: this.createClipMetadataFromRow(row),
        captions,
        processingTime: 0,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await this.services.sheets.addNote(rowNumber, `Regeneration error: ${errorMessage}`);

      return {
        success: false,
        clip: this.createClipMetadataFromRow(row),
        error: errorMessage,
        processingTime: 0,
      };
    }
  }

  /**
   * Sync Drive folder with Sheet
   * Adds any new files from Drive that aren't in the Sheet
   */
  async syncDriveWithSheet(): Promise<{ added: number; existing: number }> {
    if (!this.isInitialized) {
      throw new Error('Processor not initialized');
    }

    logger.header('Syncing Drive with Sheet');

    const driveFiles = await this.services.drive.listVideoFiles();
    const sheetRows = await this.services.sheets.getAllRows();
    const existingFilenames = new Set(sheetRows.map((r) => r.filename));

    let added = 0;
    const existing = existingFilenames.size;

    for (const file of driveFiles) {
      if (!existingFilenames.has(file.name)) {
        await this.services.sheets.addRow(file.name);
        added++;
        logger.info(`Added new file: ${file.name}`);
      }
    }

    logger.info(`Sync complete: ${added} added, ${existing} existing`);
    return { added, existing };
  }

  /**
   * Get processing status summary
   * Status values: Draft | Review | Approved | Scheduled | Posted
   */
  async getStatus(): Promise<{
    total: number;
    draft: number;
    review: number;
    approved: number;
    scheduled: number;
    posted: number;
  }> {
    const rows = await this.services.sheets.getAllRows();

    const status = {
      total: rows.length,
      draft: 0,
      review: 0,
      approved: 0,
      scheduled: 0,
      posted: 0,
    };

    for (const row of rows) {
      switch (row.status) {
        case 'Draft':
          status.draft++;
          break;
        case 'Review':
          status.review++;
          break;
        case 'Approved':
          status.approved++;
          break;
        case 'Scheduled':
          status.scheduled++;
          break;
        case 'Posted':
          status.posted++;
          break;
        default:
          status.draft++; // Empty or unknown = Draft
      }
    }

    return status;
  }

  /**
   * Get the Google authorization URL
   */
  getAuthUrl(): string {
    return this.services.drive.getAuthUrl();
  }

  /**
   * Complete authorization with code
   */
  async authorizeWithCode(code: string, tokenPath?: string): Promise<void> {
    await this.services.drive.authorize(code);
    if (tokenPath) {
      await this.services.drive.saveTokens(tokenPath);
    }
    this.services.sheets.initialize(this.services.drive.getAuthClient());
    this.isInitialized = true;
  }

  private extractFileIdFromLink(link: string): string | null {
    // Handle various Google Drive URL formats
    const patterns = [
      /\/file\/d\/([a-zA-Z0-9_-]+)/,
      /id=([a-zA-Z0-9_-]+)/,
      /^([a-zA-Z0-9_-]+)$/,
    ];

    for (const pattern of patterns) {
      const match = link.match(pattern);
      if (match) return match[1];
    }

    return null;
  }

  private createClipMetadata(filename: string, driveFileId: string): ClipMetadata {
    return {
      id: `clip_${Date.now()}`,
      filename,
      driveFileId,
      uploadedAt: new Date(),
      status: 'pending',
    };
  }

  private createClipMetadataFromRow(row: SheetRow): ClipMetadata {
    // Map sheet status to clip status
    let clipStatus: ClipMetadata['status'] = 'pending';
    if (row.status === 'Review' || row.status === 'Approved' || row.status === 'Scheduled' || row.status === 'Posted') {
      clipStatus = 'completed';
    }

    return {
      id: `clip_${row.rowNumber}`,
      filename: row.filename,
      driveFileId: '',
      uploadedAt: new Date(),
      processedAt: row.postDate ? new Date(row.postDate) : undefined,
      status: clipStatus,
    };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get services for direct access if needed
   */
  getServices(): ProcessorServices {
    return this.services;
  }

  /**
   * Check if processor is initialized
   */
  isReady(): boolean {
    return this.isInitialized;
  }
}

export function createClipProcessor(config: Config): ClipProcessor {
  return new ClipProcessor(config);
}
