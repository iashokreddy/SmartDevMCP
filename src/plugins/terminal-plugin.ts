import { z } from 'zod';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

const ALLOWED_COMMANDS = ['npm', 'npx', 'pnpm', 'yarn', 'git', 'prisma', 'docker', 'docker-compose', 'expo', 'node', 'tsc', 'eslint', 'jest', 'vitest'];
const MAX_OUTPUT_LENGTH = 50000;

function isCommandAllowed(command: string): boolean {
  const baseCmd = command.trim().split(/\s+/)[0].replace(/\.cmd$|\.exe$/i, '');
  return ALLOWED_COMMANDS.includes(baseCmd);
}

export const terminalPlugin: MCPPlugin = {
  name: 'terminal',
  version: '1.0.0',
  description: 'Execute terminal commands: npm, git, prisma, docker, expo, node, and more',

  capabilities: {
    tools: [
      {
        name: 'terminal_execute',
        description: 'Execute a terminal command in the workspace directory. Supports: npm, git, prisma, docker, expo, node, tsc, eslint, jest.',
        category: 'terminal',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          command: z.string().describe('Command to execute (e.g., "npm install", "git status")'),
          cwd: z.string().optional().describe('Working directory relative to workspace (defaults to workspace root)'),
          timeout: z.number().optional().describe('Timeout in milliseconds (default: 60000)'),
        }),
        handler: async (input: { command: string; cwd?: string; timeout?: number }, ctx: ExecutionContext): Promise<ToolResult> => {
          if (!isCommandAllowed(input.command)) {
            const baseCmd = input.command.trim().split(/\s+/)[0];
            return {
              content: [{ type: 'text', text: `Error: Command "${baseCmd}" is not in the allow-list.\nAllowed: ${ALLOWED_COMMANDS.join(', ')}` }],
              isError: true,
            };
          }

          const cwd = input.cwd
            ? require('path').resolve(ctx.workspacePath, input.cwd)
            : ctx.workspacePath;

          const timeout = input.timeout || 60000;

          try {
            const { stdout, stderr } = await execAsync(input.command, {
              cwd,
              timeout,
              maxBuffer: 10 * 1024 * 1024,
              env: { ...process.env, FORCE_COLOR: '0' },
            });

            let output = '';
            if (stdout) output += stdout;
            if (stderr) output += (output ? '\n--- stderr ---\n' : '') + stderr;

            if (output.length > MAX_OUTPUT_LENGTH) {
              output = output.slice(0, MAX_OUTPUT_LENGTH) + `\n... (truncated, ${output.length} total chars)`;
            }

            return { content: [{ type: 'text', text: output || '(command completed with no output)' }] };
          } catch (error: any) {
            let errorOutput = error.stderr || error.stdout || error.message;
            if (errorOutput.length > MAX_OUTPUT_LENGTH) {
              errorOutput = errorOutput.slice(0, MAX_OUTPUT_LENGTH) + '\n... (truncated)';
            }
            return {
              content: [{ type: 'text', text: `Exit code: ${error.code || 1}\n${errorOutput}` }],
              isError: true,
            };
          }
        },
      },
      {
        name: 'terminal_npm',
        description: 'Run an npm command (install, run, test, build, etc.)',
        category: 'terminal',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          args: z.string().describe('npm arguments (e.g., "install", "run build", "test")'),
          cwd: z.string().optional().describe('Working directory relative to workspace'),
        }),
        handler: async (input: { args: string; cwd?: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          try {
            const { stdout, stderr } = await execAsync(`npm ${input.args}`, { cwd, timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
            const output = [stdout, stderr].filter(Boolean).join('\n');
            return { content: [{ type: 'text', text: output || '(completed)' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Error: ${error.stderr || error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'terminal_git',
        description: 'Run a git command (status, add, commit, push, pull, branch, log, diff)',
        category: 'terminal',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          args: z.string().describe('git arguments (e.g., "status", "add .", "commit -m msg")'),
          cwd: z.string().optional().describe('Working directory'),
        }),
        handler: async (input: { args: string; cwd?: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          try {
            const { stdout, stderr } = await execAsync(`git ${input.args}`, { cwd, timeout: 30000 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() || '(completed)' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
      {
        name: 'terminal_prisma',
        description: 'Run Prisma CLI commands (generate, migrate, studio, db push)',
        category: 'terminal',
        permissions: ['terminal:execute', 'database:write'],
        inputSchema: z.object({
          args: z.string().describe('Prisma arguments (e.g., "generate", "migrate dev", "db push")'),
          cwd: z.string().optional().describe('Working directory (should contain prisma/ folder)'),
        }),
        handler: async (input: { args: string; cwd?: string }, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          try {
            const { stdout, stderr } = await execAsync(`npx prisma ${input.args}`, { cwd, timeout: 60000 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Terminal plugin loaded', { allowedCommands: ALLOWED_COMMANDS });
  },
};
