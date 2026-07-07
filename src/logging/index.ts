import winston from 'winston';
import { Logger as ILogger, MCPConfig } from '../types';

export function createLogger(config: MCPConfig): ILogger {
  const winstonLogger = winston.createLogger({
    level: config.logLevel,
    format: winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
      winston.format.errors({ stack: true }),
      config.transport === 'http'
        ? winston.format.combine(winston.format.colorize(), winston.format.simple())
        : winston.format.json()
    ),
    defaultMeta: { service: 'merepath-dev-mcp' },
    transports: [
      // For stdio transport, log to stderr to avoid interfering with JSON-RPC on stdout
      new winston.transports.Stream({
        stream: config.transport === 'stdio' ? process.stderr : process.stdout,
      }),
    ],
  });

  return {
    debug(message: string, meta?: Record<string, any>) {
      winstonLogger.debug(message, meta);
    },
    info(message: string, meta?: Record<string, any>) {
      winstonLogger.info(message, meta);
    },
    warn(message: string, meta?: Record<string, any>) {
      winstonLogger.warn(message, meta);
    },
    error(message: string, meta?: Record<string, any>) {
      winstonLogger.error(message, meta);
    },
  };
}
