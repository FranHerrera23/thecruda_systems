/**
 * Google Drive service for CTD Podcast Automation
 * Handles file listing, downloading, and management from Google Drive
 */

import { google, drive_v3 } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';
import type { GoogleConfig, DriveFile } from '../types';
import { logger } from '../utils/logger';

export class GoogleDriveService {
  private drive: drive_v3.Drive | null = null;
  private config: GoogleConfig;
  private oauth2Client;

  constructor(config: GoogleConfig) {
    this.config = config;
    this.oauth2Client = new google.auth.OAuth2(
      config.clientId,
      config.clientSecret,
      config.redirectUri
    );
  }

  /**
   * Get authorization URL for OAuth2 flow
   */
  getAuthUrl(): string {
    return this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/spreadsheets',
      ],
    });
  }

  /**
   * Exchange authorization code for tokens
   */
  async authorize(code: string): Promise<void> {
    const { tokens } = await this.oauth2Client.getToken(code);
    this.oauth2Client.setCredentials(tokens);
    this.initializeDrive();
    logger.info('Successfully authorized with Google Drive');
  }

  /**
   * Set credentials directly (for token refresh)
   */
  setCredentials(tokens: { access_token?: string; refresh_token?: string }): void {
    this.oauth2Client.setCredentials(tokens);
    this.initializeDrive();
  }

  /**
   * Load tokens from file
   */
  async loadTokens(tokenPath: string): Promise<boolean> {
    try {
      if (fs.existsSync(tokenPath)) {
        const tokens = JSON.parse(fs.readFileSync(tokenPath, 'utf-8'));
        this.setCredentials(tokens);
        logger.debug('Loaded tokens from file');
        return true;
      }
    } catch (error) {
      logger.warn('Failed to load tokens', error);
    }
    return false;
  }

  /**
   * Save tokens to file
   */
  async saveTokens(tokenPath: string): Promise<void> {
    const tokens = this.oauth2Client.credentials;
    fs.writeFileSync(tokenPath, JSON.stringify(tokens, null, 2));
    logger.debug('Saved tokens to file');
  }

  private initializeDrive(): void {
    this.drive = google.drive({ version: 'v3', auth: this.oauth2Client });
  }

  /**
   * List video files in the configured Drive folder
   */
  async listVideoFiles(): Promise<DriveFile[]> {
    if (!this.drive) {
      throw new Error('Drive not initialized. Please authorize first.');
    }

    const response = await this.drive.files.list({
      q: `'${this.config.driveFolderId}' in parents and (mimeType contains 'video/' or mimeType = 'video/mp4' or mimeType = 'video/quicktime') and trashed = false`,
      fields: 'files(id, name, mimeType, createdTime, webViewLink, size)',
      orderBy: 'createdTime desc',
      pageSize: 100,
    });

    const files = response.data.files || [];
    logger.info(`Found ${files.length} video files in Drive folder`);

    return files.map((file) => ({
      id: file.id || '',
      name: file.name || '',
      mimeType: file.mimeType || '',
      createdTime: file.createdTime || '',
      webViewLink: file.webViewLink || '',
      size: file.size || undefined,
    }));
  }

  /**
   * Get a specific file by ID
   */
  async getFile(fileId: string): Promise<DriveFile | null> {
    if (!this.drive) {
      throw new Error('Drive not initialized. Please authorize first.');
    }

    try {
      const response = await this.drive.files.get({
        fileId,
        fields: 'id, name, mimeType, createdTime, webViewLink, size',
      });

      const file = response.data;
      return {
        id: file.id || '',
        name: file.name || '',
        mimeType: file.mimeType || '',
        createdTime: file.createdTime || '',
        webViewLink: file.webViewLink || '',
        size: file.size || undefined,
      };
    } catch (error) {
      logger.error(`Failed to get file ${fileId}`, error);
      return null;
    }
  }

  /**
   * Download a file to local path
   */
  async downloadFile(fileId: string, destPath: string): Promise<string> {
    if (!this.drive) {
      throw new Error('Drive not initialized. Please authorize first.');
    }

    const dir = path.dirname(destPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const response = await this.drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'stream' }
    );

    return new Promise((resolve, reject) => {
      const dest = fs.createWriteStream(destPath);
      response.data
        .on('end', () => {
          logger.info(`Downloaded file to ${destPath}`);
          resolve(destPath);
        })
        .on('error', (err: Error) => {
          logger.error('Download failed', err);
          reject(err);
        })
        .pipe(dest);
    });
  }

  /**
   * Get file content as buffer (for smaller files)
   */
  async getFileContent(fileId: string): Promise<Buffer> {
    if (!this.drive) {
      throw new Error('Drive not initialized. Please authorize first.');
    }

    const response = await this.drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'arraybuffer' }
    );

    return Buffer.from(response.data as ArrayBuffer);
  }

  /**
   * Get shareable link for a file
   */
  getShareableLink(fileId: string): string {
    return `https://drive.google.com/file/d/${fileId}/view`;
  }

  /**
   * Check if service is authenticated
   */
  isAuthenticated(): boolean {
    return this.drive !== null && !!this.oauth2Client.credentials.access_token;
  }

  /**
   * Get OAuth2 client for use with other Google services
   */
  getAuthClient() {
    return this.oauth2Client;
  }
}

export function createGoogleDriveService(config: GoogleConfig): GoogleDriveService {
  return new GoogleDriveService(config);
}
