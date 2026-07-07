import { z } from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export const projectAnalysisPlugin: MCPPlugin = {
  name: 'project-analysis',
  version: '1.0.0',
  description: 'Project analysis: architecture detection, dependencies, circular deps, unused files',

  capabilities: {
    tools: [
      {
        name: 'project_analyze',
        description: 'Analyze the MerePath project structure. Returns architecture overview, packages, file counts, and tech stack.',
        category: 'project',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          directory: z.string().optional().describe('Subdirectory to analyze (defaults to workspace root)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dir = input.directory ? path.resolve(ctx.workspacePath, input.directory) : ctx.workspacePath;
          const analysis: any = { path: dir, type: 'unknown', packages: [], techStack: [], stats: {} };

          // Detect monorepo
          const turboPath = path.join(dir, 'turbo.json');
          const rootPkg = path.join(dir, 'package.json');
          if (await exists(turboPath)) analysis.type = 'turborepo-monorepo';
          else if (await exists(rootPkg)) analysis.type = 'node-project';

          // Count files
          let fileCount = 0, tsCount = 0, tsxCount = 0, testCount = 0;
          await walk(dir, (f) => {
            fileCount++;
            if (f.endsWith('.ts')) tsCount++;
            if (f.endsWith('.tsx')) tsxCount++;
            if (f.includes('.test.') || f.includes('.spec.')) testCount++;
          });
          analysis.stats = { totalFiles: fileCount, typescript: tsCount, react: tsxCount, tests: testCount };

          // Detect packages
          const packagesDir = path.join(dir, 'packages');
          const appsDir = path.join(dir, 'apps');
          if (await exists(packagesDir)) {
            const pkgs = await fs.readdir(packagesDir);
            analysis.packages.push(...pkgs.map(p => `packages/${p}`));
          }
          if (await exists(appsDir)) {
            const apps = await fs.readdir(appsDir);
            analysis.packages.push(...apps.map(a => `apps/${a}`));
          }

          // Detect tech stack from root package.json
          if (await exists(rootPkg)) {
            const pkg = JSON.parse(await fs.readFile(rootPkg, 'utf-8'));
            const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
            if (allDeps.turbo) analysis.techStack.push('Turborepo');
            if (allDeps.expo) analysis.techStack.push('Expo');
            if (allDeps.prisma || allDeps['@prisma/client']) analysis.techStack.push('Prisma');
            if (allDeps.express) analysis.techStack.push('Express');
            if (allDeps['socket.io']) analysis.techStack.push('Socket.IO');
            if (allDeps['firebase-admin']) analysis.techStack.push('Firebase');
          }

          return { content: [{ type: 'text', text: JSON.stringify(analysis, null, 2) }] };
        },
      },
      {
        name: 'project_detect_dependencies',
        description: 'List all dependencies across the monorepo with version info.',
        category: 'project',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          package: z.string().optional().describe('Specific package to analyze (e.g., "packages/api")'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const pkgPath = input.package
            ? path.join(ctx.workspacePath, input.package, 'package.json')
            : path.join(ctx.workspacePath, 'package.json');

          if (!await exists(pkgPath)) {
            return { content: [{ type: 'text', text: `No package.json found at ${pkgPath}` }], isError: true };
          }

          const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
          const deps = Object.entries(pkg.dependencies || {}).map(([n, v]) => `  ${n}: ${v}`);
          const devDeps = Object.entries(pkg.devDependencies || {}).map(([n, v]) => `  ${n}: ${v}`);

          return {
            content: [{
              type: 'text',
              text: `📦 ${pkg.name}@${pkg.version}\n\nDependencies (${deps.length}):\n${deps.join('\n')}\n\nDevDependencies (${devDeps.length}):\n${devDeps.join('\n')}`,
            }],
          };
        },
      },
      {
        name: 'project_find_unused_files',
        description: 'Find files that are not imported by any other file in the project.',
        category: 'project',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          directory: z.string().optional().describe('Directory to scan (e.g., "apps/passenger/src")'),
          extensions: z.string().optional().describe('File extensions to check (default: ".ts,.tsx")'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dir = input.directory ? path.resolve(ctx.workspacePath, input.directory) : ctx.workspacePath;
          const exts = (input.extensions || '.ts,.tsx').split(',');
          const allFiles: string[] = [];
          const importedFiles = new Set<string>();

          await walk(dir, async (filePath) => {
            if (exts.some((e: string) => filePath.endsWith(e))) {
              allFiles.push(filePath);
              const content = await fs.readFile(filePath, 'utf-8');
              const importMatches = content.matchAll(/from\s+['"]([^'"]+)['"]/g);
              for (const match of importMatches) {
                const imp = match[1];
                if (imp.startsWith('.')) {
                  const resolved = path.resolve(path.dirname(filePath), imp);
                  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
                    importedFiles.add(resolved + ext);
                  }
                }
              }
            }
          });

          const unused = allFiles.filter(f => {
            const base = f.replace(/\.(ts|tsx)$/, '');
            return !importedFiles.has(f) && !importedFiles.has(base) && !f.includes('index.');
          });

          const relative = unused.map(f => path.relative(ctx.workspacePath, f).replace(/\\/g, '/'));
          return { content: [{ type: 'text', text: relative.length ? `Potentially unused files (${relative.length}):\n${relative.join('\n')}` : 'No unused files detected' }] };
        },
      },
      {
        name: 'project_architecture_map',
        description: 'Generate a visual map of the project architecture showing modules and their relationships.',
        category: 'project',
        permissions: ['filesystem:read'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const lines: string[] = ['# MerePath Architecture Map\n'];

          const packagesDir = path.join(ctx.workspacePath, 'packages');
          const appsDir = path.join(ctx.workspacePath, 'apps');

          if (await exists(packagesDir)) {
            lines.push('## Packages (Backend/Shared)');
            for (const pkg of await fs.readdir(packagesDir)) {
              const pkgJson = path.join(packagesDir, pkg, 'package.json');
              if (await exists(pkgJson)) {
                const data = JSON.parse(await fs.readFile(pkgJson, 'utf-8'));
                lines.push(`- **${data.name}** — ${pkg}/`);
              }
            }
          }

          if (await exists(appsDir)) {
            lines.push('\n## Apps (Frontend)');
            for (const app of await fs.readdir(appsDir)) {
              const pkgJson = path.join(appsDir, app, 'package.json');
              if (await exists(pkgJson)) {
                const data = JSON.parse(await fs.readFile(pkgJson, 'utf-8'));
                lines.push(`- **${data.name}** — apps/${app}/`);
              }
            }
          }

          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Project Analysis plugin loaded');
  },
};

async function exists(p: string): Promise<boolean> {
  try { await fs.access(p); return true; } catch { return false; }
}

async function walk(dir: string, callback: (file: string) => void | Promise<void>) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (['node_modules', '.git', 'dist', 'dist-test', '.expo', 'android', 'ios'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, callback);
      else await callback(full);
    }
  } catch { /* skip unreadable dirs */ }
}
