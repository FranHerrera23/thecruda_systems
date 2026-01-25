#!/usr/bin/env node
/**
 * CLI for CTD Podcast Automation System
 */

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import * as path from 'path';
import * as fs from 'fs';
import { loadConfig, validateConfig, getConfigSummary } from '../config';
import { createClipProcessor } from '../services/processor';
import { logger } from '../utils/logger';

const program = new Command();
const TOKEN_PATH = path.resolve(__dirname, '../../token.json');

program
  .name('ctd-podcast')
  .description('CTD Podcast Automation CLI')
  .version('1.0.0');

/**
 * Setup command - verify configuration and authentication
 */
program
  .command('setup')
  .description('Verify configuration and authenticate with Google')
  .option('--auth', 'Start OAuth authentication flow')
  .action(async (options) => {
    console.log(chalk.cyan('\n🎙️  CTD Podcast Automation Setup\n'));

    const spinner = ora('Loading configuration...').start();

    try {
      const config = loadConfig();
      const validation = validateConfig(config);

      spinner.stop();

      console.log(getConfigSummary(config));
      console.log();

      if (!validation.valid) {
        console.log(chalk.red('Configuration errors:'));
        validation.errors.forEach((err) => console.log(chalk.red(`  • ${err}`)));
        console.log(chalk.yellow('\nPlease create a .env file based on .env.example'));
        process.exit(1);
      }

      console.log(chalk.green('✓ Configuration valid\n'));

      // Check for existing tokens
      if (fs.existsSync(TOKEN_PATH)) {
        console.log(chalk.green('✓ Google tokens found'));

        const processor = createClipProcessor(config);
        const initialized = await processor.initialize(TOKEN_PATH);

        if (initialized) {
          console.log(chalk.green('✓ Successfully connected to Google services'));

          // Get status
          const status = await processor.getStatus();
          console.log(chalk.cyan('\nCurrent Status:'));
          console.log(`  Total clips: ${status.total}`);
          console.log(`  Draft: ${chalk.yellow(status.draft)}`);
          console.log(`  Review: ${chalk.blue(status.review)}`);
          console.log(`  Approved: ${chalk.green(status.approved)}`);
          console.log(`  Scheduled: ${chalk.cyan(status.scheduled)}`);
          console.log(`  Posted: ${chalk.gray(status.posted)}`);
        }
      } else if (options.auth) {
        // Start OAuth flow
        const processor = createClipProcessor(config);
        const authUrl = processor.getAuthUrl();

        console.log(chalk.yellow('\nTo authenticate, please visit:'));
        console.log(chalk.cyan(authUrl));
        console.log(chalk.yellow('\nThen run: npm run setup -- --code=YOUR_CODE'));
      } else {
        console.log(chalk.yellow('✗ Google tokens not found'));
        console.log(chalk.yellow('  Run "npm run setup -- --auth" to authenticate'));
      }

      console.log(chalk.green('\n✓ Setup complete\n'));
    } catch (error) {
      spinner.fail('Setup failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Auth callback command
 */
program
  .command('auth')
  .description('Complete OAuth authentication with code')
  .requiredOption('--code <code>', 'OAuth authorization code')
  .action(async (options) => {
    const spinner = ora('Completing authentication...').start();

    try {
      const config = loadConfig();
      const processor = createClipProcessor(config);

      await processor.authorizeWithCode(options.code, TOKEN_PATH);

      spinner.succeed('Authentication successful');
      console.log(chalk.green('Tokens saved to token.json'));
    } catch (error) {
      spinner.fail('Authentication failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Process all pending clips
 */
program
  .command('process-clips')
  .description('Process all pending clips')
  .option('-n, --limit <number>', 'Maximum clips to process', '10')
  .action(async (options) => {
    console.log(chalk.cyan('\n🎙️  Processing CTD Podcast Clips\n'));

    const spinner = ora('Initializing...').start();

    try {
      const config = loadConfig();
      config.processing.maxClipsPerRun = parseInt(options.limit, 10);

      const processor = createClipProcessor(config);
      const initialized = await processor.initialize(TOKEN_PATH);

      if (!initialized) {
        spinner.fail('Failed to initialize. Run "npm run setup -- --auth" first.');
        process.exit(1);
      }

      spinner.text = 'Processing clips...';
      spinner.stop();

      const results = await processor.processAllPending();

      console.log(chalk.cyan('\n📊 Results:\n'));

      for (const result of results) {
        if (result.success) {
          console.log(chalk.green(`✓ ${result.clip.filename} - Completed (${result.processingTime}ms)`));
        } else {
          console.log(chalk.red(`✗ ${result.clip.filename} - ${result.error}`));
        }
      }

      const successCount = results.filter((r) => r.success).length;
      console.log(chalk.cyan(`\nTotal: ${results.length} | Success: ${successCount} | Failed: ${results.length - successCount}\n`));
    } catch (error) {
      spinner.fail('Processing failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Process a single clip by filename
 */
program
  .command('process-clip')
  .description('Process a single clip')
  .argument('<filename>', 'Name of the video file')
  .action(async (filename) => {
    console.log(chalk.cyan(`\n🎙️  Processing: ${filename}\n`));

    const spinner = ora('Initializing...').start();

    try {
      const config = loadConfig();
      const processor = createClipProcessor(config);
      const initialized = await processor.initialize(TOKEN_PATH);

      if (!initialized) {
        spinner.fail('Failed to initialize');
        process.exit(1);
      }

      spinner.text = 'Processing clip...';
      spinner.stop();

      const result = await processor.processClip(filename);

      if (result.success) {
        console.log(chalk.green(`\n✓ Successfully processed ${filename}\n`));

        if (result.captions) {
          console.log(chalk.cyan('Generated Captions:'));
          console.log(chalk.gray('─'.repeat(50)));

          console.log(chalk.bold('\nInstagram:'));
          console.log(result.captions.instagram);

          console.log(chalk.bold('\nLinkedIn:'));
          console.log(result.captions.linkedin);

          console.log(chalk.bold('\nYouTube:'));
          console.log(result.captions.youtube);

          console.log(chalk.bold('\nTikTok:'));
          console.log(result.captions.tiktok);
        }
      } else {
        console.log(chalk.red(`\n✗ Failed to process: ${result.error}\n`));
        process.exit(1);
      }
    } catch (error) {
      spinner.fail('Processing failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Regenerate captions for a specific row
 */
program
  .command('regenerate')
  .description('Regenerate captions for a specific row')
  .requiredOption('--row <number>', 'Row number to regenerate')
  .action(async (options) => {
    const rowNumber = parseInt(options.row, 10);
    console.log(chalk.cyan(`\n🎙️  Regenerating captions for row ${rowNumber}\n`));

    const spinner = ora('Initializing...').start();

    try {
      const config = loadConfig();
      const processor = createClipProcessor(config);
      const initialized = await processor.initialize(TOKEN_PATH);

      if (!initialized) {
        spinner.fail('Failed to initialize');
        process.exit(1);
      }

      spinner.text = 'Regenerating captions...';
      spinner.stop();

      const result = await processor.regenerateCaptions(rowNumber);

      if (result.success) {
        console.log(chalk.green(`\n✓ Successfully regenerated captions for row ${rowNumber}\n`));
      } else {
        console.log(chalk.red(`\n✗ Failed to regenerate: ${result.error}\n`));
        process.exit(1);
      }
    } catch (error) {
      spinner.fail('Regeneration failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Sync Drive with Sheet
 */
program
  .command('sync')
  .description('Sync Drive folder with tracking sheet')
  .action(async () => {
    console.log(chalk.cyan('\n🎙️  Syncing Drive with Sheet\n'));

    const spinner = ora('Initializing...').start();

    try {
      const config = loadConfig();
      const processor = createClipProcessor(config);
      const initialized = await processor.initialize(TOKEN_PATH);

      if (!initialized) {
        spinner.fail('Failed to initialize');
        process.exit(1);
      }

      spinner.text = 'Syncing...';
      const result = await processor.syncDriveWithSheet();

      spinner.succeed('Sync complete');
      console.log(chalk.cyan(`\nAdded: ${result.added} new files`));
      console.log(chalk.cyan(`Existing: ${result.existing} files\n`));
    } catch (error) {
      spinner.fail('Sync failed');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

/**
 * Status command
 */
program
  .command('status')
  .description('Show current processing status')
  .action(async () => {
    const spinner = ora('Loading status...').start();

    try {
      const config = loadConfig();
      const processor = createClipProcessor(config);
      const initialized = await processor.initialize(TOKEN_PATH);

      if (!initialized) {
        spinner.fail('Failed to initialize');
        process.exit(1);
      }

      const status = await processor.getStatus();

      spinner.stop();

      console.log(chalk.cyan('\n📊 CTD Podcast Automation Status\n'));
      console.log(chalk.gray('─'.repeat(40)));
      console.log(`  Total clips:    ${status.total}`);
      console.log(`  Draft:          ${chalk.yellow(status.draft)}`);
      console.log(`  Review:         ${chalk.blue(status.review)}`);
      console.log(`  Approved:       ${chalk.green(status.approved)}`);
      console.log(`  Scheduled:      ${chalk.cyan(status.scheduled)}`);
      console.log(`  Posted:         ${chalk.gray(status.posted)}`);
      console.log(chalk.gray('─'.repeat(40)));
      console.log();
    } catch (error) {
      spinner.fail('Failed to get status');
      console.error(chalk.red(error instanceof Error ? error.message : 'Unknown error'));
      process.exit(1);
    }
  });

// Parse arguments
program.parse();

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}
