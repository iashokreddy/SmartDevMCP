import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

export const dockerPlugin: MCPPlugin = {
  name: 'docker',
  version: '1.0.0',
  description: 'Docker operations: build, run, compose, logs, restart, stop',

  capabilities: {
    tools: [
      {
        name: 'docker_build',
        description: 'Build a Docker image from a Dockerfile.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          tag: z.string().describe('Image tag (e.g., "merepath-api:latest")'),
          context: z.string().optional().describe('Build context directory (relative to workspace)'),
          dockerfile: z.string().optional().describe('Path to Dockerfile'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const context = input.context || '.';
          const dfArg = input.dockerfile ? `-f ${input.dockerfile}` : '';
          const cmd = `docker build -t ${input.tag} ${dfArg} ${context}`;
          const { stdout, stderr } = await execAsync(cmd, { cwd: ctx.workspacePath, timeout: 300000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
        },
      },
      {
        name: 'docker_run',
        description: 'Run a Docker container.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          image: z.string().describe('Image name'),
          name: z.string().optional().describe('Container name'),
          ports: z.string().optional().describe('Port mapping (e.g., "3000:3000")'),
          env: z.record(z.string()).optional().describe('Environment variables'),
          detach: z.boolean().optional().describe('Run in background'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          let cmd = 'docker run';
          if (input.detach) cmd += ' -d';
          if (input.name) cmd += ` --name ${input.name}`;
          if (input.ports) cmd += ` -p ${input.ports}`;
          if (input.env) {
            for (const [k, v] of Object.entries(input.env)) {
              cmd += ` -e ${k}=${v}`;
            }
          }
          cmd += ` ${input.image}`;
          const { stdout, stderr } = await execAsync(cmd, { cwd: ctx.workspacePath, timeout: 30000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
        },
      },
      {
        name: 'docker_compose',
        description: 'Run docker compose commands (up, down, ps, build, logs).',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          command: z.enum(['up', 'down', 'ps', 'build', 'logs', 'restart']).describe('Compose command'),
          services: z.string().optional().describe('Specific services (space-separated)'),
          flags: z.string().optional().describe('Additional flags (e.g., "-d" for detach)'),
          cwd: z.string().optional().describe('Directory containing docker-compose.yml'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const flags = input.flags || (input.command === 'up' ? '-d' : '');
          const services = input.services || '';
          const cmd = `docker compose ${input.command} ${flags} ${services}`.trim();
          const { stdout, stderr } = await execAsync(cmd, { cwd, timeout: 120000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() || '(completed)' }] };
        },
      },
      {
        name: 'docker_logs',
        description: 'View logs from a container.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          container: z.string().describe('Container name or ID'),
          tail: z.number().optional().describe('Number of lines (default: 100)'),
          follow: z.boolean().optional().describe('This is ignored; logs are fetched once'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const tail = input.tail || 100;
          const { stdout, stderr } = await execAsync(`docker logs --tail ${tail} ${input.container}`, { timeout: 10000 });
          return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() || '(no logs)' }] };
        },
      },
      {
        name: 'docker_ps',
        description: 'List running containers.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          all: z.boolean().optional().describe('Show all containers (including stopped)'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const flag = input.all ? '-a' : '';
          const { stdout } = await execAsync(`docker ps ${flag} --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"`, { timeout: 10000 });
          return { content: [{ type: 'text', text: stdout || '(no containers)' }] };
        },
      },
      {
        name: 'docker_stop',
        description: 'Stop a running container.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          container: z.string().describe('Container name or ID'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const { stdout } = await execAsync(`docker stop ${input.container}`, { timeout: 30000 });
          return { content: [{ type: 'text', text: `Stopped: ${stdout.trim()}` }] };
        },
      },
      {
        name: 'docker_restart',
        description: 'Restart a container.',
        category: 'docker',
        permissions: ['docker:manage'],
        inputSchema: z.object({ container: z.string() }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const { stdout } = await execAsync(`docker restart ${input.container}`, { timeout: 30000 });
          return { content: [{ type: 'text', text: `Restarted: ${stdout.trim()}` }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Docker plugin loaded');
  },
};
