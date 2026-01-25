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
  instagram: SocialCaption;  // IG
  linkedin: SocialCaption;   // LI
  youtube: SocialCaption;    // YT
  tiktok: SocialCaption;     // TK
}

export interface SocialCaption {
  caption: string;
  hashtags: string[];
  characterCount: number;
  platform: SocialPlatform;
}

export type SocialPlatform =
  | 'instagram'   // IG
  | 'linkedin'    // LI
  | 'youtube'     // YT
  | 'tiktok';     // TK

export interface SheetRow {
  rowNumber: number;
  filename: string;
  status: SheetStatus;
  platforms: string;  // Comma-separated: IG, LI, YT, TK
  captionIG: string;
  captionLI: string;
  captionYT: string;
  captionTK: string;
  postDate: string;
  notes: string;
}

export type SheetStatus = 'Draft' | 'Review' | 'Approved' | 'Scheduled' | 'Posted' | '';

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
  openai: OpenAIConfig;
  processing: ProcessingConfig;
  logging: LoggingConfig;
}

export interface OpenAIConfig {
  apiKey: string;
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
