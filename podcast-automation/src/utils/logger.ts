/**
 * Logging utility for CTD Podcast Automation
 */

import chalk from 'chalk';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

class Logger {
  private level: LogLevel = 'info';
  private prefix: string = '[CTD]';

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  setPrefix(prefix: string): void {
    this.prefix = prefix;
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVELS[level] >= LOG_LEVELS[this.level];
  }

  private formatTimestamp(): string {
    return new Date().toISOString().replace('T', ' ').split('.')[0];
  }

  private formatMessage(level: LogLevel, message: string, meta?: unknown): string {
    const timestamp = chalk.gray(this.formatTimestamp());
    const prefix = chalk.cyan(this.prefix);
    const metaStr = meta ? ` ${chalk.gray(JSON.stringify(meta))}` : '';

    let levelStr: string;
    switch (level) {
      case 'debug':
        levelStr = chalk.magenta('[DEBUG]');
        break;
      case 'info':
        levelStr = chalk.blue('[INFO]');
        break;
      case 'warn':
        levelStr = chalk.yellow('[WARN]');
        break;
      case 'error':
        levelStr = chalk.red('[ERROR]');
        break;
    }

    return `${timestamp} ${prefix} ${levelStr} ${message}${metaStr}`;
  }

  debug(message: string, meta?: unknown): void {
    if (this.shouldLog('debug')) {
      console.log(this.formatMessage('debug', message, meta));
    }
  }

  info(message: string, meta?: unknown): void {
    if (this.shouldLog('info')) {
      console.log(this.formatMessage('info', message, meta));
    }
  }

  warn(message: string, meta?: unknown): void {
    if (this.shouldLog('warn')) {
      console.warn(this.formatMessage('warn', message, meta));
    }
  }

  error(message: string, meta?: unknown): void {
    if (this.shouldLog('error')) {
      console.error(this.formatMessage('error', message, meta));
    }
  }

  success(message: string): void {
    console.log(`${chalk.green('✓')} ${message}`);
  }

  failure(message: string): void {
    console.log(`${chalk.red('✗')} ${message}`);
  }

  divider(): void {
    console.log(chalk.gray('─'.repeat(50)));
  }

  header(title: string): void {
    this.divider();
    console.log(chalk.bold.cyan(title));
    this.divider();
  }

  table(data: Record<string, string | number | boolean>): void {
    const maxKeyLength = Math.max(...Object.keys(data).map((k) => k.length));
    for (const [key, value] of Object.entries(data)) {
      const paddedKey = key.padEnd(maxKeyLength);
      console.log(`  ${chalk.gray(paddedKey)} : ${chalk.white(String(value))}`);
    }
  }
}

export const logger = new Logger();

export function createLogger(prefix: string): Logger {
  const instance = new Logger();
  instance.setPrefix(prefix);
  return instance;
}
