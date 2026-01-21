/**
 * CTD Podcast Automation System Types
 */

export interface ClipMetadata {
  id: string;
  filename: string;
  driveFileId: string;
  duration?: number;
  uploadedAt: Date;
  processedAt?: Date;
  status: ClipStatus;
}

export type ClipStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'error'
  | 'regenerating';

export interface VideoAnalysis {
  transcript: string;
  keyMoments: KeyMoment[];
  topics: string[];
  sentiment: 'positive' | 'neutral' | 'negative' | 'mixed';
  speakerCount?: number;
}

export interface KeyMoment {
  timestamp: string;
  description: string;
  significance: 'high' | 'medium' | 'low';
}

export interface GeneratedCaptions {
  instagram: SocialCaption;
  tiktok: SocialCaption;
  youtube: SocialCaption;
  twitter: SocialCaption;
  linkedin: SocialCaption;
}

export interface SocialCaption {
  caption: string;
  hashtags: string[];
  characterCount: number;
  platform: SocialPlatform;
}

export type SocialPlatform =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'twitter'
  | 'linkedin';

export interface SheetRow {
  rowNumber: number;
  filename: string;
  driveLink: string;
  uploadDate: string;
  status: string;
  instagramCaption: string;
  tiktokCaption: string;
  youtubeCaption: string;
  twitterCaption: string;
  linkedinCaption: string;
  processedDate: string;
  notes: string;
}

export interface ProcessingResult {
  success: boolean;
  clip: ClipMetadata;
  captions?: GeneratedCaptions;
  error?: string;
  processingTime: number;
}

export interface Config {
  google: GoogleConfig;
  anthropic: AnthropicConfig;
  processing: ProcessingConfig;
  logging: LoggingConfig;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  driveFolderId: string;
  sheetId: string;
  sheetName: string;
}

export interface AnthropicConfig {
  apiKey: string;
}

export interface ProcessingConfig {
  maxClipsPerRun: number;
  processDelayMs: number;
}

export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string;
  webViewLink: string;
  size?: string;
}

export interface TranscriptionResult {
  text: string;
  confidence: number;
  segments?: TranscriptSegment[];
}

export interface TranscriptSegment {
  startTime: number;
  endTime: number;
  text: string;
  confidence: number;
}
