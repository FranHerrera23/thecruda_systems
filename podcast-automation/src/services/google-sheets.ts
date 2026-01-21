/**
 * Google Sheets service for CTD Podcast Automation
 * Handles reading and writing clip data to Google Sheets
 */

import { google, sheets_v4 } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { GoogleConfig, SheetRow, GeneratedCaptions } from '../types';
import { logger } from '../utils/logger';

// Sheet column mapping (0-indexed)
const COLUMNS = {
  FILENAME: 0,
  DRIVE_LINK: 1,
  UPLOAD_DATE: 2,
  STATUS: 3,
  INSTAGRAM_CAPTION: 4,
  TIKTOK_CAPTION: 5,
  YOUTUBE_CAPTION: 6,
  TWITTER_CAPTION: 7,
  LINKEDIN_CAPTION: 8,
  PROCESSED_DATE: 9,
  NOTES: 10,
};

// Column letters for easy reference
const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

export class GoogleSheetsService {
  private sheets: sheets_v4.Sheets | null = null;
  private config: GoogleConfig;

  constructor(config: GoogleConfig) {
    this.config = config;
  }

  /**
   * Initialize sheets with OAuth client
   */
  initialize(authClient: OAuth2Client): void {
    this.sheets = google.sheets({ version: 'v4', auth: authClient });
    logger.debug('Google Sheets service initialized');
  }

  /**
   * Get all rows from the sheet
   */
  async getAllRows(): Promise<SheetRow[]> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A2:K`,
    });

    const rows = response.data.values || [];
    logger.info(`Retrieved ${rows.length} rows from sheet`);

    return rows.map((row, index) => this.parseRow(row, index + 2));
  }

  /**
   * Get rows that need processing (status = 'pending' or empty)
   */
  async getPendingRows(): Promise<SheetRow[]> {
    const allRows = await this.getAllRows();
    return allRows.filter(
      (row) => !row.status || row.status.toLowerCase() === 'pending'
    );
  }

  /**
   * Get a specific row by row number
   */
  async getRow(rowNumber: number): Promise<SheetRow | null> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A${rowNumber}:K${rowNumber}`,
    });

    const rows = response.data.values || [];
    if (rows.length === 0) {
      return null;
    }

    return this.parseRow(rows[0], rowNumber);
  }

  /**
   * Find row by filename
   */
  async findRowByFilename(filename: string): Promise<SheetRow | null> {
    const allRows = await this.getAllRows();
    return allRows.find((row) => row.filename === filename) || null;
  }

  /**
   * Update row status
   */
  async updateStatus(rowNumber: number, status: string): Promise<void> {
    await this.updateCell(rowNumber, COLUMNS.STATUS, status);
    logger.debug(`Updated row ${rowNumber} status to: ${status}`);
  }

  /**
   * Update row with generated captions
   */
  async updateCaptions(
    rowNumber: number,
    captions: GeneratedCaptions
  ): Promise<void> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const formatCaption = (caption: { caption: string; hashtags: string[] }) => {
      return `${caption.caption}\n\n${caption.hashtags.map((h) => `#${h}`).join(' ')}`;
    };

    const values = [
      [
        formatCaption(captions.instagram),
        formatCaption(captions.tiktok),
        formatCaption(captions.youtube),
        formatCaption(captions.twitter),
        formatCaption(captions.linkedin),
        new Date().toISOString().split('T')[0],
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!E${rowNumber}:J${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });

    logger.info(`Updated captions for row ${rowNumber}`);
  }

  /**
   * Add a new row for a new clip
   */
  async addRow(
    filename: string,
    driveLink: string,
    uploadDate: string
  ): Promise<number> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const values = [[filename, driveLink, uploadDate, 'pending', '', '', '', '', '', '', '']];

    const response = await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A:K`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });

    const updatedRange = response.data.updates?.updatedRange || '';
    const rowMatch = updatedRange.match(/!A(\d+)/);
    const rowNumber = rowMatch ? parseInt(rowMatch[1], 10) : -1;

    logger.info(`Added new row ${rowNumber} for ${filename}`);
    return rowNumber;
  }

  /**
   * Update a single cell
   */
  async updateCell(
    rowNumber: number,
    column: number,
    value: string
  ): Promise<void> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const columnLetter = COLUMN_LETTERS[column];
    const range = `${this.config.sheetName}!${columnLetter}${rowNumber}`;

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range,
      valueInputOption: 'RAW',
      requestBody: { values: [[value]] },
    });
  }

  /**
   * Add a note to a row
   */
  async addNote(rowNumber: number, note: string): Promise<void> {
    const existingRow = await this.getRow(rowNumber);
    const existingNotes = existingRow?.notes || '';
    const timestamp = new Date().toISOString().split('T')[0];
    const newNote = existingNotes
      ? `${existingNotes}\n[${timestamp}] ${note}`
      : `[${timestamp}] ${note}`;

    await this.updateCell(rowNumber, COLUMNS.NOTES, newNote);
    logger.debug(`Added note to row ${rowNumber}`);
  }

  /**
   * Setup sheet headers if not present
   */
  async setupHeaders(): Promise<void> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const headers = [
      [
        'Filename',
        'Drive Link',
        'Upload Date',
        'Status',
        'Instagram Caption',
        'TikTok Caption',
        'YouTube Caption',
        'Twitter Caption',
        'LinkedIn Caption',
        'Processed Date',
        'Notes',
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A1:K1`,
      valueInputOption: 'RAW',
      requestBody: { values: headers },
    });

    logger.info('Sheet headers set up');
  }

  /**
   * Check if sheet has headers
   */
  async hasHeaders(): Promise<boolean> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A1:A1`,
    });

    const values = response.data.values || [];
    return values.length > 0 && values[0][0] === 'Filename';
  }

  private parseRow(row: string[], rowNumber: number): SheetRow {
    return {
      rowNumber,
      filename: row[COLUMNS.FILENAME] || '',
      driveLink: row[COLUMNS.DRIVE_LINK] || '',
      uploadDate: row[COLUMNS.UPLOAD_DATE] || '',
      status: row[COLUMNS.STATUS] || '',
      instagramCaption: row[COLUMNS.INSTAGRAM_CAPTION] || '',
      tiktokCaption: row[COLUMNS.TIKTOK_CAPTION] || '',
      youtubeCaption: row[COLUMNS.YOUTUBE_CAPTION] || '',
      twitterCaption: row[COLUMNS.TWITTER_CAPTION] || '',
      linkedinCaption: row[COLUMNS.LINKEDIN_CAPTION] || '',
      processedDate: row[COLUMNS.PROCESSED_DATE] || '',
      notes: row[COLUMNS.NOTES] || '',
    };
  }

  /**
   * Check if service is initialized
   */
  isInitialized(): boolean {
    return this.sheets !== null;
  }
}

export function createGoogleSheetsService(
  config: GoogleConfig
): GoogleSheetsService {
  return new GoogleSheetsService(config);
}
