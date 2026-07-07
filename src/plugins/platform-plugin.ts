import { z } from 'zod';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';
import { WorkspaceManager, AIMemory, KnowledgeBase, Observability, SecretsManager } from '../platform';

let workspace: WorkspaceManager;
let memory: AIMemory;
let knowledge: KnowledgeBase;
let observability: Observability;
let secrets: SecretsManager;

export const platformPlugin: MCPPlugin = {
  name: 'smartdev-platform',
  version: '2.0.0',
  description: 'SmartDev Platform: workspace management, AI memory, knowledge base, observability, secrets',

  capabilities: {
    tools: [
      // ==================== Workspace ====================
      {
        name: 'workspace_register',
        description: 'Register a project in the SmartDev workspace.',
        category: 'platform',
        inputSchema: z.object({
          path: z.string().describe('Absolute path to the project'),
          name: z.string().optional().describe('Project name/ID'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const project = await workspace.registerProject(input.path, input.name);
          return { content: [{ type: 'text', text: `Registered: ${project.name} (${project.type})\nTech: ${project.techStack.join(', ')}` }] };
        },
      },
      {
        name: 'workspace_switch',
        description: 'Switch active project in the workspace.',
        category: 'platform',
        inputSchema: z.object({ id: z.string().describe('Project ID to switch to') }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const project = await workspace.switchProject(input.id);
          return { content: [{ type: 'text', text: `Active project: ${project.name} (${project.path})` }] };
        },
      },
      {
        name: 'workspace_list',
        description: 'List all registered projects.',
        category: 'platform',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projects = workspace.listProjects();
          const active = workspace.getActiveProject();
          const lines = projects.map(p => `${p.id === active?.id ? '▶' : ' '} ${p.name} (${p.type}) — ${p.path}`);
          return { content: [{ type: 'text', text: lines.length ? lines.join('\n') : 'No projects registered' }] };
        },
      },
      // ==================== AI Memory ====================
      {
        name: 'memory_remember',
        description: 'Store information in AI persistent memory. Use for architecture decisions, completed work, known issues.',
        category: 'platform',
        inputSchema: z.object({
          key: z.string().describe('Unique memory key'),
          content: z.string().describe('Content to remember'),
          category: z.enum(['architecture', 'database', 'api-contracts', 'coding-standards', 'milestones', 'issues', 'technical-debt', 'decisions', 'roadmap', 'general']),
          tags: z.array(z.string()).optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          await memory.remember(input.key, input.content, input.category, input.tags);
          return { content: [{ type: 'text', text: `Remembered: "${input.key}" [${input.category}]` }] };
        },
      },
      {
        name: 'memory_recall',
        description: 'Recall information from AI memory by key or search query.',
        category: 'platform',
        inputSchema: z.object({
          query: z.string().describe('Key or search query'),
          category: z.string().optional().describe('Filter by category'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          // Try exact key first
          const exact = memory.recall(input.query);
          if (exact) {
            return { content: [{ type: 'text', text: `[${exact.category}] ${exact.key}\n\n${exact.content}\n\nUpdated: ${exact.updatedAt}` }] };
          }
          // Search
          const results = memory.search(input.query);
          if (results.length === 0) return { content: [{ type: 'text', text: 'No memories found' }] };
          const text = results.map(r => `• [${r.category}] ${r.key}: ${r.content.slice(0, 100)}...`).join('\n');
          return { content: [{ type: 'text', text: `Found ${results.length} memories:\n${text}` }] };
        },
      },
      {
        name: 'memory_summary',
        description: 'Get a summary of all AI memory for the current project.',
        category: 'platform',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const all = memory.listAll();
          const byCategory = new Map<string, string[]>();
          for (const m of all) {
            const list = byCategory.get(m.category) || [];
            list.push(m.key);
            byCategory.set(m.category, list);
          }
          const lines = [`Total memories: ${all.length}\n`];
          for (const [cat, keys] of byCategory) {
            lines.push(`${cat} (${keys.length}): ${keys.join(', ')}`);
          }
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      // ==================== Observability ====================
      {
        name: 'observability_stats',
        description: 'Get tool usage statistics and execution metrics.',
        category: 'platform',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const summary = observability.getSummary();
          const stats = observability.getToolStats();
          const top = Object.entries(stats)
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 10)
            .map(([name, s]) => `  ${name}: ${s.count} calls, avg ${s.avgDuration}ms, ${s.errorRate}% errors`)
            .join('\n');
          return { content: [{ type: 'text', text: `${summary}\n\nTool Stats:\n${top || '  No data yet'}` }] };
        },
      },
      {
        name: 'observability_history',
        description: 'Get recent tool execution history.',
        category: 'platform',
        inputSchema: z.object({ limit: z.number().optional() }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const history = observability.getExecutionHistory(input.limit || 20);
          const lines = history.map(h => `${new Date(h.startedAt).toISOString().slice(11, 19)} ${h.isError ? '❌' : '✅'} ${h.toolName} (${h.duration}ms)`);
          return { content: [{ type: 'text', text: lines.length ? lines.join('\n') : 'No execution history' }] };
        },
      },
      // ==================== Secrets ====================
      {
        name: 'secrets_validate',
        description: 'Validate that required secrets/env vars are configured.',
        category: 'platform',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          keys: z.array(z.string()).describe('Required secret/env var names to validate'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const result = secrets.validateRequired(input.keys);
          if (result.valid) return { content: [{ type: 'text', text: '✅ All required secrets are configured' }] };
          return { content: [{ type: 'text', text: `❌ Missing secrets (${result.missing.length}):\n${result.missing.map(k => `  • ${k}`).join('\n')}` }], isError: true };
        },
      },
      {
        name: 'secrets_list',
        description: 'List stored secret keys (values are hidden).',
        category: 'platform',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const keys = secrets.list();
          return { content: [{ type: 'text', text: keys.length ? `Stored secrets:\n${keys.map(k => `  • ${k}`).join('\n')}` : 'No secrets stored' }] };
        },
      },
    ],
    resources: [
      {
        uri: 'smartdev://memory/summary',
        name: 'AI Memory Summary',
        description: 'Summary of all project memories',
        mimeType: 'text/plain',
        handler: async () => ({
          contents: [{ uri: 'smartdev://memory/summary', mimeType: 'text/plain', text: memory.getContextSummary() }],
        }),
      },
      {
        uri: 'smartdev://workspace/info',
        name: 'Workspace Info',
        description: 'Current workspace and active project info',
        mimeType: 'application/json',
        handler: async () => ({
          contents: [{
            uri: 'smartdev://workspace/info',
            mimeType: 'application/json',
            text: JSON.stringify({ active: workspace.getActiveProject(), projects: workspace.listProjects().length }),
          }],
        }),
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    workspace = new WorkspaceManager(ctx.workspacePath, ctx.logger);
    await workspace.initialize();

    // Auto-register current workspace
    const active = workspace.getActiveProject();
    if (!active) {
      await workspace.registerProject(ctx.workspacePath, 'merepath');
      await workspace.switchProject('merepath');
    }

    memory = new AIMemory(ctx.workspacePath, workspace.getActiveProject()?.id || 'default', ctx.logger);
    await memory.initialize();

    knowledge = new KnowledgeBase(ctx.logger);
    observability = new Observability(ctx.logger);

    secrets = new SecretsManager(ctx.workspacePath, ctx.logger);
    await secrets.initialize();

    ctx.logger.info('SmartDev Platform initialized (workspace + memory + knowledge + observability + secrets)');
  },

  async shutdown(): Promise<void> {
    // Persist any pending state
  },
};

// Expose for other plugins
export function getObservability(): Observability { return observability; }
export function getMemory(): AIMemory { return memory; }
export function getWorkspace(): WorkspaceManager { return workspace; }
