import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ToolRegistry } from '../src/core/tool-registry';
import { z } from 'zod';

const mockLogger = { debug() {}, info() {}, warn() {}, error() {} };

describe('ToolRegistry', () => {
  it('should register a tool', () => {
    const registry = new ToolRegistry(mockLogger);
    registry.register({
      name: 'test_tool', description: 'A test tool',
      inputSchema: z.object({ input: z.string() }),
      handler: async () => ({ content: [{ type: 'text' as const, text: 'ok' }] }),
    });
    assert.strictEqual(registry.has('test_tool'), true);
    assert.strictEqual(registry.size, 1);
  });

  it('should unregister a tool', () => {
    const registry = new ToolRegistry(mockLogger);
    registry.register({ name: 'x', description: 'X', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) });
    registry.unregister('x');
    assert.strictEqual(registry.has('x'), false);
  });

  it('should list tools by category', () => {
    const registry = new ToolRegistry(mockLogger);
    registry.register({ name: 'fs_read', description: 'R', category: 'fs', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) });
    registry.register({ name: 'fs_write', description: 'W', category: 'fs', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) });
    registry.register({ name: 'db_q', description: 'Q', category: 'db', inputSchema: z.object({}), handler: async () => ({ content: [{ type: 'text' as const, text: '' }] }) });
    assert.strictEqual(registry.listByCategory('fs').length, 2);
    assert.strictEqual(registry.listByCategory('db').length, 1);
  });

  it('should return undefined for non-existent', () => {
    const registry = new ToolRegistry(mockLogger);
    assert.strictEqual(registry.get('nope'), undefined);
  });
});
