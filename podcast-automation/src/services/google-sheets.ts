/**
 * Google Sheets service for CTD Podcast Automation
 * Handles reading and writing clip data to Google Sheets
 */

import { google, sheets_v4 } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { GoogleConfig, SheetRow, GeneratedCaptions, SheetStatus } from '../types';
import { logger } from '../utils/logger';

// Sheet column mapping (0-indexed) - matches CTD Content Tracker ACTUAL format
// Columns: Filename | Episode_Number | Guest_Name | Guest_Company | Topic_Hook | Duration | Platforms | Caption_IG | Caption_LI | Caption_YT_Title | Caption_YT_Description | Caption_TK | Status
const COLUMNS = {
  FILENAME: 0,              // A
  EPISODE_NUMBER: 1,        // B
  GUEST_NAME: 2,            // C
  GUEST_COMPANY: 3,         // D
  TOPIC_HOOK: 4,            // E
  DURATION: 5,              // F
  PLATFORMS: 6,             // G
  CAPTION_IG: 7,            // H - Instagram caption
  CAPTION_LI: 8,            // I - LinkedIn caption
  CAPTION_YT_TITLE: 9,      // J - YouTube title
  CAPTION_YT_DESC: 10,      // K - YouTube description
  CAPTION_TK: 11,           // L - TikTok caption
  STATUS: 12,               // M - Status
};

// Column letters for easy reference
const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];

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
      range: `${this.config.sheetName}!A2:M`,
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
   * Columns: H=Caption_IG, I=Caption_LI, J=Caption_YT_Title, K=Caption_YT_Description, L=Caption_TK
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

    // Order: IG, LI, YT_Title, YT_Description, TK (columns H, I, J, K, L)
    const values = [
      [
        formatCaption(captions.instagram),    // H - Caption_IG
        formatCaption(captions.linkedin),     // I - Caption_LI
        captions.youtube.caption.split('\n')[0] || captions.youtube.caption, // J - Caption_YT_Title (first line)
        formatCaption(captions.youtube),      // K - Caption_YT_Description
        formatCaption(captions.tiktok),       // L - Caption_TK
      ],
    ];

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.config.sheetId,
      range: `${this.config.sheetName}!H${rowNumber}:L${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });

    // Also update status to Review after generating captions (column M)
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
