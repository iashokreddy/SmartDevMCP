#!/usr/bin/env node

import { loadConfig } from './config';
import { createLogger } from './logging';
import { MCPServer } from './core';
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

async function main() {
  const config = loadConfig();
  const logger = createLogger(config);

  logger.info('Starting SmartDev MCP Enterprise Platform', {
    version: '5.0.0',
    transport: config.transport,
    workspace: config.workspacePath,
    env: config.env,
  });

  const server = new MCPServer(config, logger);

  // Load platform plugin first (workspace, memory, observability)
  await server.getPluginManager().register(platformPlugin);
  await server.getPluginManager().register(autonomousPlugin);
  await server.getPluginManager().register(doctorPlugin);
  await server.getPluginManager().register(productionOpsPlugin);
  // Enterprise Platform v5.0 plugins
  await server.getPluginManager().register(enterprisePlugin);
  await server.getPluginManager().register(marketplacePlugin);
  await server.getPluginManager().register(cloudPlatformPlugin);
  await server.getPluginManager().register(devSecOpsPlugin);
  await server.getPluginManager().register(enterpriseTestingPlugin);

  // Load all feature plugins
  const plugins = [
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
  ];

  for (const plugin of plugins) {
    await server.getPluginManager().register(plugin);
  }

  logger.info(`SmartDev Platform ready: ${server.getPluginManager().size} plugins, ${server.getToolRegistry().size} tools`);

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
