import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { filesystemPlugin } from '../src/plugins/filesystem-plugin';
import { ToolRegistry } from '../src/core/tool-registry';
import { ExecutionContext } from '../src/types';

const mockLogger = { debug() {}, info() {}, warn() {}, error() {} };
let testDir: string;
let ctx: ExecutionContext;

describe('Filesystem Plugin', () => {
  before(async () => {
    testDir = path.join(os.tmpdir(), `mcp-test-${Date.now()}`);
    await fs.mkdir(testDir, { recursive: true });
    ctx = { requestId: 'test-1', logger: mockLogger, workspacePath: testDir };

    // Initialize plugin
    const registry = new ToolRegistry(mockLogger);
    await filesystemPlugin.initialize({ logger: mockLogger, config: {} as any, registry, workspacePath: testDir });
  });

  after(async () => {
    await fs.rm(testDir, { recursive: true, force: true });
  });

  it('should write and read a file', async () => {
    const writeTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_write_file')!;
    const readTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_read_file')!;

    await writeTool.handler({ path: 'test.txt', content: 'Hello MCP' }, ctx);
    const result = await readTool.handler({ path: 'test.txt' }, ctx);

    assert.strictEqual(result.content[0].text, 'Hello MCP');
  });

  it('should replace text in a file', async () => {
    const writeTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_write_file')!;
    const replaceTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_replace_text')!;
    const readTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_read_file')!;

    await writeTool.handler({ path: 'replace.txt', content: 'foo bar baz' }, ctx);
    await replaceTool.handler({ path: 'replace.txt', oldText: 'bar', newText: 'REPLACED' }, ctx);
    const result = await readTool.handler({ path: 'replace.txt' }, ctx);

    assert.strictEqual(result.content[0].text, 'foo REPLACED baz');
  });

  it('should reject replace when oldText not found', async () => {
    const writeTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_write_file')!;
    const replaceTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_replace_text')!;

    await writeTool.handler({ path: 'nope.txt', content: 'hello world' }, ctx);
    const result = await replaceTool.handler({ path: 'nope.txt', oldText: 'missing', newText: 'x' }, ctx);

    assert.strictEqual(result.isError, true);
  });

  it('should create directories', async () => {
    const mkdirTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_create_directory')!;
    await mkdirTool.handler({ path: 'deep/nested/dir' }, ctx);

    const stat = await fs.stat(path.join(testDir, 'deep/nested/dir'));
    assert.strictEqual(stat.isDirectory(), true);
  });

  it('should list directory contents', async () => {
    const listTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_list_directory')!;
    const result = await listTool.handler({}, ctx);
    assert.ok(result.content[0].text!.includes('test.txt'));
  });

  it('should search files', async () => {
    const searchTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_search_files')!;
    const result = await searchTool.handler({ pattern: '*.txt' }, ctx);
    assert.ok(result.content[0].text!.includes('test.txt'));
  });

  it('should rename files', async () => {
    const renameTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_rename')!;
    const writeTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_write_file')!;

    await writeTool.handler({ path: 'old-name.txt', content: 'data' }, ctx);
    await renameTool.handler({ oldPath: 'old-name.txt', newPath: 'new-name.txt' }, ctx);

    const exists = await fs.stat(path.join(testDir, 'new-name.txt')).then(() => true).catch(() => false);
    assert.strictEqual(exists, true);
  });

  it('should block path traversal', async () => {
    const readTool = filesystemPlugin.capabilities.tools!.find(t => t.name === 'fs_read_file')!;
    try {
      await readTool.handler({ path: '../../etc/passwd' }, ctx);
      assert.fail('Should have thrown');
    } catch (e: any) {
      assert.ok(e.message.includes('Path traversal'));
    }
  });
});
