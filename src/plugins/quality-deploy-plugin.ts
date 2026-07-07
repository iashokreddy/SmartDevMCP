import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

export const qualityDeployPlugin: MCPPlugin = {
  name: 'quality-deploy',
  version: '1.0.0',
  description: 'Code quality (lint, typecheck, dead code) and deployment tools (build, validate, checklist)',

  capabilities: {
    tools: [
      // ==================== Code Quality ====================
      {
        name: 'quality_typecheck',
        description: 'Run TypeScript type checking across all packages.',
        category: 'quality',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          package: z.string().optional().describe('Specific package (e.g., "packages/api", "apps/passenger")'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.package ? path.resolve(ctx.workspacePath, input.package) : ctx.workspacePath;
          try {
            const tscPath = path.join(ctx.workspacePath, 'node_modules/typescript/bin/tsc');
            const { stdout, stderr } = await execAsync(`node "${tscPath}" --noEmit`, { cwd, timeout: 60000 });
            return { content: [{ type: 'text', text: stdout || stderr || '✅ No type errors' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Type errors found:\n${error.stdout || error.stderr}` }], isError: true };
          }
        },
      },
      {
        name: 'quality_lint',
        description: 'Run ESLint and optionally auto-fix issues.',
        category: 'quality',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          fix: z.boolean().optional().describe('Auto-fix issues'),
          package: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.package ? path.resolve(ctx.workspacePath, input.package) : ctx.workspacePath;
          const fixFlag = input.fix ? '--fix' : '';
          try {
            const { stdout } = await execAsync(`npx eslint . ${fixFlag} --format stylish`, { cwd, timeout: 60000 });
            return { content: [{ type: 'text', text: stdout || '✅ No lint issues' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stdout || error.message }], isError: true };
          }
        },
      },
      {
        name: 'quality_dependency_audit',
        description: 'Audit dependencies for vulnerabilities and outdated packages.',
        category: 'quality',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          package: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.package ? path.resolve(ctx.workspacePath, input.package) : ctx.workspacePath;
          try {
            const { stdout } = await execAsync('npm audit --json', { cwd, timeout: 30000 });
            const audit = JSON.parse(stdout);
            const summary = `Vulnerabilities: ${audit.metadata?.vulnerabilities?.total || 0}\n  Critical: ${audit.metadata?.vulnerabilities?.critical || 0}\n  High: ${audit.metadata?.vulnerabilities?.high || 0}\n  Moderate: ${audit.metadata?.vulnerabilities?.moderate || 0}`;
            return { content: [{ type: 'text', text: summary }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stdout || error.message }] };
          }
        },
      },
      {
        name: 'quality_bundle_size',
        description: 'Analyze bundle size for the React Native app.',
        category: 'quality',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          platform: z.enum(['ios', 'android']).optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const platform = input.platform || 'android';
          const cwd = path.resolve(ctx.workspacePath, 'apps/passenger');
          try {
            const { stdout } = await execAsync(`npx expo export --platform ${platform} --output-dir dist-bundle`, { cwd, timeout: 120000 });
            return { content: [{ type: 'text', text: stdout || 'Bundle export completed. Check dist-bundle/ for sizes.' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.message }], isError: true };
          }
        },
      },
      // ==================== Deployment ====================
      {
        name: 'deploy_docker_build',
        description: 'Build Docker image for MerePath API server.',
        category: 'deployment',
        permissions: ['docker:manage'],
        inputSchema: z.object({
          tag: z.string().optional().describe('Image tag (default: merepath-api:latest)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const tag = input.tag || 'merepath-api:latest';
          try {
            const { stdout, stderr } = await execAsync(`docker build -t ${tag} .`, { cwd: ctx.workspacePath, timeout: 300000 });
            return { content: [{ type: 'text', text: `Built: ${tag}\n${(stdout + stderr).slice(-500)}` }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Build failed: ${error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'deploy_android_build',
        description: 'Build Android APK or AAB using Expo/EAS.',
        category: 'deployment',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          profile: z.enum(['development', 'preview', 'production']).optional(),
          type: z.enum(['apk', 'aab']).optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const profile = input.profile || 'preview';
          const cwd = path.resolve(ctx.workspacePath, 'apps/passenger');
          try {
            const { stdout, stderr } = await execAsync(`npx eas build --platform android --profile ${profile} --non-interactive`, { cwd, timeout: 600000 });
            return { content: [{ type: 'text', text: (stdout + stderr).trim() }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
      {
        name: 'deploy_environment_validate',
        description: 'Validate all required environment variables are set for a target environment.',
        category: 'deployment',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          environment: z.enum(['development', 'staging', 'production']).describe('Target environment'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const required = [
            'DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET',
            'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY',
            'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'GOOGLE_MAPS_API_KEY',
          ];
          const missing: string[] = [];
          const set: string[] = [];
          for (const key of required) {
            if (process.env[key]) set.push(key);
            else missing.push(key);
          }
          const status = missing.length === 0 ? '✅ All variables set' : `❌ Missing ${missing.length} variables`;
          return { content: [{ type: 'text', text: `Environment: ${input.environment}\n${status}\n\nSet (${set.length}): ${set.join(', ')}\nMissing (${missing.length}): ${missing.join(', ')}` }] };
        },
      },
      {
        name: 'deploy_production_checklist',
        description: 'Generate a production readiness checklist for MerePath deployment.',
        category: 'deployment',
        permissions: ['filesystem:read'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const checks = [
            { item: 'TypeScript compiles (API)', check: () => execAsync('node node_modules/typescript/bin/tsc --noEmit', { cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 30000 }) },
            { item: 'TypeScript compiles (App)', check: () => execAsync('node node_modules/typescript/bin/tsc --noEmit', { cwd: path.join(ctx.workspacePath, 'apps/passenger'), timeout: 30000 }) },
            { item: 'Tests pass', check: () => execAsync('npm test', { cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 60000 }) },
            { item: 'Docker compose valid', check: () => execAsync('docker compose config', { cwd: ctx.workspacePath, timeout: 10000 }) },
          ];
          const results: string[] = ['# Production Readiness Checklist\n'];
          for (const c of checks) {
            try { await c.check(); results.push(`✅ ${c.item}`); }
            catch { results.push(`❌ ${c.item}`); }
          }
          return { content: [{ type: 'text', text: results.join('\n') }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Quality & Deploy plugin loaded');
  },
};
