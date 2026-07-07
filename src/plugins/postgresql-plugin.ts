import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

export const postgresqlPlugin: MCPPlugin = {
  name: 'postgresql',
  version: '1.0.0',
  description: 'PostgreSQL operations: query, schema inspection, backup, restore, Prisma migrations',

  capabilities: {
    tools: [
      {
        name: 'pg_query',
        description: 'Execute a read-only SQL query against the database. Uses DATABASE_URL from environment.',
        category: 'database',
        permissions: ['database:read'],
        inputSchema: z.object({
          query: z.string().describe('SQL query to execute (SELECT only for read permission)'),
          database_url: z.string().optional().describe('Database URL (defaults to DATABASE_URL env)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dbUrl = input.database_url || process.env.DATABASE_URL;
          if (!dbUrl) return { content: [{ type: 'text', text: 'Error: DATABASE_URL not set' }], isError: true };
          // Use psql for query execution
          const cmd = `psql "${dbUrl}" -c "${input.query.replace(/"/g, '\\"')}" --no-password`;
          try {
            const { stdout, stderr } = await execAsync(cmd, { timeout: 30000 });
            return { content: [{ type: 'text', text: stdout || stderr || '(no output)' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Query error: ${error.stderr || error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'pg_schema',
        description: 'Inspect database schema - list tables, columns, indexes, and relationships.',
        category: 'database',
        permissions: ['database:read'],
        inputSchema: z.object({
          table: z.string().optional().describe('Specific table to inspect (lists all if omitted)'),
          database_url: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dbUrl = input.database_url || process.env.DATABASE_URL;
          if (!dbUrl) return { content: [{ type: 'text', text: 'Error: DATABASE_URL not set' }], isError: true };
          const query = input.table
            ? `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = '${input.table}' ORDER BY ordinal_position;`
            : `SELECT table_name, (SELECT count(*) FROM information_schema.columns c WHERE c.table_name = t.table_name) as columns FROM information_schema.tables t WHERE table_schema = 'public' ORDER BY table_name;`;
          try {
            const { stdout } = await execAsync(`psql "${dbUrl}" -c "${query}" --no-password`, { timeout: 15000 });
            return { content: [{ type: 'text', text: stdout }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
      {
        name: 'pg_backup',
        description: 'Create a database backup using pg_dump.',
        category: 'database',
        permissions: ['database:read'],
        inputSchema: z.object({
          output: z.string().describe('Output file path (relative to workspace)'),
          format: z.enum(['plain', 'custom', 'directory']).optional().describe('Backup format'),
          database_url: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dbUrl = input.database_url || process.env.DATABASE_URL;
          if (!dbUrl) return { content: [{ type: 'text', text: 'Error: DATABASE_URL not set' }], isError: true };
          const format = input.format || 'custom';
          const outPath = require('path').resolve(ctx.workspacePath, input.output);
          const cmd = `pg_dump "${dbUrl}" --format=${format} --file="${outPath}" --no-password`;
          try {
            await execAsync(cmd, { timeout: 120000 });
            return { content: [{ type: 'text', text: `Backup created: ${input.output}` }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Backup failed: ${error.stderr || error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'pg_restore',
        description: 'Restore a database from a backup file.',
        category: 'database',
        permissions: ['database:write'],
        inputSchema: z.object({
          input: z.string().describe('Backup file path (relative to workspace)'),
          database_url: z.string().optional(),
          clean: z.boolean().optional().describe('Drop objects before recreating'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dbUrl = input.database_url || process.env.DATABASE_URL;
          if (!dbUrl) return { content: [{ type: 'text', text: 'Error: DATABASE_URL not set' }], isError: true };
          const inPath = require('path').resolve(ctx.workspacePath, input.input);
          const cleanFlag = input.clean ? '--clean' : '';
          const cmd = `pg_restore "${inPath}" --dbname="${dbUrl}" ${cleanFlag} --no-password`;
          try {
            const { stdout, stderr } = await execAsync(cmd, { timeout: 120000 });
            return { content: [{ type: 'text', text: (stdout + stderr).trim() || 'Restore completed' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Restore failed: ${error.stderr || error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'pg_prisma_migrate',
        description: 'Run Prisma migrations (dev, deploy, reset).',
        category: 'database',
        permissions: ['database:write'],
        inputSchema: z.object({
          command: z.enum(['dev', 'deploy', 'reset', 'status']).describe('Migration command'),
          name: z.string().optional().describe('Migration name (for dev)'),
          cwd: z.string().optional().describe('Directory containing prisma/schema.prisma'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          let cmd = `npx prisma migrate ${input.command}`;
          if (input.command === 'dev' && input.name) cmd += ` --name "${input.name}"`;
          if (input.command === 'reset') cmd += ' --force';
          try {
            const { stdout, stderr } = await execAsync(cmd, { cwd, timeout: 60000 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
      {
        name: 'pg_prisma_seed',
        description: 'Run the Prisma database seed command.',
        category: 'database',
        permissions: ['database:write'],
        inputSchema: z.object({
          cwd: z.string().optional().describe('Directory containing prisma seed'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? require('path').resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          try {
            const { stdout, stderr } = await execAsync('npx prisma db seed', { cwd, timeout: 60000 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('PostgreSQL plugin loaded');
  },
};
