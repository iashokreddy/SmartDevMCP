import express from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { MCPConfig, Logger } from '../types';

export async function createHTTPTransport(
  server: Server,
  config: MCPConfig,
  logger: Logger
): Promise<void> {
  const app = express();
  app.use(express.json());

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: '1.0.0', transport: 'http' });
  });

  // SSE endpoint for MCP
  const transports = new Map<string, SSEServerTransport>();

  app.get('/sse', async (req, res) => {
    logger.info('New SSE connection');
    const transport = new SSEServerTransport('/message', res);
    transports.set(transport.sessionId, transport);

    res.on('close', () => {
      transports.delete(transport.sessionId);
      logger.info('SSE connection closed');
    });

    await server.connect(transport);
  });

  app.post('/message', async (req, res) => {
    const sessionId = req.query.sessionId as string;
    const transport = transports.get(sessionId);

    if (!transport) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    await transport.handlePostMessage(req, res);
  });

  // Info endpoint
  app.get('/info', (_req, res) => {
    res.json({
      name: 'merepath-dev-mcp',
      version: '1.0.0',
      transport: 'http+sse',
      capabilities: ['tools', 'resources', 'prompts'],
    });
  });

  app.listen(config.port, () => {
    logger.info(`MCP HTTP Server listening on port ${config.port}`);
    logger.info(`  Health:  http://localhost:${config.port}/health`);
    logger.info(`  SSE:     http://localhost:${config.port}/sse`);
    logger.info(`  Info:    http://localhost:${config.port}/info`);
  });
}
