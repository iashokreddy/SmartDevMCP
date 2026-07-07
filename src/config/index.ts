import dotenv from 'dotenv';
import path from 'path';
import { MCPConfig } from '../types';

dotenv.config();

function parseArgs(): Partial<MCPConfig> {
  const args: Partial<MCPConfig> = {};
  const argv = process.argv.slice(2);

  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--transport':
        args.transport = argv[++i] as 'stdio' | 'http';
        break;
      case '--port':
        args.port = parseInt(argv[++i], 10);
        break;
      case '--workspace':
        args.workspacePath = argv[++i];
        break;
      case '--log-level':
        args.logLevel = argv[++i] as MCPConfig['logLevel'];
        break;
    }
  }

  return args;
}

export function loadConfig(): MCPConfig {
  const args = parseArgs();

  return {
    port: args.port || parseInt(process.env.MCP_PORT || '3100', 10),
    transport: args.transport || (process.env.MCP_TRANSPORT as 'stdio' | 'http') || 'stdio',
    logLevel: args.logLevel || (process.env.MCP_LOG_LEVEL as MCPConfig['logLevel']) || 'info',
    authEnabled: process.env.MCP_AUTH_ENABLED === 'true',
    authSecret: process.env.MCP_AUTH_SECRET || 'dev-secret',
    workspacePath: args.workspacePath || process.env.MCP_WORKSPACE_PATH || process.cwd(),
    maxPlugins: parseInt(process.env.MCP_MAX_PLUGINS || '50', 10),
    env: process.env.NODE_ENV || 'development',
  };
}
