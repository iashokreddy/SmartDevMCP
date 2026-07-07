#!/usr/bin/env node

import { loadConfig, resolveEnabledPlugins, PLUGIN_PROFILES } from './config';
import { createLogger } from './logging';
import { MCPServer } from './core';
import { MCPPlugin } from './types';
import {
  helloPlugin,
  filesystemPlugin,
  terminalPlugin,
  githubPlugin,
  dockerPlugin,
  postgresqlPlugin,
  playwrightPlugin,
  projectAnalysisPlugin,
  codeGeneratorPlugin,
  qualityDeployPlugin,
  merepathBusinessPlugin,
  platformPlugin,
  autonomousPlugin,
  doctorPlugin,
  productionOpsPlugin,
  // Enterprise Platform v5.0
  enterprisePlugin,
  marketplacePlugin,
  cloudPlatformPlugin,
  devSecOpsPlugin,
  enterpriseTestingPlugin,
} from './plugins';

// ==================== All registered plugins (ordered by load priority) ====================
// Platform/core plugins first, then feature plugins.
// Dependency order matters — smartdev-platform must be first.
const ALL_PLUGINS: MCPPlugin[] = [
  platformPlugin,          // 'smartdev-platform'     — workspace, memory, observability
  autonomousPlugin,        // 'autonomous-agent'       — orchestration, planning
  doctorPlugin,            // 'smartdev-doctor'        — health checks, certify
  productionOpsPlugin,     // 'smartdev-production-ops'— deployment, incidents
  enterprisePlugin,        // 'smartdev-enterprise'    — multi-project, BI, team
  marketplacePlugin,       // 'plugin-marketplace'     — install/manage plugins
  cloudPlatformPlugin,     // 'cloud-platform'         — AWS/Azure/GCP/K8s IaC
  devSecOpsPlugin,         // 'devsecops'              — CVE scan, OWASP, secrets
  enterpriseTestingPlugin, // 'enterprise-testing'     — test coordination
  helloPlugin,             // 'hello'                  — example / test
  filesystemPlugin,        // 'filesystem'             — read/write/search files
  terminalPlugin,          // 'terminal'               — npm, git, docker commands
  githubPlugin,            // 'github'                 — clone, commit, PR
  dockerPlugin,            // 'docker'                 — build, compose, logs
  postgresqlPlugin,        // 'postgresql'             — query, schema, Prisma
  playwrightPlugin,        // 'playwright'             — E2E tests, screenshots
  projectAnalysisPlugin,   // 'project-analysis'       — architecture detection
  codeGeneratorPlugin,     // 'code-generators'        — screens, components, APIs
  qualityDeployPlugin,     // 'quality-deploy'         — lint, typecheck, bundle
  merepathBusinessPlugin,  // 'merepath-business'      — ride, fare, UPI domain tools
];

async function main() {
  const config = loadConfig();
  const logger = createLogger(config);
  const allowedPlugins = resolveEnabledPlugins(config);

  // Resolve effective plugin list for logging
  const profileLabel = config.enabledPlugins?.length
    ? `explicit list [${config.enabledPlugins.join(', ')}]`
    : `profile:${config.profile ?? 'all'}`;

  logger.info('Starting SmartDev MCP Enterprise Platform', {
    version: '5.0.0',
    transport: config.transport,
    workspace: config.workspacePath,
    env: config.env,
    plugins: profileLabel,
  });

  if (allowedPlugins) {
    logger.info(`Plugin filter active — loading ${allowedPlugins.size} of ${ALL_PLUGINS.length} plugins`, {
      enabled: [...allowedPlugins].join(', '),
    });
  }

  const server = new MCPServer(config, logger);

  for (const plugin of ALL_PLUGINS) {
    // Skip if this plugin is not in the allow-list
    if (allowedPlugins && !allowedPlugins.has(plugin.name)) {
      logger.debug(`Plugin skipped (not in profile): ${plugin.name}`);
      continue;
    }
    await server.getPluginManager().register(plugin);
  }

  const pluginCount = server.getPluginManager().size;
  const toolCount = server.getToolRegistry().size;
  logger.info(`SmartDev Platform ready: ${pluginCount} plugins, ${toolCount} tools`);

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('Received shutdown signal');
    await server.shutdown();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message, stack: error.stack });
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', { reason: String(reason) });
  });

  try {
    await server.start();
  } catch (error: any) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
}


main();
