/**
 * Google Sheets service for CTD Podcast Automation
 * Handles reading and writing clip data to Google Sheets
 */

import { google, sheets_v4 } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { GoogleConfig, SheetRow, GeneratedCaptions, SheetStatus } from '../types';
import { logger } from '../utils/logger';

// Sheet column mapping (0-indexed) - CTD Content Tracker format
// Columns: Filename | Caption_IG | Caption_LI | Caption_YT_Title | Caption_YT_Description | Caption_TK
const COLUMNS = {
  FILENAME: 0,           // A - Video filename
  CAPTION_IG: 1,         // B - Instagram caption
  CAPTION_LI: 2,         // C - LinkedIn caption
  CAPTION_YT_TITLE: 3,   // D - YouTube title
  CAPTION_YT_DESC: 4,    // E - YouTube description
  CAPTION_TK: 5,         // F - TikTok caption
};

// Column letters for easy reference
const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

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
      range: `${this.config.sheetName}!A2:F`,
    });

    const rows = response.data.values || [];
    logger.info(`Retrieved ${rows.length} rows from sheet`);

    return rows.map((row, index) => this.parseRow(row, index + 2));
  }

  /**
   * Get rows that need processing (Caption_IG is empty)
   */
  async getPendingRows(): Promise<SheetRow[]> {
    const allRows = await this.getAllRows();
    return allRows.filter(
      (row) => !row.captionIG || row.captionIG.trim() === ''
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
      range: `${this.config.sheetName}!A${rowNumber}:F${rowNumber}`,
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
   * Update row status (no-op in current schema, kept for compatibility)
   */
  async updateStatus(_rowNumber: number, _status: string): Promise<void> {
    // No status column in current schema
    logger.debug('Status update skipped - no status column');
  }

  /**
   * Update row with generated captions
   * Columns: B=Caption_IG, C=Caption_LI, D=Caption_YT_Title, E=Caption_YT_Description, F=Caption_TK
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

    // Extract YouTube title (first line or short version)
    const ytTitle = captions.youtube.caption.split('\n')[0].slice(0, 100);

    // Order: IG, LI, YT_Title, YT_Description, TK (columns B, C, D, E, F)
    const values = [
      [
        formatCaption(captions.instagram),    // B - Caption_IG
        formatCaption(captions.linkedin),     // C - Caption_LI
        ytTitle,                              // D - Caption_YT_Title
        formatCaption(captions.youtube),      // E - Caption_YT_Description
        formatCaption(captions.tiktok),       // F - Caption_TK
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!B${rowNumber}:F${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });

    logger.info(`Updated captions for row ${rowNumber}`);
  }

  /**
   * Add a new row for a new clip
   * Columns: Filename | Caption_IG | Caption_LI | Caption_YT_Title | Caption_YT_Description | Caption_TK
   */
  async addRow(
    filename: string,
    _platforms: string = 'IG, LI, YT, TK'
  ): Promise<number> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    // Filename with empty caption columns
    const values = [[filename, '', '', '', '', '']];

    const response = await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A:F`,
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
   * Add a note to a row (no-op in current schema)
   */
  async addNote(_rowNumber: number, _note: string): Promise<void> {
    // No notes column in current schema
    logger.debug('Note skipped - no notes column');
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
        'Caption_IG',
        'Caption_LI',
        'Caption_YT_Title',
        'Caption_YT_Description',
        'Caption_TK',
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A1:F1`,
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
      status: '' as SheetRow['status'],
      platforms: 'IG, LI, YT, TK',
      captionIG: row[COLUMNS.CAPTION_IG] || '',
      captionLI: row[COLUMNS.CAPTION_LI] || '',
      captionYT: row[COLUMNS.CAPTION_YT_DESC] || '',
      captionTK: row[COLUMNS.CAPTION_TK] || '',
      postDate: '',
      notes: '',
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
