/**
 * CTD Podcast Automation System
 * Main entry point and exports
 */

// Types
export * from './types';

// Configuration
export { loadConfig, validateConfig, getConfig, getConfigSummary } from './config';

// Services
export { GoogleDriveService, createGoogleDriveService } from './services/google-drive';
export { GoogleSheetsService, createGoogleSheetsService } from './services/google-sheets';
export { VideoAnalyzerService, createVideoAnalyzerService } from './services/video-analyzer';
export { CaptionGeneratorService, createCaptionGeneratorService } from './services/caption-generator';
export { ClipProcessor, createClipProcessor } from './services/processor';

// Utilities
export { logger, createLogger } from './utils/logger';

// Prompts
export {
  JP_ROMERO_VOICE_BRIEF,
  CAPTION_GENERATION_PROMPT,
  VIDEO_ANALYSIS_PROMPT,
  buildCaptionPrompt,
  buildAnalysisPrompt,
} from './prompts/voice-guidelines';
