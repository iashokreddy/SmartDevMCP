import { z } from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

async function safePathResolve(workspacePath: string, filePath: string): Promise<string> {
  const resolved = path.resolve(workspacePath, filePath);
  if (!resolved.startsWith(path.resolve(workspacePath))) {
    throw new Error('Path traversal detected: access denied');
  }
  return resolved;
}

export const filesystemPlugin: MCPPlugin = {
  name: 'filesystem',
  version: '1.0.0',
  description: 'File system operations: read, write, replace, search, create folders, delete, rename',

  capabilities: {
    tools: [
      {
        name: 'fs_read_file',
        description: 'Read the contents of a file. Returns the file text content.',
        category: 'filesystem',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          path: z.string().describe('Relative path from workspace root'),
          encoding: z.enum(['utf-8', 'base64']).optional().describe('File encoding'),
        }),
        handler: async (input: { path: string; encoding?: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const fullPath = await safePathResolve(ctx.workspacePath, input.path);
          const content = await fs.readFile(fullPath, (input.encoding || 'utf-8') as BufferEncoding);
          return { content: [{ type: 'text', text: content }] };
        },
      },
      {
        name: 'fs_write_file',
        description: 'Write content to a file. Creates the file if it does not exist. Creates parent directories automatically.',
        category: 'filesystem',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          path: z.string().describe('Relative path from workspace root'),
          content: z.string().describe('File content to write'),
        }),
        handler: async (input: { path: string; content: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const fullPath = await safePathResolve(ctx.workspacePath, input.path);
          await fs.mkdir(path.dirname(fullPath), { recursive: true });
          await fs.writeFile(fullPath, input.content, 'utf-8');
          return { content: [{ type: 'text', text: `Written ${input.content.length} bytes to ${input.path}` }] };
        },
      },
      {
        name: 'fs_replace_text',
        description: 'Replace exact text in a file. The oldText must exist exactly once in the file.',
        category: 'filesystem',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          path: z.string().describe('Relative path from workspace root'),
          oldText: z.string().describe('Exact text to find (must match exactly)'),
          newText: z.string().describe('Replacement text'),
        }),
        handler: async (input: { path: string; oldText: string; newText: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const fullPath = await safePathResolve(ctx.workspacePath, input.path);
          const content = await fs.readFile(fullPath, 'utf-8');
          const occurrences = content.split(input.oldText).length - 1;
          if (occurrences === 0) {
            return { content: [{ type: 'text', text: 'Error: oldText not found in file' }], isError: true };
          }
          if (occurrences > 1) {
            return { content: [{ type: 'text', text: `Error: oldText found ${occurrences} times (must be unique)` }], isError: true };
          }
          const newContent = content.replace(input.oldText, input.newText);
          await fs.writeFile(fullPath, newContent, 'utf-8');
          return { content: [{ type: 'text', text: `Replaced text in ${input.path}` }] };
        },
      },
      {
        name: 'fs_search_files',
        description: 'Search for files matching a pattern or containing text. Returns matching file paths.',
        category: 'filesystem',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          pattern: z.string().optional().describe('Glob-like pattern to match filenames (e.g., "*.ts")'),
          contains: z.string().optional().describe('Search for files containing this text'),
          directory: z.string().optional().describe('Directory to search in (relative to workspace)'),
          maxResults: z.number().optional().describe('Maximum results to return'),
        }),
        handler: async (input: { pattern?: string; contains?: string; directory?: string; maxResults?: number }, ctx: ExecutionContext): Promise<ToolResult> => {
          const searchDir = input.directory
            ? await safePathResolve(ctx.workspacePath, input.directory)
            : ctx.workspacePath;
          const max = input.maxResults || 50;
          const results: string[] = [];

          async function walk(dir: string) {
            if (results.length >= max) return;
            const entries = await fs.readdir(dir, { withFileTypes: true });
            for (const entry of entries) {
              if (results.length >= max) break;
              const full = path.join(dir, entry.name);
              if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
              if (entry.isDirectory()) {
                await walk(full);
              } else {
                const relative = path.relative(ctx.workspacePath, full).replace(/\\/g, '/');
                let match = true;
                if (input.pattern) {
                  const regex = new RegExp(input.pattern.replace(/\*/g, '.*').replace(/\?/g, '.'));
                  match = regex.test(entry.name);
                }
                if (match && input.contains) {
                  try {
                    const content = await fs.readFile(full, 'utf-8');
                    match = content.includes(input.contains);
                  } catch { match = false; }
                }
                if (match) results.push(relative);
              }
            }
          }

          await walk(searchDir);
          return { content: [{ type: 'text', text: results.length ? results.join('\n') : 'No files found' }] };
        },
      },
      {
        name: 'fs_create_directory',
        description: 'Create a directory (and all parent directories if needed).',
        category: 'filesystem',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          path: z.string().describe('Relative directory path to create'),
        }),
        handler: async (input: { path: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const fullPath = await safePathResolve(ctx.workspacePath, input.path);
          await fs.mkdir(fullPath, { recursive: true });
          return { content: [{ type: 'text', text: `Created directory: ${input.path}` }] };
        },
      },
      {
        name: 'fs_delete',
        description: 'Delete a file or directory.',
        category: 'filesystem',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          path: z.string().describe('Relative path to delete'),
          recursive: z.boolean().optional().describe('Delete directories recursively'),
        }),
        handler: async (input: { path: string; recursive?: boolean }, ctx: ExecutionContext): Promise<ToolResult> => {
          const fullPath = await safePathResolve(ctx.workspacePath, input.path);
          const stat = await fs.stat(fullPath);
          if (stat.isDirectory()) {
            await fs.rm(fullPath, { recursive: input.recursive || false });
          } else {
            await fs.unlink(fullPath);
          }
          return { content: [{ type: 'text', text: `Deleted: ${input.path}` }] };
        },
      },
      {
        name: 'fs_rename',
        description: 'Rename or move a file/directory.',
        category: 'filesystem',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          oldPath: z.string().describe('Current relative path'),
          newPath: z.string().describe('New relative path'),
        }),
        handler: async (input: { oldPath: string; newPath: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const from = await safePathResolve(ctx.workspacePath, input.oldPath);
          const to = await safePathResolve(ctx.workspacePath, input.newPath);
          await fs.mkdir(path.dirname(to), { recursive: true });
          await fs.rename(from, to);
          return { content: [{ type: 'text', text: `Renamed: ${input.oldPath} → ${input.newPath}` }] };
        },
      },
      {
        name: 'fs_list_directory',
        description: 'List contents of a directory with file types and sizes.',
        category: 'filesystem',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          path: z.string().optional().describe('Relative directory path (defaults to workspace root)'),
        }),
        handler: async (input: { path?: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const dir = input.path
            ? await safePathResolve(ctx.workspacePath, input.path)
            : ctx.workspacePath;
          const entries = await fs.readdir(dir, { withFileTypes: true });
          const items = await Promise.all(
            entries.map(async (e) => {
              const full = path.join(dir, e.name);
              if (e.isDirectory()) return `📁 ${e.name}/`;
              try {
                const stat = await fs.stat(full);
                const sizeKb = (stat.size / 1024).toFixed(1);
                return `📄 ${e.name} (${sizeKb} KB)`;
              } catch { return `📄 ${e.name}`; }
            })
          );
          return { content: [{ type: 'text', text: items.join('\n') }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Filesystem plugin loaded', { workspace: ctx.workspacePath });
  },
};
