import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { loadConfig } from '../src/config';

describe('Configuration', () => {
  beforeEach(() => {
    delete process.env.MCP_PORT;
    delete process.env.MCP_TRANSPORT;
    delete process.env.MCP_LOG_LEVEL;
    delete process.env.MCP_AUTH_ENABLED;
    delete process.env.MCP_WORKSPACE_PATH;
  });

  it('loads defaults', () => {
    const config = loadConfig();
    assert.strictEqual(config.port, 3100);
    assert.strictEqual(config.transport, 'stdio');
    assert.strictEqual(config.authEnabled, false);
  });

  it('reads env vars', () => {
    process.env.MCP_PORT = '4000';
    process.env.MCP_TRANSPORT = 'http';
    process.env.MCP_AUTH_ENABLED = 'true';
    const config = loadConfig();
    assert.strictEqual(config.port, 4000);
    assert.strictEqual(config.transport, 'http');
    assert.strictEqual(config.authEnabled, true);
  });
});
