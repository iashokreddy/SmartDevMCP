import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

export const githubPlugin: MCPPlugin = {
  name: 'github',
  version: '1.0.0',
  description: 'GitHub operations: clone, commit, push, pull, branches, PRs, issues',

  capabilities: {
    tools: [
      {
        name: 'github_clone',
        description: 'Clone a GitHub repository into the workspace.',
        category: 'github',
        permissions: ['github:write'],
        inputSchema: z.object({
          url: z.string().describe('Repository URL (https://github.com/user/repo)'),
          directory: z.string().optional().describe('Target directory name'),
          branch: z.string().optional().describe('Branch to clone'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const branchArg = input.branch ? `--branch ${input.branch}` : '';
          const dirArg = input.directory || '';
          const cmd = `git clone ${branchArg} ${input.url} ${dirArg}`.trim();
          const { stdout, stderr } = await execAsync(cmd, { cwd: ctx.workspacePath, timeout: 120000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
        },
      },
      {
        name: 'github_commit',
        description: 'Stage all changes and commit with a message.',
        category: 'github',
        permissions: ['github:write'],
        inputSchema: z.object({
          message: z.string().describe('Commit message'),
          files: z.string().optional().describe('Files to stage (defaults to all)'),
          cwd: z.string().optional().describe('Repository directory'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const stageCmd = input.files ? `git add ${input.files}` : 'git add -A';
          await execAsync(stageCmd, { cwd });
          const { stdout } = await execAsync(`git commit -m "${input.message.replace(/"/g, '\\"')}"`, { cwd });
          return { content: [{ type: 'text', text: stdout.trim() }] };
        },
      },
      {
        name: 'github_push',
        description: 'Push commits to remote.',
        category: 'github',
        permissions: ['github:write'],
        inputSchema: z.object({
          branch: z.string().optional().describe('Branch to push (defaults to current)'),
          remote: z.string().optional().describe('Remote name (defaults to origin)'),
          cwd: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const remote = input.remote || 'origin';
          const branch = input.branch || '';
          const { stdout, stderr } = await execAsync(`git push ${remote} ${branch}`.trim(), { cwd, timeout: 30000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() || 'Push successful' }] };
        },
      },
      {
        name: 'github_pull',
        description: 'Pull latest changes from remote.',
        category: 'github',
        permissions: ['github:read'],
        inputSchema: z.object({
          branch: z.string().optional(),
          cwd: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const { stdout, stderr } = await execAsync(`git pull origin ${input.branch || ''}`.trim(), { cwd, timeout: 30000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
        },
      },
      {
        name: 'github_create_branch',
        description: 'Create and checkout a new branch.',
        category: 'github',
        permissions: ['github:write'],
        inputSchema: z.object({
          name: z.string().describe('Branch name'),
          from: z.string().optional().describe('Base branch (defaults to current)'),
          cwd: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          if (input.from) await execAsync(`git checkout ${input.from}`, { cwd });
          const { stdout } = await execAsync(`git checkout -b ${input.name}`, { cwd });
          return { content: [{ type: 'text', text: stdout.trim() || `Switched to new branch '${input.name}'` }] };
        },
      },
      {
        name: 'github_status',
        description: 'Show working tree status and branch info.',
        category: 'github',
        permissions: ['github:read'],
        inputSchema: z.object({ cwd: z.string().optional() }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const { stdout: branch } = await execAsync('git branch --show-current', { cwd });
          const { stdout: status } = await execAsync('git status --short', { cwd });
          const { stdout: log } = await execAsync('git log --oneline -5', { cwd });
          return { content: [{ type: 'text', text: `Branch: ${branch.trim()}\n\nStatus:\n${status || '(clean)'}\n\nRecent commits:\n${log}` }] };
        },
      },
      {
        name: 'github_diff',
        description: 'Show git diff (staged or unstaged changes).',
        category: 'github',
        permissions: ['github:read'],
        inputSchema: z.object({
          staged: z.boolean().optional().describe('Show staged changes'),
          file: z.string().optional().describe('Specific file to diff'),
          cwd: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const args = [input.staged ? '--cached' : '', input.file || ''].filter(Boolean).join(' ');
          const { stdout } = await execAsync(`git diff ${args}`, { cwd });
          return { content: [{ type: 'text', text: stdout || '(no changes)' }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('GitHub plugin loaded');
  },
};
