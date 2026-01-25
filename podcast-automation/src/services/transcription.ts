/**
 * Transcription service using OpenAI Whisper
 * Downloads video from Google Drive and transcribes audio
 */

import OpenAI from 'openai';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../utils/logger';

export class TranscriptionService {
  private openai: OpenAI;
  private tempDir: string;

  constructor(apiKey: string) {
    this.openai = new OpenAI({ apiKey });
    this.tempDir = path.join(os.tmpdir(), 'ctd-transcription');

    // Ensure temp directory exists
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }

    logger.debug('Transcription service initialized');
  }

  /**
   * Transcribe video from a buffer (downloaded from Google Drive)
   */
  async transcribeFromBuffer(
    buffer: Buffer,
    filename: string
  ): Promise<string> {
    const tempPath = path.join(this.tempDir, filename);

    try {
      // Write buffer to temp file
      fs.writeFileSync(tempPath, buffer);
      logger.info(`Transcribing: ${filename}`);

      // Send to Whisper API
      const transcription = await this.openai.audio.transcriptions.create({
        file: fs.createReadStream(tempPath),
        model: 'whisper-1',
        language: 'es', // Spanish - change if needed
        response_format: 'text',
      });

      logger.info(`Transcription complete: ${transcription.length} characters`);
      return transcription;
    } finally {
      // Clean up temp file
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    }
  }

  /**
   * Transcribe from file path
   */
  async transcribeFromFile(filePath: string): Promise<string> {
    logger.info(`Transcribing file: ${filePath}`);

    const transcription = await this.openai.audio.transcriptions.create({
      file: fs.createReadStream(filePath),
      model: 'whisper-1',
      language: 'es',
      response_format: 'text',
    });

    logger.info(`Transcription complete: ${transcription.length} characters`);
    return transcription;
  }

  /**
   * Clean up temp directory
   */
  cleanup(): void {
    try {
      const files = fs.readdirSync(this.tempDir);
      for (const file of files) {
        fs.unlinkSync(path.join(this.tempDir, file));
      }
    } catch (error) {
      logger.warn('Failed to cleanup temp directory', error);
    }
  }
}

export function createTranscriptionService(apiKey: string): TranscriptionService {
  return new TranscriptionService(apiKey);
}
