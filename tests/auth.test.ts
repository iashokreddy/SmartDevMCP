import { describe, it } from 'node:test';
import assert from 'node:assert';
import { AuthManager } from '../src/auth';
import { MCPConfig } from '../src/types';

const mockLogger = { debug() {}, info() {}, warn() {}, error() {} };

describe('AuthManager', () => {
  it('grants admin when disabled', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: false, authSecret: 's', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    const ctx = auth.authenticate();
    assert.strictEqual(ctx.role, 'admin');
  });

  it('rejects missing token', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: true, authSecret: 'secret', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    assert.throws(() => auth.authenticate(), /Authentication required/);
  });

  it('rejects invalid token', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: true, authSecret: 'secret', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    assert.throws(() => auth.authenticate('wrong'), /Invalid/);
  });

  it('accepts valid token', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: true, authSecret: 'tok123', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    const ctx = auth.authenticate('tok123');
    assert.strictEqual(ctx.role, 'developer');
  });

  it('authorizes correct perms', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: true, authSecret: 'tok', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    const ctx = auth.authenticate('tok');
    assert.strictEqual(auth.authorize(ctx, ['filesystem:read']), true);
  });

  it('denies viewer write access', () => {
    const cfg: MCPConfig = { port: 3100, transport: 'stdio', logLevel: 'info', authEnabled: true, authSecret: 'tok', workspacePath: '/tmp', maxPlugins: 50, env: 'test' };
    const auth = new AuthManager(cfg, mockLogger);
    const ctx = { userId: 'u', role: 'viewer' as const, permissions: auth.getPermissionsForRole('viewer') };
    assert.strictEqual(auth.authorize(ctx, ['filesystem:write']), false);
  });
});
