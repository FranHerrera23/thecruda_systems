/**
 * Configuration loader for CTD Podcast Automation
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import type { Config } from '../types';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function getEnvVar(key: string, required = true): string {
  const value = process.env[key];
  if (required && !value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value || '';
}

function getEnvVarNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? defaultValue : parsed;
}

export function loadConfig(): Config {
  return {
    google: {
      clientId: getEnvVar('GOOGLE_CLIENT_ID'),
      clientSecret: getEnvVar('GOOGLE_CLIENT_SECRET'),
      redirectUri: getEnvVar('GOOGLE_REDIRECT_URI'),
      driveFolderId: getEnvVar('GOOGLE_DRIVE_FOLDER_ID'),
      sheetId: getEnvVar('GOOGLE_SHEET_ID'),
      sheetName: getEnvVar('GOOGLE_SHEET_NAME', false) || 'Clips',
    },
    anthropic: {
      apiKey: getEnvVar('ANTHROPIC_API_KEY'),
    },
    openai: {
      apiKey: getEnvVar('OPENAI_API_KEY', false) || '',
    },
    processing: {
      maxClipsPerRun: getEnvVarNumber('MAX_CLIPS_PER_RUN', 10),
      processDelayMs: getEnvVarNumber('PROCESS_DELAY_MS', 2000),
    },
    logging: {
      level: (process.env.LOG_LEVEL as Config['logging']['level']) || 'info',
    },
  };
}

export function validateConfig(config: Config): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Validate Google config
  if (!config.google.clientId) {
    errors.push('GOOGLE_CLIENT_ID is required');
  }
  if (!config.google.clientSecret) {
    errors.push('GOOGLE_CLIENT_SECRET is required');
  }
  if (!config.google.driveFolderId) {
    errors.push('GOOGLE_DRIVE_FOLDER_ID is required');
  }
  if (!config.google.sheetId) {
    errors.push('GOOGLE_SHEET_ID is required');
  }

  // Validate Anthropic config
  if (!config.anthropic.apiKey) {
    errors.push('ANTHROPIC_API_KEY is required');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function getConfigSummary(config: Config): string {
  return `
Configuration Summary:
----------------------
Google Drive Folder: ${config.google.driveFolderId ? '***' + config.google.driveFolderId.slice(-6) : 'Not set'}
Google Sheet ID: ${config.google.sheetId ? '***' + config.google.sheetId.slice(-6) : 'Not set'}
Sheet Name: ${config.google.sheetName}
Max Clips Per Run: ${config.processing.maxClipsPerRun}
Process Delay: ${config.processing.processDelayMs}ms
Log Level: ${config.logging.level}
Anthropic API: ${config.anthropic.apiKey ? 'Configured' : 'Not set'}
`.trim();
}

// Export singleton config
let configInstance: Config | null = null;

export function getConfig(): Config {
  if (!configInstance) {
    configInstance = loadConfig();
  }
  return configInstance;
}

export function resetConfig(): void {
  configInstance = null;
}
