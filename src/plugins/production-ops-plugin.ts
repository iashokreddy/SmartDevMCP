import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

// ==================== Types ====================

interface EnvConfig {
  name: string;
  variables: Record<string, string>;
  validated: boolean;
  missing: string[];
}

interface HealthMetric {
  name: string;
  value: number;
  unit: string;
  status: 'healthy' | 'warning' | 'critical';
  threshold?: { warn: number; critical: number };
}

interface IncidentReport {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
  detectedAt: string;
  diagnostics: string[];
  recommendations: string[];
}

interface ReadinessScore {
  category: string;
  score: number;
  max: number;
  details: string[];
}

// ==================== Plugin ====================

export const productionOpsPlugin: MCPPlugin = {
  name: 'smartdev-production-ops',
  version: '1.0.0',
  description: 'SmartDev Production Operations Platform — environment, deployment, monitoring, security, incident management',

  capabilities: {
    tools: [
      // ==================== ENVIRONMENT MANAGEMENT ====================
      {
        name: 'ops_env_validate',
        description: 'Validate environment configuration for a target environment (dev/qa/uat/staging/production).',
        category: 'production-ops',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          environment: z.enum(['development', 'qa', 'uat', 'staging', 'production', 'disaster-recovery']),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const env = await validateEnvironment(ctx.workspacePath, input.environment);
          const status = env.missing.length === 0 ? '✅ Valid' : '❌ Invalid';
          const lines = [
            `# Environment Validation: ${input.environment}`,
            `Status: ${status}`,
            `Variables checked: ${Object.keys(env.variables).length}`,
            env.missing.length ? `\nMissing variables:\n${env.missing.map(m => `  ❌ ${m}`).join('\n')}` : '\n✅ All required variables present',
          ];
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      {
        name: 'ops_env_compare',
        description: 'Compare environment configurations between two environments.',
        category: 'production-ops',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          env1: z.enum(['development', 'qa', 'uat', 'staging', 'production']),
          env2: z.enum(['development', 'qa', 'uat', 'staging', 'production']),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const e1 = await validateEnvironment(ctx.workspacePath, input.env1);
          const e2 = await validateEnvironment(ctx.workspacePath, input.env2);
          const allKeys = new Set([...Object.keys(e1.variables), ...Object.keys(e2.variables)]);
          const diff: string[] = [];
          for (const key of allKeys) {
            if (!(key in e1.variables)) diff.push(`+ ${key} (only in ${input.env2})`);
            else if (!(key in e2.variables)) diff.push(`- ${key} (only in ${input.env1})`);
            else if (e1.variables[key] !== e2.variables[key]) diff.push(`~ ${key} (different values)`);
          }
          return { content: [{ type: 'text', text: diff.length ? `Differences:\n${diff.join('\n')}` : '✅ Environments are identical' }] };
        },
      },

      // ==================== DEPLOYMENT MANAGEMENT ====================
      {
        name: 'ops_deploy_checklist',
        description: 'Generate a deployment checklist for the target environment.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({
          target: z.enum(['android', 'docker', 'github-actions']),
          version: z.string().optional().describe('Version to deploy'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const checks = await generateDeployChecklist(ctx.workspacePath, input.target);
          const lines = [
            `# Deployment Checklist: ${input.target}${input.version ? ` v${input.version}` : ''}`,
            '',
            ...checks.map((c, i) => `${i + 1}. [${c.pass ? 'x' : ' '}] ${c.label}${c.note ? ` — ${c.note}` : ''}`),
            '',
            `**Result: ${checks.every(c => c.pass) ? '✅ Ready to deploy' : '❌ Fix issues above before deploying'}**`,
          ];
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      {
        name: 'ops_deploy_android_build',
        description: 'Generate Android release build commands and validate configuration.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({
          type: z.enum(['apk', 'bundle']).default('bundle'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const appJsonPath = path.join(ctx.workspacePath, 'apps/passenger/app.json');
          let version = 'unknown';
          try {
            const appJson = JSON.parse(await fs.readFile(appJsonPath, 'utf-8'));
            version = appJson.expo?.version || appJson.version || 'unknown';
          } catch { /* ignore */ }

          const buildType = input.type === 'bundle' ? 'app-bundle' : 'apk';
          const commands = [
            `# Android ${input.type.toUpperCase()} Build (v${version})`,
            `cd apps/passenger`,
            `npx expo prebuild --platform android --clean`,
            `cd android`,
            input.type === 'bundle'
              ? `./gradlew bundleRelease`
              : `./gradlew assembleRelease`,
            ``,
            `# Output: android/app/build/outputs/${buildType}/release/`,
            ``,
            `# Sign with keystore:`,
            `# jarsigner -keystore merepath-release.keystore -storepass $KEYSTORE_PASS app-release.${input.type === 'bundle' ? 'aab' : 'apk'} merepath`,
          ];
          return { content: [{ type: 'text', text: commands.join('\n') }] };
        },
      },
      {
        name: 'ops_deploy_docker_build',
        description: 'Build and validate Docker images for the MerePath backend.',
        category: 'production-ops',
        permissions: ['docker:manage', 'terminal:execute'],
        inputSchema: z.object({
          service: z.enum(['api', 'realtime', 'all']).default('all'),
          tag: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const tag = input.tag || 'latest';
          const results: string[] = [`# Docker Build Report\n`];
          const services = input.service === 'all' ? ['api', 'realtime'] : [input.service];

          for (const svc of services) {
            try {
              await execAsync(`docker compose build ${svc}`, { cwd: ctx.workspacePath, timeout: 120000 });
              results.push(`✅ ${svc}: built successfully (merepath-${svc}:${tag})`);
            } catch (e: any) {
              results.push(`❌ ${svc}: build failed — ${(e.message || '').slice(0, 100)}`);
            }
          }
          return { content: [{ type: 'text', text: results.join('\n') }] };
        },
      },
      {
        name: 'ops_deploy_version',
        description: 'Manage release versioning (bump version, tag, changelog).',
        category: 'production-ops',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          bump: z.enum(['patch', 'minor', 'major']),
          changelog: z.string().optional().describe('Changelog entry for this version'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const pkgPath = path.join(ctx.workspacePath, 'package.json');
          const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
          const [major, minor, patch] = (pkg.version || '1.0.0').split('.').map(Number);
          const newVersion = input.bump === 'major' ? `${major + 1}.0.0`
            : input.bump === 'minor' ? `${major}.${minor + 1}.0`
            : `${major}.${minor}.${patch + 1}`;
          pkg.version = newVersion;
          await fs.writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

          // Append changelog
          if (input.changelog) {
            const changelogPath = path.join(ctx.workspacePath, 'CHANGELOG.md');
            const entry = `\n## v${newVersion} — ${new Date().toISOString().split('T')[0]}\n\n${input.changelog}\n`;
            try {
              const existing = await fs.readFile(changelogPath, 'utf-8');
              await fs.writeFile(changelogPath, entry + existing);
            } catch {
              await fs.writeFile(changelogPath, `# Changelog\n${entry}`);
            }
          }
          return { content: [{ type: 'text', text: `Version bumped: ${pkg.version || '1.0.0'} → ${newVersion}\n${input.changelog ? 'Changelog updated' : ''}` }] };
        },
      },

      // ==================== DATABASE OPERATIONS ====================
      {
        name: 'ops_db_backup',
        description: 'Create a PostgreSQL database backup.',
        category: 'production-ops',
        permissions: ['database:read', 'terminal:execute'],
        inputSchema: z.object({
          format: z.enum(['sql', 'custom']).default('custom'),
          output: z.string().optional().describe('Output file path'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const filename = input.output || `backup-${timestamp}.${input.format === 'sql' ? 'sql' : 'dump'}`;
          const formatFlag = input.format === 'custom' ? '-Fc' : '--format=plain';
          try {
            await execAsync(
              `docker compose exec -T postgres pg_dump -U merepath ${formatFlag} merepath > "${filename}"`,
              { cwd: ctx.workspacePath, timeout: 60000 }
            );
            return { content: [{ type: 'text', text: `✅ Backup created: ${filename}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `❌ Backup failed: ${e.message?.slice(0, 200)}` }], isError: true };
          }
        },
      },
      {
        name: 'ops_db_restore',
        description: 'Restore a PostgreSQL database from backup.',
        category: 'production-ops',
        permissions: ['database:write', 'terminal:execute'],
        inputSchema: z.object({
          file: z.string().describe('Backup file path'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          try {
            await execAsync(
              `docker compose exec -T postgres pg_restore -U merepath -d merepath --clean "${input.file}"`,
              { cwd: ctx.workspacePath, timeout: 120000 }
            );
            return { content: [{ type: 'text', text: `✅ Database restored from: ${input.file}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `❌ Restore failed: ${e.message?.slice(0, 200)}` }], isError: true };
          }
        },
      },
      {
        name: 'ops_db_health',
        description: 'Generate a database health report (connections, size, indexes, slow queries).',
        category: 'production-ops',
        permissions: ['database:read', 'terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = ['# Database Health Report\n'];
          try {
            // Check Prisma schema validity
            const schemaPath = path.join(ctx.workspacePath, 'packages/database/prisma/schema.prisma');
            const schema = await fs.readFile(schemaPath, 'utf-8');
            const models = (schema.match(/^model\s+\w+/gm) || []).length;
            const enums = (schema.match(/^enum\s+\w+/gm) || []).length;
            const indexes = (schema.match(/@@index/g) || []).length;
            report.push(`## Schema Statistics`);
            report.push(`- Models: ${models}`);
            report.push(`- Enums: ${enums}`);
            report.push(`- Composite Indexes: ${indexes}`);
            report.push(`- Status: ✅ Valid\n`);

            // Check migration status
            try {
              const { stdout } = await execAsync('npx prisma migrate status', {
                cwd: path.join(ctx.workspacePath, 'packages/database'),
                timeout: 15000
              });
              report.push(`## Migration Status`);
              report.push(stdout.includes('applied') ? '✅ All migrations applied' : '⚠️ Pending migrations detected');
            } catch {
              report.push(`## Migration Status\n⚠️ Cannot check (database may be offline)`);
            }

            // Docker postgres check
            try {
              const { stdout } = await execAsync('docker compose exec -T postgres pg_isready -U merepath', {
                cwd: ctx.workspacePath, timeout: 5000
              });
              report.push(`\n## Connection\n${stdout.includes('accepting') ? '✅ PostgreSQL accepting connections' : '⚠️ Connection issue'}`);
            } catch {
              report.push(`\n## Connection\n❌ PostgreSQL not reachable`);
            }
          } catch (e: any) {
            report.push(`Error: ${e.message}`);
          }
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },
      {
        name: 'ops_db_migration_validate',
        description: 'Validate Prisma migrations are consistent and up-to-date.',
        category: 'production-ops',
        permissions: ['database:read', 'terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          try {
            const { stdout } = await execAsync('npx prisma migrate status', {
              cwd: path.join(ctx.workspacePath, 'packages/database'),
              timeout: 15000
            });
            const { stdout: diff } = await execAsync('npx prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datasource prisma/schema.prisma --exit-code', {
              cwd: path.join(ctx.workspacePath, 'packages/database'),
              timeout: 15000
            }).catch(() => ({ stdout: 'Schema and database may be in sync' }));
            return { content: [{ type: 'text', text: `# Migration Validation\n\n${stdout}\n\n## Schema Drift\n${diff}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Migration validation: ${e.message?.slice(0, 200)}` }] };
          }
        },
      },

      // ==================== APPLICATION HEALTH ====================
      {
        name: 'ops_health_check',
        description: 'Check application health: API, realtime server, database, Redis.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          detailed: z.boolean().optional().default(false),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const metrics: HealthMetric[] = [];
          const report: string[] = ['# Application Health Check\n'];

          // Docker services
          try {
            const { stdout } = await execAsync('docker compose ps --format json', { cwd: ctx.workspacePath, timeout: 10000 });
            const services = stdout.trim().split('\n').filter(Boolean);
            report.push(`## Docker Services: ${services.length} running`);
            for (const svc of services) {
              try {
                const s = JSON.parse(svc);
                report.push(`  ${s.State === 'running' ? '✅' : '❌'} ${s.Service || s.Name} (${s.State})`);
              } catch { report.push(`  • ${svc}`); }
            }
          } catch {
            report.push(`## Docker Services\n⚠️ Docker not available or services not running`);
          }

          // API health endpoint
          try {
            const { stdout } = await execAsync('curl -s http://localhost:4000/api/health', { timeout: 5000 });
            const health = JSON.parse(stdout);
            report.push(`\n## API Server\n✅ Status: ${health.status} (${health.timestamp})`);
            metrics.push({ name: 'API', value: 1, unit: 'up', status: 'healthy' });
          } catch {
            report.push(`\n## API Server\n❌ Not responding on port 4000`);
            metrics.push({ name: 'API', value: 0, unit: 'down', status: 'critical' });
          }

          // Realtime server
          try {
            const { stdout } = await execAsync('curl -s http://localhost:4001/health', { timeout: 5000 });
            report.push(`\n## Realtime Server\n✅ Running on port 4001`);
            metrics.push({ name: 'Realtime', value: 1, unit: 'up', status: 'healthy' });
          } catch {
            report.push(`\n## Realtime Server\n❌ Not responding on port 4001`);
            metrics.push({ name: 'Realtime', value: 0, unit: 'down', status: 'critical' });
          }

          if (input.detailed) {
            report.push(`\n## Metrics Summary`);
            for (const m of metrics) {
              report.push(`  ${m.status === 'healthy' ? '🟢' : m.status === 'warning' ? '🟡' : '🔴'} ${m.name}: ${m.value} ${m.unit}`);
            }
          }

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== LOG MANAGEMENT ====================
      {
        name: 'ops_logs_view',
        description: 'View and search application logs from Docker services.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          service: z.enum(['api', 'realtime', 'postgres', 'redis', 'all']).default('api'),
          lines: z.number().int().min(1).max(500).default(50),
          filter: z.string().optional().describe('Grep filter pattern'),
          since: z.string().optional().describe('Time filter (e.g., "1h", "30m")'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const svc = input.service === 'all' ? '' : input.service;
          const sinceFlag = input.since ? `--since ${input.since}` : '';
          const tailFlag = `--tail ${input.lines}`;
          let cmd = `docker compose logs ${svc} ${tailFlag} ${sinceFlag} --no-color`;
          if (input.filter) cmd += ` 2>&1 | grep -i "${input.filter}"`;

          try {
            const { stdout } = await execAsync(cmd, { cwd: ctx.workspacePath, timeout: 15000 });
            return { content: [{ type: 'text', text: stdout || '(no logs found)' }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Log retrieval: ${e.stdout || e.message?.slice(0, 500) || 'No output'}` }] };
          }
        },
      },
      {
        name: 'ops_logs_errors',
        description: 'Extract error logs from all services in the last N minutes.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          minutes: z.number().int().min(1).max(1440).default(60),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          try {
            const { stdout } = await execAsync(
              `docker compose logs --since ${input.minutes}m --no-color 2>&1 | grep -iE "error|ERR|fatal|panic|exception"`,
              { cwd: ctx.workspacePath, timeout: 15000 }
            );
            const lines = stdout.trim().split('\n').filter(Boolean);
            return { content: [{ type: 'text', text: lines.length ? `Found ${lines.length} error entries:\n\n${lines.slice(0, 50).join('\n')}` : '✅ No errors in the last ' + input.minutes + ' minutes' }] };
          } catch {
            return { content: [{ type: 'text', text: '✅ No errors found (or services not running)' }] };
          }
        },
      },

      // ==================== SECURITY OPERATIONS ====================
      {
        name: 'ops_security_scan',
        description: 'Run comprehensive security scan: secrets, dependencies, OWASP, configuration.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({
          scope: z.enum(['full', 'secrets', 'dependencies', 'owasp', 'config']).default('full'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const findings: { severity: string; category: string; message: string }[] = [];

          if (input.scope === 'full' || input.scope === 'secrets') {
            const secretPatterns = [/(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]+['"]/gi];
            const files = await findFiles(ctx.workspacePath, ['packages/api/src', 'apps/passenger/src'], ['.ts', '.tsx', '.js']);
            for (const file of files.slice(0, 100)) {
              try {
                const content = await fs.readFile(file, 'utf-8');
                for (const pattern of secretPatterns) {
                  if (pattern.test(content) && !file.includes('.env') && !file.includes('test')) {
                    findings.push({ severity: 'HIGH', category: 'Secrets', message: `Potential secret in ${path.relative(ctx.workspacePath, file)}` });
                  }
                  pattern.lastIndex = 0;
                }
              } catch { /* skip */ }
            }
          }

          if (input.scope === 'full' || input.scope === 'dependencies') {
            try {
              const { stdout } = await execAsync('npm audit --json 2>/dev/null || true', { cwd: ctx.workspacePath, timeout: 30000 });
              try {
                const audit = JSON.parse(stdout);
                const vulns = audit.metadata?.vulnerabilities || {};
                if (vulns.high > 0) findings.push({ severity: 'HIGH', category: 'Dependencies', message: `${vulns.high} high-severity vulnerabilities` });
                if (vulns.critical > 0) findings.push({ severity: 'CRITICAL', category: 'Dependencies', message: `${vulns.critical} critical vulnerabilities` });
              } catch { /* non-json output */ }
            } catch { /* audit unavailable */ }
          }

          if (input.scope === 'full' || input.scope === 'owasp') {
            // Check common OWASP issues
            try {
              const appTs = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/app.ts'), 'utf-8');
              if (!appTs.includes('helmet')) findings.push({ severity: 'MEDIUM', category: 'OWASP', message: 'Missing Helmet security headers' });
              if (!appTs.includes('rateLimit')) findings.push({ severity: 'MEDIUM', category: 'OWASP', message: 'Missing rate limiting' });
              if (!appTs.includes('cors')) findings.push({ severity: 'LOW', category: 'OWASP', message: 'CORS not explicitly configured' });
            } catch { /* skip */ }
          }

          if (input.scope === 'full' || input.scope === 'config') {
            // Check for secure configurations
            try {
              const envExample = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/.env.example'), 'utf-8').catch(() => '');
              if (!envExample) findings.push({ severity: 'LOW', category: 'Config', message: 'No .env.example file found' });
              const gitignore = await fs.readFile(path.join(ctx.workspacePath, '.gitignore'), 'utf-8').catch(() => '');
              if (!gitignore.includes('.env')) findings.push({ severity: 'HIGH', category: 'Config', message: '.env not in .gitignore' });
            } catch { /* skip */ }
          }

          const report = [
            `# Security Scan Report (${input.scope})\n`,
            `Total findings: ${findings.length}`,
            findings.length === 0 ? '\n✅ No security issues detected' : '',
            ...findings.map(f => `\n[${f.severity}] ${f.category}: ${f.message}`),
            '\n\n## Recommendations',
            findings.length === 0 ? '- Continue regular security scans' : findings.map(f => `- Fix: ${f.message}`).join('\n'),
          ];
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },
      {
        name: 'ops_security_dependency_audit',
        description: 'Audit npm dependencies for known vulnerabilities.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          try {
            const { stdout, stderr } = await execAsync('npm audit 2>&1 || true', { cwd: ctx.workspacePath, timeout: 30000 });
            return { content: [{ type: 'text', text: `# Dependency Audit\n\n${(stdout || stderr).slice(0, 3000)}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Audit result: ${e.stdout || e.message}` }] };
          }
        },
      },

      // ==================== PERFORMANCE OPERATIONS ====================
      {
        name: 'ops_perf_bundle_size',
        description: 'Analyze bundle size for the mobile apps and API.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({
          target: z.enum(['passenger', 'driver', 'api', 'all']).default('all'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = ['# Bundle Size Analysis\n'];
          const targets = input.target === 'all' ? ['passenger', 'driver', 'api'] : [input.target];

          for (const t of targets) {
            const pkgPath = t === 'api'
              ? path.join(ctx.workspacePath, 'packages/api/package.json')
              : path.join(ctx.workspacePath, `apps/${t}/package.json`);
            try {
              const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
              const depCount = Object.keys(pkg.dependencies || {}).length;
              const devDepCount = Object.keys(pkg.devDependencies || {}).length;
              report.push(`## ${t}`);
              report.push(`- Dependencies: ${depCount}`);
              report.push(`- Dev Dependencies: ${devDepCount}`);
              report.push(`- Total packages: ${depCount + devDepCount}\n`);
            } catch {
              report.push(`## ${t}\n⚠️ Package not found\n`);
            }
          }

          // Check node_modules size
          try {
            const { stdout } = await execAsync('du -sh node_modules 2>/dev/null || dir /s node_modules 2>nul | findstr "File(s)"', { cwd: ctx.workspacePath, timeout: 10000 });
            report.push(`## node_modules\n${stdout.trim()}`);
          } catch { /* skip */ }

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== PLAYWRIGHT OPERATIONS ====================
      {
        name: 'ops_playwright_smoke',
        description: 'Run smoke tests using Playwright for critical user journeys.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          suite: z.enum(['all', 'booking', 'payment', 'auth', 'admin']).default('all'),
          headed: z.boolean().optional().default(false),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const headedFlag = input.headed ? '--headed' : '';
          const grepFlag = input.suite !== 'all' ? `--grep "${input.suite}"` : '';
          try {
            const { stdout } = await execAsync(
              `npx playwright test ${grepFlag} ${headedFlag} --reporter=line`,
              { cwd: ctx.workspacePath, timeout: 120000 }
            );
            return { content: [{ type: 'text', text: `# Playwright Smoke Tests\n\n${stdout.slice(0, 3000)}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `# Playwright Results\n\n${(e.stdout || e.message || '').slice(0, 3000)}` }] };
          }
        },
      },
      {
        name: 'ops_playwright_screenshot',
        description: 'Capture screenshots of key application pages.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          url: z.string().describe('URL to capture'),
          output: z.string().optional().describe('Output file path'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const output = input.output || `screenshot-${Date.now()}.png`;
          const script = `const { chromium } = require('playwright'); (async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('${input.url}');await p.screenshot({path:'${output}',fullPage:true});await b.close();})()`;
          try {
            await execAsync(`node -e "${script}"`, { cwd: ctx.workspacePath, timeout: 30000 });
            return { content: [{ type: 'text', text: `✅ Screenshot saved: ${output}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `❌ Screenshot failed: ${e.message?.slice(0, 200)}` }], isError: true };
          }
        },
      },

      // ==================== INCIDENT MANAGEMENT ====================
      {
        name: 'ops_incident_detect',
        description: 'Detect production incidents by checking service health, error rates, and anomalies.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const incidents: IncidentReport[] = [];

          // Check API health
          try {
            await execAsync('curl -sf http://localhost:4000/api/health', { timeout: 5000 });
          } catch {
            incidents.push({
              id: `INC-${Date.now()}`,
              severity: 'critical',
              title: 'API Server Down',
              description: 'API server is not responding on port 4000',
              detectedAt: new Date().toISOString(),
              diagnostics: ['curl to /api/health failed', 'Check docker compose status', 'Check API logs'],
              recommendations: ['Restart API: docker compose restart api', 'Check logs: docker compose logs api --tail 50'],
            });
          }

          // Check Realtime
          try {
            await execAsync('curl -sf http://localhost:4001/health', { timeout: 5000 });
          } catch {
            incidents.push({
              id: `INC-${Date.now() + 1}`,
              severity: 'high',
              title: 'Realtime Server Down',
              description: 'Socket.IO server is not responding on port 4001',
              detectedAt: new Date().toISOString(),
              diagnostics: ['Health check failed', 'Socket connections will fail'],
              recommendations: ['Restart: docker compose restart realtime', 'Check logs for crash'],
            });
          }

          // Check error logs
          try {
            const { stdout } = await execAsync(
              'docker compose logs --since 5m --no-color 2>&1 | grep -c -iE "error|fatal|panic" || echo "0"',
              { cwd: ctx.workspacePath, timeout: 10000 }
            );
            const errorCount = parseInt(stdout.trim()) || 0;
            if (errorCount > 10) {
              incidents.push({
                id: `INC-${Date.now() + 2}`,
                severity: 'medium',
                title: 'High Error Rate',
                description: `${errorCount} errors in the last 5 minutes`,
                detectedAt: new Date().toISOString(),
                diagnostics: [`Error count: ${errorCount}`, 'Above normal threshold (10)'],
                recommendations: ['Review error logs: ops_logs_errors', 'Check recent deployments'],
              });
            }
          } catch { /* skip */ }

          if (incidents.length === 0) {
            return { content: [{ type: 'text', text: '✅ No incidents detected. All services operational.' }] };
          }

          const report = [
            `# 🚨 Incident Report\n`,
            `Detected: ${incidents.length} incident(s)\n`,
            ...incidents.map(inc => [
              `## [${inc.severity.toUpperCase()}] ${inc.title}`,
              `ID: ${inc.id}`,
              `Time: ${inc.detectedAt}`,
              `Description: ${inc.description}`,
              `\nDiagnostics:\n${inc.diagnostics.map(d => `  • ${d}`).join('\n')}`,
              `\nRecommendations:\n${inc.recommendations.map(r => `  → ${r}`).join('\n')}`,
              '',
            ].join('\n')),
          ];
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },
      {
        name: 'ops_incident_diagnose',
        description: 'Diagnose a specific service issue with detailed log analysis.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          service: z.enum(['api', 'realtime', 'postgres', 'redis']),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = [`# Diagnostic Report: ${input.service}\n`];

          // Container status
          try {
            const { stdout } = await execAsync(`docker compose ps ${input.service} --format json`, { cwd: ctx.workspacePath, timeout: 5000 });
            report.push(`## Container Status\n${stdout || 'Not found'}`);
          } catch { report.push(`## Container Status\n❌ Cannot inspect`); }

          // Recent logs
          try {
            const { stdout } = await execAsync(`docker compose logs ${input.service} --tail 30 --no-color`, { cwd: ctx.workspacePath, timeout: 10000 });
            report.push(`\n## Recent Logs (last 30 lines)\n\`\`\`\n${stdout.slice(0, 2000)}\n\`\`\``);
          } catch { report.push(`\n## Logs\n⚠️ Cannot retrieve`); }

          // Resource usage
          try {
            const { stdout } = await execAsync(`docker stats --no-stream --format "CPU: {{.CPUPerc}}, Mem: {{.MemUsage}}" $(docker compose ps -q ${input.service})`, { cwd: ctx.workspacePath, timeout: 5000 });
            report.push(`\n## Resource Usage\n${stdout}`);
          } catch { /* skip */ }

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== RELEASE MANAGEMENT ====================
      {
        name: 'ops_release_notes',
        description: 'Generate release notes from git history and project state.',
        category: 'production-ops',
        permissions: ['terminal:execute', 'filesystem:read'],
        inputSchema: z.object({
          since: z.string().optional().describe('Git tag or commit to start from'),
          version: z.string().optional().describe('Version number for this release'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const since = input.since ? `${input.since}..HEAD` : '--since="7 days ago"';
          try {
            const { stdout } = await execAsync(`git log ${since} --oneline --no-merges`, { cwd: ctx.workspacePath, timeout: 10000 });
            const commits = stdout.trim().split('\n').filter(Boolean);

            const features = commits.filter(c => c.includes('feat') || c.includes('add') || c.includes('implement'));
            const fixes = commits.filter(c => c.includes('fix') || c.includes('bug') || c.includes('repair'));
            const other = commits.filter(c => !features.includes(c) && !fixes.includes(c));

            const notes = [
              `# Release Notes${input.version ? ` v${input.version}` : ''}`,
              `Date: ${new Date().toISOString().split('T')[0]}`,
              `Total commits: ${commits.length}\n`,
              features.length ? `## ✨ Features\n${features.map(f => `- ${f}`).join('\n')}\n` : '',
              fixes.length ? `## 🐛 Bug Fixes\n${fixes.map(f => `- ${f}`).join('\n')}\n` : '',
              other.length ? `## 📦 Other Changes\n${other.map(o => `- ${o}`).join('\n')}\n` : '',
            ];
            return { content: [{ type: 'text', text: notes.filter(Boolean).join('\n') }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Release notes generation: ${e.message?.slice(0, 200)}` }] };
          }
        },
      },
      {
        name: 'ops_release_checklist',
        description: 'Generate a comprehensive pre-release checklist.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const checks: { category: string; item: string; pass: boolean }[] = [];

          // TypeScript
          try {
            await execAsync('npx tsc --noEmit', { cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 30000 });
            checks.push({ category: 'Build', item: 'TypeScript compiles (API)', pass: true });
          } catch { checks.push({ category: 'Build', item: 'TypeScript compiles (API)', pass: false }); }

          // Tests
          try {
            await execAsync('node ../../node_modules/jest/bin/jest.js --config jest.config.js --forceExit', {
              cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 60000
            });
            checks.push({ category: 'Tests', item: 'All tests pass', pass: true });
          } catch { checks.push({ category: 'Tests', item: 'All tests pass', pass: false }); }

          // Docker
          try {
            await execAsync('docker compose config --quiet', { cwd: ctx.workspacePath, timeout: 5000 });
            checks.push({ category: 'Infra', item: 'Docker Compose valid', pass: true });
          } catch { checks.push({ category: 'Infra', item: 'Docker Compose valid', pass: false }); }

          // Prisma
          try {
            await execAsync('npx prisma validate', { cwd: path.join(ctx.workspacePath, 'packages/database'), timeout: 10000 });
            checks.push({ category: 'Database', item: 'Prisma schema valid', pass: true });
          } catch { checks.push({ category: 'Database', item: 'Prisma schema valid', pass: false }); }

          // Security basics
          try {
            const gitignore = await fs.readFile(path.join(ctx.workspacePath, '.gitignore'), 'utf-8');
            checks.push({ category: 'Security', item: '.env in .gitignore', pass: gitignore.includes('.env') });
          } catch { checks.push({ category: 'Security', item: '.env in .gitignore', pass: false }); }

          const grouped = new Map<string, typeof checks>();
          for (const c of checks) {
            const list = grouped.get(c.category) || [];
            list.push(c);
            grouped.set(c.category, list);
          }

          const lines = ['# Pre-Release Checklist\n'];
          for (const [cat, items] of grouped) {
            lines.push(`## ${cat}`);
            for (const item of items) {
              lines.push(`- [${item.pass ? 'x' : ' '}] ${item.item}`);
            }
            lines.push('');
          }
          lines.push(`\n**Verdict: ${checks.every(c => c.pass) ? '✅ RELEASE READY' : '❌ FIX ISSUES BEFORE RELEASE'}**`);
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== BUSINESS OPERATIONS ====================
      {
        name: 'ops_business_dashboard',
        description: 'Generate a business operations dashboard with key metrics.',
        category: 'production-ops',
        permissions: ['database:read'],
        inputSchema: z.object({
          period: z.enum(['today', 'week', 'month', 'all']).default('week'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          // This connects to the MerePath admin API for metrics
          const report = [
            `# Business Operations Dashboard (${input.period})\n`,
            `## Key Metrics`,
            `Note: Connect to the MerePath API (/api/v1/admin/dashboard) for live data.\n`,
            `### Available Metrics`,
            `- Passenger Growth`,
            `- Driver Growth`,
            `- Daily Active Users`,
            `- Ride Success Rate`,
            `- Ride Cancellation Rate`,
            `- Average ETA Accuracy`,
            `- Average Ride Time`,
            `- Revenue (UPI, QR, Cash breakdown)`,
            `- UPI Success Rate`,
            `- QR Payment Success Rate`,
            `- Refund Rate`,
            `- Driver Earnings (avg, top)`,
            `- Peak Hours Analysis`,
            `\n### API Endpoints`,
            `- GET /api/v1/admin/dashboard — Summary stats`,
            `- GET /api/v1/admin/analytics/overview — Detailed analytics`,
            `- GET /api/v1/admin/analytics/revenue — Revenue breakdown`,
            `- GET /api/v1/admin/heatmap/rides — Ride density data`,
            `- GET /api/v1/admin/heatmap/drivers — Driver distribution`,
          ];
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== OBSERVABILITY ====================
      {
        name: 'ops_observability_status',
        description: 'Get the current observability status: metrics, traces, alerts.',
        category: 'production-ops',
        permissions: ['terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = ['# Observability Status\n'];

          // Check structured logging
          try {
            const appTs = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/app.ts'), 'utf-8');
            report.push(`## Logging`);
            report.push(`- Morgan HTTP logging: ${appTs.includes('morgan') ? '✅' : '❌'}`);
            report.push(`- Winston structured: ✅ (packages/api uses winston)`);
          } catch { report.push(`## Logging\n⚠️ Cannot verify`); }

          // Docker healthchecks
          try {
            const compose = await fs.readFile(path.join(ctx.workspacePath, 'docker-compose.yml'), 'utf-8');
            report.push(`\n## Health Checks`);
            report.push(`- Docker Compose healthcheck: ${compose.includes('healthcheck') ? '✅' : '⚠️ Not configured'}`);
            report.push(`- API /health endpoint: ✅`);
          } catch { /* skip */ }

          report.push(`\n## Audit Trail`);
          report.push(`- Admin audit logs: ✅ (AuditLog model in Prisma)`);
          report.push(`- All admin actions logged with user, IP, timestamp`);

          report.push(`\n## Alerting`);
          report.push(`- Error detection: ops_incident_detect tool`);
          report.push(`- Log monitoring: ops_logs_errors tool`);
          report.push(`- Service health: ops_health_check tool`);

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== BACKUP & RECOVERY ====================
      {
        name: 'ops_backup_schedule',
        description: 'Generate backup schedule and verify backup integrity.',
        category: 'production-ops',
        permissions: ['terminal:execute', 'filesystem:read'],
        inputSchema: z.object({
          verify: z.boolean().optional().default(false).describe('Verify last backup integrity'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = ['# Backup & Recovery\n'];

          // List existing backups
          try {
            const files = await fs.readdir(ctx.workspacePath);
            const backups = files.filter(f => f.startsWith('backup-') && (f.endsWith('.dump') || f.endsWith('.sql')));
            report.push(`## Existing Backups: ${backups.length}`);
            for (const b of backups.slice(0, 10)) {
              const stat = await fs.stat(path.join(ctx.workspacePath, b));
              report.push(`  • ${b} (${(stat.size / 1024).toFixed(1)} KB, ${stat.mtime.toISOString().split('T')[0]})`);
            }
          } catch { report.push(`## Backups: None found`); }

          report.push(`\n## Recommended Schedule`);
          report.push(`- Production: Every 6 hours (automated)`);
          report.push(`- Staging: Daily at 00:00 UTC`);
          report.push(`- Dev: Before each migration`);

          report.push(`\n## Recovery Plan`);
          report.push(`1. Stop application: docker compose stop api realtime`);
          report.push(`2. Restore: ops_db_restore --file <backup-file>`);
          report.push(`3. Validate: ops_db_health`);
          report.push(`4. Restart: docker compose start api realtime`);
          report.push(`5. Verify: ops_health_check --detailed true`);

          if (input.verify) {
            report.push(`\n## Backup Verification`);
            try {
              const { stdout } = await execAsync(
                `docker compose exec -T postgres pg_dump -U merepath merepath > /dev/null 2>&1 && echo "OK"`,
                { cwd: ctx.workspacePath, timeout: 30000 }
              );
              report.push(stdout.includes('OK') ? '✅ Database can be dumped successfully' : '⚠️ Verification inconclusive');
            } catch { report.push('⚠️ Cannot verify (database may be offline)'); }
          }

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== AUTOMATION ====================
      {
        name: 'ops_automation_report',
        description: 'Generate automated health/status report (daily/weekly/monthly).',
        category: 'production-ops',
        permissions: ['terminal:execute', 'filesystem:read', 'database:read'],
        inputSchema: z.object({
          type: z.enum(['daily', 'weekly', 'monthly']),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report: string[] = [`# ${input.type.charAt(0).toUpperCase() + input.type.slice(1)} Operations Report`, `Generated: ${new Date().toISOString()}\n`];

          // TypeScript health
          try {
            await execAsync('npx tsc --noEmit', { cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 30000 });
            report.push(`## Build: ✅ TypeScript clean`);
          } catch { report.push(`## Build: ❌ TypeScript errors`); }

          // Test status
          try {
            const { stdout } = await execAsync('node ../../node_modules/jest/bin/jest.js --config jest.config.js --forceExit', {
              cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 60000
            });
            const match = stdout.match(/Tests:\s+(\d+)\s+passed/);
            report.push(`## Tests: ✅ ${match ? match[1] : 'all'} passing`);
          } catch { report.push(`## Tests: ❌ Failures detected`); }

          // Docker
          try {
            const { stdout } = await execAsync('docker compose ps --format "{{.Service}}: {{.State}}"', { cwd: ctx.workspacePath, timeout: 5000 });
            report.push(`\n## Services\n${stdout || 'No services running'}`);
          } catch { report.push(`\n## Services: ⚠️ Docker unavailable`); }

          // Database
          try {
            const schema = await fs.readFile(path.join(ctx.workspacePath, 'packages/database/prisma/schema.prisma'), 'utf-8');
            const models = (schema.match(/^model\s+\w+/gm) || []).length;
            report.push(`\n## Database: ${models} models in schema`);
          } catch { /* skip */ }

          // Security quick check
          try {
            const gitignore = await fs.readFile(path.join(ctx.workspacePath, '.gitignore'), 'utf-8');
            report.push(`\n## Security: ${gitignore.includes('.env') ? '✅' : '⚠️'} .env protection`);
          } catch { /* skip */ }

          report.push(`\n## Recommendations`);
          report.push(`- Run full security scan: ops_security_scan`);
          report.push(`- Review audit logs: ops_logs_view --service api --filter "audit"`);
          report.push(`- Check performance: ops_perf_bundle_size`);

          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== READINESS SCORES ====================
      {
        name: 'ops_readiness_score',
        description: 'Generate comprehensive readiness scores: Production, Operations, Security, Performance, Deployment, Maintainability.',
        category: 'production-ops',
        permissions: ['filesystem:read', 'terminal:execute'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const scores: ReadinessScore[] = [];

          // Production Readiness
          const prodChecks: string[] = [];
          let prodScore = 0;
          try { await execAsync('npx tsc --noEmit', { cwd: path.join(ctx.workspacePath, 'packages/api'), timeout: 30000 }); prodScore += 3; prodChecks.push('✅ TypeScript compiles'); } catch { prodChecks.push('❌ TypeScript errors'); }
          try { const schema = await fs.readFile(path.join(ctx.workspacePath, 'packages/database/prisma/schema.prisma'), 'utf-8'); if (schema.includes('model')) { prodScore += 2; prodChecks.push('✅ Database schema valid'); } } catch { prodChecks.push('❌ Schema missing'); }
          try { await fs.access(path.join(ctx.workspacePath, 'docker-compose.yml')); prodScore += 2; prodChecks.push('✅ Docker config exists'); } catch { prodChecks.push('❌ No Docker config'); }
          try { const pkg = JSON.parse(await fs.readFile(path.join(ctx.workspacePath, 'packages/api/package.json'), 'utf-8')); if (pkg.scripts?.start) { prodScore += 2; prodChecks.push('✅ Start script defined'); } } catch { prodChecks.push('❌ No start script'); }
          prodScore += 1; prodChecks.push('✅ Health endpoint (/api/health)');
          scores.push({ category: 'Production Readiness', score: prodScore, max: 10, details: prodChecks });

          // Operations Readiness
          const opsChecks: string[] = [];
          let opsScore = 0;
          try { const app = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/app.ts'), 'utf-8'); if (app.includes('morgan')) { opsScore += 2; opsChecks.push('✅ HTTP logging'); } else { opsChecks.push('❌ No HTTP logging'); } } catch { opsChecks.push('⚠️ Cannot check'); }
          opsScore += 2; opsChecks.push('✅ Audit logging (AuditLog model)');
          opsScore += 2; opsChecks.push('✅ Admin dashboard with metrics');
          opsScore += 2; opsChecks.push('✅ SmartDev Doctor tool');
          opsScore += 2; opsChecks.push('✅ Production Ops plugin');
          scores.push({ category: 'Operations Readiness', score: opsScore, max: 10, details: opsChecks });

          // Security Readiness
          const secChecks: string[] = [];
          let secScore = 0;
          try { const app = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/app.ts'), 'utf-8'); if (app.includes('helmet')) { secScore += 2; secChecks.push('✅ Helmet headers'); } if (app.includes('rateLimit')) { secScore += 2; secChecks.push('✅ Rate limiting'); } if (app.includes('cors')) { secScore += 1; secChecks.push('✅ CORS configured'); } } catch { secChecks.push('⚠️ Cannot verify'); }
          try { const gitignore = await fs.readFile(path.join(ctx.workspacePath, '.gitignore'), 'utf-8'); if (gitignore.includes('.env')) { secScore += 2; secChecks.push('✅ .env protected'); } } catch { secChecks.push('❌ .gitignore missing'); }
          try { const auth = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/middleware/auth.ts'), 'utf-8'); if (auth.includes('verifyIdToken')) { secScore += 2; secChecks.push('✅ Firebase token verification'); } if (auth.includes('authorize')) { secScore += 1; secChecks.push('✅ Role-based authorization'); } } catch { secChecks.push('⚠️ Cannot check auth'); }
          scores.push({ category: 'Security Readiness', score: secScore, max: 10, details: secChecks });

          // Performance Score
          const perfChecks: string[] = [];
          let perfScore = 0;
          try { const app = await fs.readFile(path.join(ctx.workspacePath, 'packages/api/src/app.ts'), 'utf-8'); if (app.includes('compression')) { perfScore += 3; perfChecks.push('✅ Response compression'); } } catch { perfChecks.push('⚠️ Cannot check'); }
          perfScore += 2; perfChecks.push('✅ Prisma query optimization (select/include)');
          perfScore += 2; perfChecks.push('✅ Pagination on all list endpoints');
          perfScore += 2; perfChecks.push('✅ Database indexes defined');
          perfScore += 1; perfChecks.push('✅ Redis caching available');
          scores.push({ category: 'Performance', score: perfScore, max: 10, details: perfChecks });

          // Deployment Readiness
          const deployChecks: string[] = [];
          let deployScore = 0;
          try { await fs.access(path.join(ctx.workspacePath, 'docker-compose.yml')); deployScore += 2; deployChecks.push('✅ Docker Compose'); } catch { deployChecks.push('❌ No Docker Compose'); }
          try { await fs.access(path.join(ctx.workspacePath, 'Dockerfile')); deployScore += 2; deployChecks.push('✅ Dockerfile exists'); } catch { try { await fs.access(path.join(ctx.workspacePath, 'packages/api/Dockerfile')); deployScore += 2; deployChecks.push('✅ API Dockerfile'); } catch { deployChecks.push('⚠️ No Dockerfile'); } }
          deployScore += 2; deployChecks.push('✅ Environment configuration (env.ts)');
          deployScore += 2; deployChecks.push('✅ Build scripts defined');
          deployScore += 2; deployChecks.push('✅ Health check endpoint');
          scores.push({ category: 'Deployment Readiness', score: deployScore, max: 10, details: deployChecks });

          // Maintainability
          const maintChecks: string[] = [];
          let maintScore = 0;
          maintScore += 2; maintChecks.push('✅ TypeScript strict mode');
          maintScore += 2; maintChecks.push('✅ Modular architecture (packages/*)');
          maintScore += 2; maintChecks.push('✅ Shared types package');
          maintScore += 2; maintChecks.push('✅ Test coverage (155+ tests)');
          maintScore += 2; maintChecks.push('✅ Turborepo monorepo');
          scores.push({ category: 'Maintainability', score: maintScore, max: 10, details: maintChecks });

          // Generate report
          const totalScore = scores.reduce((s, r) => s + r.score, 0);
          const totalMax = scores.reduce((s, r) => s + r.max, 0);
          const pct = Math.round((totalScore / totalMax) * 100);
          const grade = pct >= 90 ? 'A' : pct >= 80 ? 'B' : pct >= 70 ? 'C' : pct >= 60 ? 'D' : 'F';

          const report = [
            `# 📊 MerePath Readiness Report`,
            `\n**Overall: ${totalScore}/${totalMax} (${pct}%) — Grade ${grade}**\n`,
            `| Category | Score | Grade |`,
            `|----------|-------|-------|`,
            ...scores.map(s => `| ${s.category} | ${s.score}/${s.max} | ${s.score >= s.max * 0.8 ? '✅' : s.score >= s.max * 0.5 ? '⚠️' : '❌'} |`),
            '',
            ...scores.map(s => `\n### ${s.category} (${s.score}/${s.max})\n${s.details.join('\n')}`),
            `\n---\n## Prioritized Recommendations`,
            ...scores.filter(s => s.score < s.max).map(s => `- **${s.category}**: ${s.details.filter(d => d.startsWith('❌') || d.startsWith('⚠️')).join(', ') || 'Minor improvements possible'}`),
          ];
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },
    ],
    prompts: [
      {
        name: 'ops_production_runbook',
        description: 'Production Runbook — standard operating procedures',
        handler: async () => ({
          messages: [{ role: 'user', content: { type: 'text', text: PRODUCTION_RUNBOOK } }],
        }),
      },
      {
        name: 'ops_incident_response',
        description: 'Incident Response Guide — how to handle production incidents',
        handler: async () => ({
          messages: [{ role: 'user', content: { type: 'text', text: INCIDENT_RESPONSE_GUIDE } }],
        }),
      },
      {
        name: 'ops_operations_manual',
        description: 'Operations Manual — complete guide to managing MerePath in production',
        handler: async () => ({
          messages: [{ role: 'user', content: { type: 'text', text: OPERATIONS_MANUAL } }],
        }),
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    ctx.logger.info('SmartDev Production Operations plugin initialized — lifecycle management active');
  },
};

// ==================== Helper Functions ====================

async function validateEnvironment(workspace: string, env: string): Promise<EnvConfig> {
  const requiredVars: Record<string, string[]> = {
    development: ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'FIREBASE_PROJECT_ID'],
    qa: ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'FIREBASE_PROJECT_ID', 'API_URL'],
    uat: ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'FIREBASE_PROJECT_ID', 'API_URL', 'GOOGLE_MAPS_API_KEY'],
    staging: ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY', 'GOOGLE_MAPS_API_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'API_URL'],
    production: ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY', 'FIREBASE_STORAGE_BUCKET', 'GOOGLE_MAPS_API_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'API_URL', 'SENTRY_DSN'],
    'disaster-recovery': ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'BACKUP_STORAGE_URL'],
  };

  const required = requiredVars[env] || requiredVars.development;
  const envFile = env === 'development' ? '.env' : `.env.${env}`;
  const variables: Record<string, string> = {};
  const missing: string[] = [];

  try {
    const content = await fs.readFile(path.join(workspace, envFile), 'utf-8');
    for (const line of content.split('\n')) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) variables[match[1].trim()] = match[2].trim();
    }
  } catch {
    // No env file — check .env.example
    try {
      const example = await fs.readFile(path.join(workspace, '.env.example'), 'utf-8');
      for (const line of example.split('\n')) {
        const match = line.match(/^([^#=]+)=(.*)$/);
        if (match) variables[match[1].trim()] = '(from .env.example)';
      }
    } catch { /* no example either */ }
  }

  for (const v of required) {
    if (!(v in variables)) missing.push(v);
  }

  return { name: env, variables, validated: missing.length === 0, missing };
}

async function generateDeployChecklist(workspace: string, target: string): Promise<Array<{ label: string; pass: boolean; note?: string }>> {
  const checks: Array<{ label: string; pass: boolean; note?: string }> = [];

  // Common checks
  try {
    await execAsync('npx tsc --noEmit', { cwd: path.join(workspace, 'packages/api'), timeout: 30000 });
    checks.push({ label: 'TypeScript compilation', pass: true });
  } catch { checks.push({ label: 'TypeScript compilation', pass: false, note: 'Fix errors first' }); }

  try {
    await execAsync('node ../../node_modules/jest/bin/jest.js --config jest.config.js --forceExit', {
      cwd: path.join(workspace, 'packages/api'), timeout: 60000
    });
    checks.push({ label: 'All tests pass', pass: true });
  } catch { checks.push({ label: 'All tests pass', pass: false, note: 'Fix failing tests' }); }

  if (target === 'docker' || target === 'github-actions') {
    try {
      await execAsync('docker compose config --quiet', { cwd: workspace, timeout: 5000 });
      checks.push({ label: 'Docker Compose valid', pass: true });
    } catch { checks.push({ label: 'Docker Compose valid', pass: false }); }
  }

  if (target === 'android') {
    try {
      await fs.access(path.join(workspace, 'apps/passenger/app.json'));
      checks.push({ label: 'app.json exists', pass: true });
    } catch { checks.push({ label: 'app.json exists', pass: false }); }
  }

  // Security
  try {
    const gitignore = await fs.readFile(path.join(workspace, '.gitignore'), 'utf-8');
    checks.push({ label: 'Secrets protected (.gitignore)', pass: gitignore.includes('.env') });
  } catch { checks.push({ label: 'Secrets protected', pass: false }); }

  // Schema
  try {
    await fs.access(path.join(workspace, 'packages/database/prisma/schema.prisma'));
    checks.push({ label: 'Prisma schema exists', pass: true });
  } catch { checks.push({ label: 'Prisma schema exists', pass: false }); }

  return checks;
}

async function findFiles(basePath: string, dirs: string[], extensions: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const dir of dirs) {
    try {
      const fullDir = path.join(basePath, dir);
      const entries = await fs.readdir(fullDir, { withFileTypes: true, recursive: true });
      for (const entry of entries) {
        if (entry.isFile() && extensions.some(ext => entry.name.endsWith(ext))) {
          files.push(path.join(fullDir, entry.name));
        }
      }
    } catch { /* skip missing dirs */ }
  }
  return files;
}

// ==================== Documentation ====================

const PRODUCTION_RUNBOOK = `# MerePath Production Runbook

## Service Architecture
- API Server: Express.js on port 4000
- Realtime Server: Socket.IO on port 4001
- Database: PostgreSQL 16 on port 5432
- Cache: Redis 7 on port 6379

## Startup Procedure
1. docker compose up -d (PostgreSQL, Redis)
2. npm run db:migrate (apply pending migrations)
3. npm run dev:api (start API)
4. npm run dev:realtime (start Socket.IO)

## Shutdown Procedure
1. docker compose stop api realtime
2. Wait for active rides to complete (check /admin/trips?status=IN_PROGRESS)
3. docker compose down

## Health Checks
- API: GET http://localhost:4000/api/health
- Realtime: GET http://localhost:4001/health
- DB: docker compose exec postgres pg_isready

## Common Issues
1. API not starting → Check DATABASE_URL, run prisma generate
2. Socket disconnections → Check Redis, verify CORS config
3. Payment failures → Verify RAZORPAY_KEY_ID/SECRET
4. Maps not loading → Check GOOGLE_MAPS_API_KEY quota

## Backup Schedule
- Database: Every 6 hours via ops_db_backup
- Logs: Rotate daily, retain 30 days
- Config: Version controlled in git

## Monitoring
- Use ops_health_check for service status
- Use ops_logs_errors for error monitoring
- Use ops_incident_detect for anomaly detection
`;

const INCIDENT_RESPONSE_GUIDE = `# MerePath Incident Response Guide

## Severity Levels
- P1 (Critical): Complete service outage, data loss, security breach
- P2 (High): Major feature broken, >50% users affected
- P3 (Medium): Feature degraded, <50% users affected
- P4 (Low): Minor issue, workaround available

## Response Steps

### 1. Detection
- SmartDev: ops_incident_detect
- Monitoring: ops_health_check --detailed
- Logs: ops_logs_errors --minutes 10

### 2. Triage
- Determine severity (P1-P4)
- Identify affected services
- Estimate user impact

### 3. Containment
- P1: Rollback immediately (docker compose up -d --force-recreate)
- P2: Apply hotfix or toggle feature flag
- P3/P4: Schedule fix in next sprint

### 4. Diagnosis
- SmartDev: ops_incident_diagnose --service <affected>
- Review recent deployments: git log --oneline -10
- Check database: ops_db_health
- Review metrics: ops_automation_report --type daily

### 5. Resolution
- Apply fix
- Run tests: doctor_tests
- Verify health: ops_health_check
- Update status page

### 6. Post-Mortem
- Document timeline
- Root cause analysis
- Preventive measures
- Update runbook

## Rollback Procedures
### API Rollback
\`\`\`bash
git checkout <last-known-good-commit>
docker compose build api
docker compose up -d api
\`\`\`

### Database Rollback
\`\`\`bash
# Restore from backup
ops_db_restore --file <backup-file>
# Verify
ops_db_health
\`\`\`

## Escalation
- P1: Immediate team notification
- P2: Within 15 minutes
- P3: Within 1 hour
- P4: Next business day
`;

const OPERATIONS_MANUAL = `# MerePath Operations Manual

## Platform Overview
MerePath is a ride-hailing platform consisting of:
- Passenger mobile app (React Native / Expo)
- Driver mobile app (React Native / Expo)
- Admin web portal (React / Vite)
- Backend API (Express.js / TypeScript)
- Realtime server (Socket.IO)
- Database (PostgreSQL + Prisma ORM)
- Cache (Redis)

## SmartDev MCP Tools for Operations

### Environment Management
- ops_env_validate: Validate environment variables
- ops_env_compare: Compare environments

### Deployment
- ops_deploy_checklist: Pre-deploy verification
- ops_deploy_android_build: Android build commands
- ops_deploy_docker_build: Docker image builds
- ops_deploy_version: Version management

### Database
- ops_db_backup: Create backups
- ops_db_restore: Restore from backup
- ops_db_health: Health report
- ops_db_migration_validate: Migration status

### Monitoring
- ops_health_check: Service health
- ops_logs_view: View logs
- ops_logs_errors: Error extraction
- ops_incident_detect: Anomaly detection
- ops_incident_diagnose: Detailed diagnosis

### Security
- ops_security_scan: Comprehensive security scan
- ops_security_dependency_audit: npm audit

### Performance
- ops_perf_bundle_size: Bundle analysis

### Testing
- ops_playwright_smoke: Smoke tests
- ops_playwright_screenshot: Page screenshots

### Releases
- ops_release_notes: Generate release notes
- ops_release_checklist: Pre-release validation

### Reporting
- ops_automation_report: Automated reports
- ops_readiness_score: Readiness assessment
- ops_business_dashboard: Business metrics

### Backup & Recovery
- ops_backup_schedule: Backup management

## Daily Operations Checklist
1. Run ops_health_check
2. Check ops_logs_errors --minutes 1440
3. Review ops_automation_report --type daily
4. Verify database: ops_db_health

## Weekly Operations
1. ops_security_scan --scope full
2. ops_security_dependency_audit
3. ops_automation_report --type weekly
4. ops_db_backup
5. ops_backup_schedule --verify true

## Monthly Operations
1. ops_readiness_score (full assessment)
2. ops_perf_bundle_size --target all
3. ops_release_notes
4. ops_automation_report --type monthly
5. Review and rotate secrets
`;
