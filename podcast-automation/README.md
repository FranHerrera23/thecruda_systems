# CTD Podcast Automation System

Automated clip processing and social media caption generation for the CTD (Conversaciones Tan Divertidas) Podcast.

## Features

- **Google Drive Integration**: Automatically monitors a Drive folder for new video clips
- **Video Transcription**: Transcribes video content using Google Cloud Video Intelligence
- **AI-Powered Captions**: Generates platform-specific captions using Claude
- **Google Sheets Tracking**: Maintains a spreadsheet with all clips and their captions
- **Multi-Platform Support**: Instagram, TikTok, YouTube, Twitter, and LinkedIn

## Setup

### Prerequisites

- Node.js 18+
- Google Cloud project with Drive and Sheets API enabled
- Anthropic API key
- Google OAuth2 credentials

### Installation

```bash
cd podcast-automation
npm install
```

### Configuration

1. Copy the environment template:
   ```bash
   cp .env.example .env
   ```

2. Fill in your credentials in `.env`:
   ```env
   GOOGLE_CLIENT_ID=your-client-id
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3000/oauth2callback
   GOOGLE_DRIVE_FOLDER_ID=your-drive-folder-id
   GOOGLE_SHEET_ID=your-spreadsheet-id
   ANTHROPIC_API_KEY=your-anthropic-key
   ```

3. Run setup to verify configuration:
   ```bash
   npm run setup
   ```

4. Authenticate with Google:
   ```bash
   npm run setup -- --auth
   ```
   Follow the URL and enter the authorization code.

## CLI Commands

### Setup & Configuration

```bash
# Verify configuration
npm run setup

# Start OAuth flow
npm run setup -- --auth

# Complete OAuth with code
npm run dev auth --code=YOUR_CODE
```

### Processing Clips

```bash
# Process all pending clips
npm run process-clips

# Process with a limit
npm run process-clips -- -n 5

# Process a single clip
npm run process-clip -- "clip-name.mp4"
```

### Regenerating Captions

```bash
# Regenerate captions for row 5
npm run regenerate -- --row=5
```

### Other Commands

```bash
# Check status
npm run dev status

# Sync Drive with Sheet
npm run dev sync
```

## Project Structure

```
podcast-automation/
├── src/
│   ├── index.ts              # Main exports
│   ├── cli/
│   │   └── index.ts          # CLI commands
│   ├── config/
│   │   └── index.ts          # Configuration loader
│   ├── types/
│   │   └── index.ts          # TypeScript types
│   ├── utils/
│   │   └── logger.ts         # Logging utility
│   ├── prompts/
│   │   └── voice-guidelines.ts  # AI prompts & voice brief
│   └── services/
│       ├── google-drive.ts      # Drive integration
│       ├── google-sheets.ts     # Sheets integration
│       ├── video-analyzer.ts    # Video transcription
│       ├── caption-generator.ts # Caption generation
│       └── processor.ts         # Main pipeline
├── docs/
│   └── JP_ROMERO_VOICE_BRIEF.md # Voice guidelines
├── package.json
├── tsconfig.json
└── .env.example
```

## Google Sheets Format

The tracking sheet should have these columns:

| Column | Description |
|--------|-------------|
| A | Filename |
| B | Drive Link |
| C | Upload Date |
| D | Status |
| E | Instagram Caption |
| F | TikTok Caption |
| G | YouTube Caption |
| H | Twitter Caption |
| I | LinkedIn Caption |
| J | Processed Date |
| K | Notes |

## Voice Guidelines

The system uses JP Romero's voice brief to generate authentic captions. See `docs/JP_ROMERO_VOICE_BRIEF.md` for the complete guidelines.

Key characteristics:
- Conversational and authentic
- Mix of Spanish and English (Spanglish)
- Energetic and engaging
- Platform-appropriate formatting

## Development

```bash
# Build TypeScript
npm run build

# Run tests
npm run test

# Lint
npm run lint
```

## Programmatic Usage

```typescript
import { createClipProcessor, loadConfig } from 'ctd-podcast-automation';

const config = loadConfig();
const processor = createClipProcessor(config);

await processor.initialize('./token.json');

// Process all pending clips
const results = await processor.processAllPending();

// Process single clip
const result = await processor.processClip('my-clip.mp4');

// Regenerate captions
await processor.regenerateCaptions(5);
```

## Troubleshooting

### "Configuration errors"
Make sure your `.env` file has all required variables set.

### "Failed to initialize"
Run the OAuth flow: `npm run setup -- --auth`

### "No transcription results"
- Check that the video has audible speech
- Verify Google Cloud Video Intelligence API is enabled
- The mock transcription is used by default - configure real API for production

## License

MIT
