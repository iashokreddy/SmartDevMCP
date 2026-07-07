import { z } from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

interface MarketplaceEntry {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  category: string;
  tags: string[];
  downloadCount: number;
  rating: number;
  installedAt?: string;
  isInstalled: boolean;
  dependencies: string[];
  homepage?: string;
  license: string;
}

const BUILT_IN_REGISTRY: MarketplaceEntry[] = [
  {
    id: 'smartdev-stripe',
    name: 'Stripe Payments',
    description: 'Stripe payment processing integration with webhooks, subscriptions, and invoices.',
    version: '1.0.0', author: 'SmartDev', category: 'payments', tags: ['stripe', 'payments'],
    downloadCount: 1240, rating: 4.8, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-slack',
    name: 'Slack Notifications',
    description: 'Send deployment alerts, CI/CD status, and incident notifications to Slack channels.',
    version: '1.2.0', author: 'SmartDev', category: 'notifications', tags: ['slack', 'notifications', 'alerts'],
    downloadCount: 3450, rating: 4.9, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-jira',
    name: 'Jira Integration',
    description: 'Sync roadmap items, bugs, and sprints with Jira. Create issues from code analysis.',
    version: '2.0.0', author: 'SmartDev', category: 'project-management', tags: ['jira', 'agile', 'tickets'],
    downloadCount: 2890, rating: 4.6, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-sentry',
    name: 'Sentry Error Tracking',
    description: 'Monitor production errors, auto-create tech debt items from Sentry issues.',
    version: '1.5.0', author: 'SmartDev', category: 'monitoring', tags: ['sentry', 'errors', 'monitoring'],
    downloadCount: 2100, rating: 4.7, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-datadog',
    name: 'Datadog APM',
    description: 'Advanced APM metrics, distributed tracing, and custom dashboards via Datadog.',
    version: '1.0.0', author: 'SmartDev', category: 'observability', tags: ['datadog', 'apm', 'metrics'],
    downloadCount: 980, rating: 4.5, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-aws',
    name: 'AWS Deployment',
    description: 'Deploy to AWS ECS, RDS, ElastiCache, S3, CloudFront. Generate Terraform IaC.',
    version: '3.0.0', author: 'SmartDev', category: 'cloud', tags: ['aws', 'ecs', 'terraform', 'cloud'],
    downloadCount: 4200, rating: 4.8, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-azure',
    name: 'Azure Deployment',
    description: 'Deploy to Azure App Service, AKS, Azure DB, Redis Cache. Generate Bicep/ARM templates.',
    version: '2.5.0', author: 'SmartDev', category: 'cloud', tags: ['azure', 'aks', 'bicep', 'cloud'],
    downloadCount: 2340, rating: 4.7, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-k8s',
    name: 'Kubernetes Manager',
    description: 'Generate Helm charts, manage deployments, rolling updates, and health monitoring.',
    version: '2.0.0', author: 'SmartDev', category: 'orchestration', tags: ['kubernetes', 'helm', 'k8s'],
    downloadCount: 1870, rating: 4.6, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-openai',
    name: 'OpenAI Code Review',
    description: 'AI-powered code review, refactoring suggestions, and documentation generation.',
    version: '1.0.0', author: 'SmartDev', category: 'ai', tags: ['openai', 'code-review', 'ai'],
    downloadCount: 5600, rating: 4.9, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-firebase-admin',
    name: 'Firebase Admin Suite',
    description: 'Firebase user management, push notifications, Firestore operations, FCM bulk messaging.',
    version: '1.3.0', author: 'SmartDev', category: 'mobile', tags: ['firebase', 'fcm', 'push'],
    downloadCount: 1560, rating: 4.5, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-graphql',
    name: 'GraphQL Generator',
    description: 'Generate GraphQL schemas, resolvers, and queries from Prisma models.',
    version: '1.0.0', author: 'SmartDev', category: 'api', tags: ['graphql', 'api', 'codegen'],
    downloadCount: 890, rating: 4.3, isInstalled: false, dependencies: [], license: 'MIT',
  },
  {
    id: 'smartdev-react-native-ui',
    name: 'React Native UI Components',
    description: 'Pre-built animated components, charts, maps, and payment UI for React Native.',
    version: '2.0.0', author: 'SmartDev', category: 'mobile-ui', tags: ['react-native', 'ui', 'components'],
    downloadCount: 3200, rating: 4.7, isInstalled: false, dependencies: [], license: 'MIT',
  },
];

let installedPlugins = new Map<string, MarketplaceEntry>();
let storagePath: string;

async function loadInstalled(sp: string): Promise<void> {
  storagePath = path.join(sp, '.smartdev', 'marketplace');
  await fs.mkdir(storagePath, { recursive: true });
  try {
    const data = await fs.readFile(path.join(storagePath, 'installed.json'), 'utf-8');
    const parsed = JSON.parse(data);
    for (const p of parsed) installedPlugins.set(p.id, p);
  } catch { /* fresh */ }
}

async function saveInstalled(): Promise<void> {
  await fs.writeFile(
    path.join(storagePath, 'installed.json'),
    JSON.stringify(Array.from(installedPlugins.values()), null, 2)
  );
}

