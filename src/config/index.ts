import dotenv from 'dotenv';
import path from 'path';
import * as fs from 'fs';
import { MCPConfig, PluginProfile } from '../types';

dotenv.config();

// ==================== Profile presets ====================
// Each profile lists the plugin names that will be loaded.
// Use 'all' (default) to load everything.
export const PLUGIN_PROFILES: Record<PluginProfile, string[]> = {
  minimal: [
    'hello',
    'filesystem',
    'terminal',
  ],
  developer: [
    'hello',
    'filesystem',
    'terminal',
    'github',
    'docker',
    'postgresql',
    'playwright',
    'project-analysis',
    'code-generators',
    'quality-deploy',
    'smartdev-platform',
  ],
  devops: [
    'filesystem',
    'terminal',
    'github',
    'docker',
    'postgresql',
    'quality-deploy',
    'cloud-platform',
    'devsecops',
    'smartdev-production-ops',
    'smartdev-doctor',
    'smartdev-platform',
  ],
  security: [
    'filesystem',
    'devsecops',
    'smartdev-doctor',
    'smartdev-platform',
  ],
  testing: [
    'filesystem',
    'terminal',
    'playwright',
    'quality-deploy',
    'enterprise-testing',
    'smartdev-doctor',
    'smartdev-platform',
  ],
  enterprise: [
    'hello',
    'filesystem',
    'terminal',
    'github',
    'docker',
    'postgresql',
    'playwright',
    'project-analysis',
    'code-generators',
    'quality-deploy',
    'smartdev-platform',
    'autonomous-agent',
    'smartdev-doctor',
    'smartdev-production-ops',
    'smartdev-enterprise',
    'plugin-marketplace',
    'cloud-platform',
    'devsecops',
    'enterprise-testing',
  ],
  merepath: [
    'hello',
    'filesystem',
    'terminal',
    'github',
    'docker',
    'postgresql',
    'playwright',
    'project-analysis',
    'code-generators',
    'quality-deploy',
    'merepath-business',
    'smartdev-platform',
    'autonomous-agent',
    'smartdev-doctor',
    'smartdev-production-ops',
    'smartdev-enterprise',
    'devsecops',
    'enterprise-testing',
  ],
  all: [], // empty = load everything (handled in index.ts)
};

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
      case '--plugins':
        // e.g. --plugins filesystem,terminal,github
        args.enabledPlugins = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
        break;
      case '--profile':
        // e.g. --profile developer
        args.profile = argv[++i] as PluginProfile;
        break;
    }
  }

  return args;
}

function loadPluginsConfig(workspacePath: string): { enabledPlugins?: string[]; profile?: PluginProfile } {
  // Load optional .smartdev/plugins.json config file
  const configPath = path.join(workspacePath, '.smartdev', 'plugins.json');
  try {
    if (fs.existsSync(configPath)) {
      const data = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      return {
        enabledPlugins: data.enabledPlugins,
        profile: data.profile,
      };
    }
  } catch { /* ignore */ }
  return {};
}

export function loadConfig(): MCPConfig {
  const args = parseArgs();
  const workspacePath = args.workspacePath || process.env.MCP_WORKSPACE_PATH || process.cwd();

  // Priority: CLI args > env vars > .smartdev/plugins.json
  const fileConfig = loadPluginsConfig(workspacePath);

  const enabledPlugins =
    args.enabledPlugins ||
    (process.env.MCP_PLUGINS ? process.env.MCP_PLUGINS.split(',').map(s => s.trim()) : undefined) ||
    fileConfig.enabledPlugins;

  const profile =
    args.profile ||
    (process.env.MCP_PROFILE as PluginProfile | undefined) ||
    fileConfig.profile ||
    'all';

  return {
    port: args.port || parseInt(process.env.MCP_PORT || '3100', 10),
    transport: args.transport || (process.env.MCP_TRANSPORT as 'stdio' | 'http') || 'stdio',
    logLevel: args.logLevel || (process.env.MCP_LOG_LEVEL as MCPConfig['logLevel']) || 'info',
    authEnabled: process.env.MCP_AUTH_ENABLED === 'true',
    authSecret: process.env.MCP_AUTH_SECRET || 'dev-secret',
    workspacePath,
    maxPlugins: parseInt(process.env.MCP_MAX_PLUGINS || '50', 10),
    env: process.env.NODE_ENV || 'development',
    enabledPlugins,
    profile,
  };
}

/**
 * Resolve which plugin names should be loaded based on config.
 * Returns null if all plugins should be loaded (profile=all with no explicit list).
 */
export function resolveEnabledPlugins(config: MCPConfig): Set<string> | null {
  // Explicit list always wins
  if (config.enabledPlugins && config.enabledPlugins.length > 0) {
    return new Set(config.enabledPlugins);
  }
  // Profile preset
  if (config.profile && config.profile !== 'all') {
    const list = PLUGIN_PROFILES[config.profile];
    if (list && list.length > 0) return new Set(list);
  }
  // Load everything
  return null;
}
