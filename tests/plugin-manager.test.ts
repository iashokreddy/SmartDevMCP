import { describe, it } from 'node:test';
import assert from 'node:assert';
import { PluginManager } from '../src/core/plugin-manager';
import { ToolRegistry } from '../src/core/tool-registry';
import { MCPPlugin, MCPConfig } from '../src/types';
import { z } from 'zod';

const mockLogger = { debug() {}, info() {}, warn() {}, error() {} };
const mockConfig: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'debug', authEnabled: false, authSecret: 'test', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };

describe('PluginManager', () => {
  it('should register a plugin', async () => {
    const registry = new ToolRegistry(mockLogger);
    const mgr = new PluginManager(mockLogger, mockConfig, registry);
    const plugin: MCPPlugin = { name: 'test', version: '1.0.0', description: 'T', capabilities: { tools: [{ name: 'act', description: 'A', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) }] }, initialize: async () => {} };
    await mgr.register(plugin);
    assert.strictEqual(mgr.size, 1);
    assert.strictEqual(registry.has('act'), true);
  });

  it('should reject duplicates', async () => {
    const registry = new ToolRegistry(mockLogger);
    const mgr = new PluginManager(mockLogger, mockConfig, registry);
    const plugin: MCPPlugin = { name: 'dup', version: '1.0.0', description: '', capabilities: {}, initialize: async () => {} };
    await mgr.register(plugin);
    await assert.rejects(() => mgr.register(plugin), /already registered/);
  });

  it('should reject missing deps', async () => {
    const registry = new ToolRegistry(mockLogger);
    const mgr = new PluginManager(mockLogger, mockConfig, registry);
    const plugin: MCPPlugin = { name: 'dep', version: '1.0.0', description: '', dependencies: ['missing'], capabilities: {}, initialize: async () => {} };
    await assert.rejects(() => mgr.register(plugin), /requires "missing"/);
  });

  it('should unregister and shutdown', async () => {
    const registry = new ToolRegistry(mockLogger);
    const mgr = new PluginManager(mockLogger, mockConfig, registry);
    let shut = false;
    const plugin: MCPPlugin = { name: 'rm', version: '1.0.0', description: '', capabilities: { tools: [{ name: 'rm_t', description: '', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) }] }, initialize: async () => {}, shutdown: async () => { shut = true; } };
    await mgr.register(plugin);
    await mgr.unregister('rm');
    assert.strictEqual(registry.has('rm_t'), false);
    assert.strictEqual(shut, true);
  });
});