export const marketplacePlugin: MCPPlugin = {
  name: 'plugin-marketplace',
  version: '5.0.0',
  description: 'SmartDev Plugin Marketplace: browse, install, update, and manage plugins',

  capabilities: {
    tools: [
      {
        name: 'marketplace_browse',
        description: 'Browse available plugins in the SmartDev Marketplace.',
        category: 'marketplace',
        inputSchema: z.object({
          category: z.string().optional().describe('Filter by category (payments, cloud, monitoring, ai, mobile, api, etc.)'),
          search: z.string().optional().describe('Search by name or tag'),
          installed: z.boolean().optional().describe('Show only installed plugins'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          let plugins = BUILT_IN_REGISTRY.map(p => ({
            ...p,
            isInstalled: installedPlugins.has(p.id),
          }));
          if (input.installed) plugins = plugins.filter(p => p.isInstalled);
          if (input.category) plugins = plugins.filter(p => p.category === input.category);
          if (input.search) {
            const q = input.search.toLowerCase();
            plugins = plugins.filter(p =>
              p.name.toLowerCase().includes(q) ||
              p.description.toLowerCase().includes(q) ||
              p.tags.some(t => t.includes(q))
            );
          }
          if (plugins.length === 0) return { content: [{ type: 'text', text: 'No plugins found matching your criteria' }] };
          const lines = [
            `# SmartDev Plugin Marketplace (${plugins.length} plugins)\n`,
            ...plugins.map(p => [
              `## ${p.isInstalled ? '✅' : '📦'} ${p.name} v${p.version}`,
              `   ${p.description}`,
              `   Category: ${p.category} | ⭐ ${p.rating} | ↓ ${p.downloadCount}`,
              `   Tags: ${p.tags.join(', ')}`,
              `   ID: ${p.id} | License: ${p.license}`,
            ].join('\n')),
          ];
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      {
        name: 'marketplace_install',
        description: 'Install a plugin from the marketplace.',
        category: 'marketplace',
        inputSchema: z.object({
          id: z.string().describe('Plugin ID to install'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const plugin = BUILT_IN_REGISTRY.find(p => p.id === input.id);
          if (!plugin) return { content: [{ type: 'text', text: `Plugin "${input.id}" not found in marketplace` }], isError: true };
          if (installedPlugins.has(input.id)) return { content: [{ type: 'text', text: `Plugin "${plugin.name}" is already installed` }] };

          // Check dependencies
          const missingDeps = plugin.dependencies.filter(d => !installedPlugins.has(d));
          if (missingDeps.length > 0) {
            return {
              content: [{
                type: 'text',
                text: `❌ Cannot install "${plugin.name}": missing dependencies:\n${missingDeps.map(d => `  - ${d}`).join('\n')}\n\nInstall dependencies first.`,
              }],
              isError: true,
            };
          }

          const installed = { ...plugin, isInstalled: true, installedAt: new Date().toISOString() };
          installedPlugins.set(input.id, installed);
          await saveInstalled();

          return {
            content: [{
              type: 'text',
              text: [
                `✅ Plugin installed: ${plugin.name} v${plugin.version}`,
                `Category: ${plugin.category}`,
                `${plugin.description}`,
                '',
                '⚠️  Note: Restart the SmartDev MCP server to activate the plugin.',
                'Run: npm run dev (or restart the MCP server)',
              ].join('\n'),
            }],
          };
        },
      },
      {
        name: 'marketplace_uninstall',
        description: 'Uninstall a plugin.',
        category: 'marketplace',
        inputSchema: z.object({
          id: z.string().describe('Plugin ID to uninstall'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const plugin = installedPlugins.get(input.id);
          if (!plugin) return { content: [{ type: 'text', text: `Plugin "${input.id}" is not installed` }], isError: true };
          installedPlugins.delete(input.id);
          await saveInstalled();
          return { content: [{ type: 'text', text: `🗑️ Plugin uninstalled: ${plugin.name}\nRestart the MCP server to complete removal.` }] };
        },
      },
      {
        name: 'marketplace_update',
        description: 'Update an installed plugin to the latest version.',
        category: 'marketplace',
        inputSchema: z.object({
          id: z.string().optional().describe('Plugin ID to update (updates all if omitted)'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          if (input.id) {
            const installed = installedPlugins.get(input.id);
            if (!installed) return { content: [{ type: 'text', text: `Plugin "${input.id}" is not installed` }], isError: true };
            const latest = BUILT_IN_REGISTRY.find(p => p.id === input.id);
            if (!latest) return { content: [{ type: 'text', text: `Plugin "${input.id}" not found in registry` }], isError: true };
            installedPlugins.set(input.id, { ...latest, isInstalled: true, installedAt: installed.installedAt });
            await saveInstalled();
            return { content: [{ type: 'text', text: `✅ Updated ${latest.name}: ${installed.version} → ${latest.version}` }] };
          }
          // Update all
          let updated = 0;
          for (const [id, installed] of installedPlugins) {
            const latest = BUILT_IN_REGISTRY.find(p => p.id === id);
            if (latest && latest.version !== installed.version) {
              installedPlugins.set(id, { ...latest, isInstalled: true, installedAt: installed.installedAt });
              updated++;
            }
          }
          await saveInstalled();
          return { content: [{ type: 'text', text: `✅ Updated ${updated} plugin(s). Restart MCP server to apply.` }] };
        },
      },
      {
        name: 'marketplace_installed',
        description: 'List all installed plugins with versions.',
        category: 'marketplace',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const list = Array.from(installedPlugins.values());
          if (list.length === 0) return { content: [{ type: 'text', text: 'No marketplace plugins installed.\nUse marketplace_browse to discover plugins.' }] };
          const lines = list.map(p => `✅ ${p.name} v${p.version} (${p.category}) — installed ${p.installedAt?.slice(0, 10)}`);
          return { content: [{ type: 'text', text: `Installed Marketplace Plugins (${list.length}):\n${lines.join('\n')}` }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    await loadInstalled(ctx.workspacePath);
    ctx.logger.info(`Plugin Marketplace initialized: ${installedPlugins.size} plugins installed`);
  },

  async shutdown(): Promise<void> {},
};
