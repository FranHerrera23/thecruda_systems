/**
 * Google Sheets service for CTD Podcast Automation
 * Handles reading and writing clip data to Google Sheets
 */

import { google, sheets_v4 } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { GoogleConfig, SheetRow, GeneratedCaptions, SheetStatus } from '../types';
import { logger } from '../utils/logger';

// Sheet column mapping (0-indexed) - matches CTD Content Tracker format
// Columns: Filename | Status | Platforms | Caption_IG | Caption_LI | Caption_YT | Caption_TK | Post_Date | Notes
const COLUMNS = {
  FILENAME: 0,        // A
  STATUS: 1,          // B - Draft | Review | Approved | Scheduled | Posted
  PLATFORMS: 2,       // C - Comma-separated: IG, LI, YT, TK
  CAPTION_IG: 3,      // D - Instagram caption
  CAPTION_LI: 4,      // E - LinkedIn caption
  CAPTION_YT: 5,      // F - YouTube caption
  CAPTION_TK: 6,      // G - TikTok caption
  POST_DATE: 7,       // H - Date posted/scheduled
  NOTES: 8,           // I - Notes for Claude Code flags or manual context
};

// Column letters for easy reference
const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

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
      range: `${this.config.sheetName}!A2:I`,
    });

    const rows = response.data.values || [];
    logger.info(`Retrieved ${rows.length} rows from sheet`);

    return rows.map((row, index) => this.parseRow(row, index + 2));
  }

  /**
   * Get rows that need processing (status = 'Draft' or empty)
   */
  async getPendingRows(): Promise<SheetRow[]> {
    const allRows = await this.getAllRows();
    return allRows.filter(
      (row) => !row.status || row.status === 'Draft'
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
      range: `${this.config.sheetName}!A${rowNumber}:I${rowNumber}`,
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
   * Columns: D=Caption_IG, E=Caption_LI, F=Caption_YT, G=Caption_TK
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

    // Order: IG, LI, YT, TK (columns D, E, F, G)
    const values = [
      [
        formatCaption(captions.instagram),
        formatCaption(captions.linkedin),
        formatCaption(captions.youtube),
        formatCaption(captions.tiktok),
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!D${rowNumber}:G${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });

    // Also update status to Review after generating captions
    await this.updateStatus(rowNumber, 'Review');

    logger.info(`Updated captions for row ${rowNumber}`);
  }

  /**
   * Add a new row for a new clip
   * Columns: Filename | Status | Platforms | Caption_IG | Caption_LI | Caption_YT | Caption_TK | Post_Date | Notes
   */
  async addRow(
    filename: string,
    platforms: string = 'IG, LI, YT, TK'
  ): Promise<number> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    // Default status is Draft, all caption columns empty
    const values = [[filename, 'Draft', platforms, '', '', '', '', '', '']];

    const response = await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A:I`,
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
   * Matches CTD Content Tracker format
   */
  async setupHeaders(): Promise<void> {
    if (!this.sheets) {
      throw new Error('Sheets not initialized');
    }

    const headers = [
      [
        'Filename',
        'Status',
        'Platforms',
        'Caption_IG',
        'Caption_LI',
        'Caption_YT',
        'Caption_TK',
        'Post_Date',
        'Notes',
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!A1:I1`,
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
      status: (row[COLUMNS.STATUS] || '') as SheetRow['status'],
      platforms: row[COLUMNS.PLATFORMS] || 'IG, LI, YT, TK',
      captionIG: row[COLUMNS.CAPTION_IG] || '',
      captionLI: row[COLUMNS.CAPTION_LI] || '',
      captionYT: row[COLUMNS.CAPTION_YT] || '',
      captionTK: row[COLUMNS.CAPTION_TK] || '',
      postDate: row[COLUMNS.POST_DATE] || '',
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
