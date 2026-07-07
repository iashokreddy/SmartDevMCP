#!/usr/bin/env node

/**
 * SmartDev CLI v5.0
 * Enterprise AI Software Engineering Platform CLI
 * Usage: smartdev <command> [options]
 */

import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as readline from 'readline';

const execFileAsync = promisify(execFile);
const VERSION = '5.0.0';
const WORKSPACE_DIR = process.cwd();

// ==================== ANSI Colors ====================
const c = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
  blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m', white: '\x1b[37m',
};

function info(msg: string) { console.log(`${c.cyan}ℹ${c.reset}  ${msg}`); }
function success(msg: string) { console.log(`${c.green}✅${c.reset} ${msg}`); }
function warn(msg: string) { console.log(`${c.yellow}⚠️${c.reset}  ${msg}`); }
function error(msg: string) { console.log(`${c.red}❌${c.reset} ${msg}`); }
function header(msg: string) { console.log(`\n${c.bold}${c.blue}${msg}${c.reset}\n`); }
function divider() { console.log(`${c.dim}${'─'.repeat(60)}${c.reset}`); }

// ==================== CLI Commands ====================

async function cmdInit(args: string[]) {
  header('SmartDev MCP — Project Initialization');
  const name = args[0] || path.basename(WORKSPACE_DIR);
  info(`Initializing project: ${name}`);
  info(`Path: ${WORKSPACE_DIR}`);

  // Check if smartdev directory exists
  const smartdevDir = path.join(WORKSPACE_DIR, '.smartdev');
  try {
    await fs.mkdir(smartdevDir, { recursive: true });
    success('Created .smartdev directory');
  } catch {
    warn('.smartdev already exists');
  }

  // Create project config
  const config = {
    id: name.toLowerCase().replace(/\s+/g, '-'),
    name,
    path: WORKSPACE_DIR,
    createdAt: new Date().toISOString(),
    version: VERSION,
    mcpEndpoint: 'http://localhost:3100',
  };

  await fs.writeFile(
    path.join(smartdevDir, 'project.json'),
    JSON.stringify(config, null, 2)
  );
  success('Project configuration created');

  // Auto-register with MCP server if available
  try {
    const response = await fetch(`${config.mcpEndpoint}/tools/workspace_register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: WORKSPACE_DIR, name }),
    });
    if (response.ok) success('Project registered with SmartDev MCP server');
  } catch {
    warn('MCP server not running. Start with: npm run dev (in merepath-dev-mcp)');
  }

  console.log();
  success(`Project "${name}" initialized`);
  info('Next steps:');
  info('  smartdev doctor    — Run health check');
  info('  smartdev analyze   — Analyze codebase');
  info('  smartdev generate  — Generate code');
}

async function cmdDoctor(args: string[]) {
  header('SmartDev Doctor — Health Check');
  const checks: { name: string; fn: () => Promise<boolean> }[] = [
    {
      name: 'Node.js version',
      fn: async () => {
        const { stdout } = await execFileAsync('node', ['--version']);
        const version = parseInt(stdout.replace('v', '').split('.')[0]);
        if (version >= 20) { success(`Node.js ${stdout.trim()} (required: 20+)`); return true; }
        else { error(`Node.js ${stdout.trim()} — upgrade to v20+`); return false; }
      },
    },
    {
      name: 'npm version',
      fn: async () => {
        const { stdout } = await execFileAsync('npm', ['--version']);
        success(`npm ${stdout.trim()}`); return true;
      },
    },
    {
      name: 'TypeScript (API)',
      fn: async () => {
        try {
          await execFileAsync('npx', ['tsc', '--noEmit', '-p', 'packages/api/tsconfig.json'], { cwd: WORKSPACE_DIR });
          success('TypeScript API: clean'); return true;
        } catch (e: any) {
          error(`TypeScript API: ${(e.stderr || e.stdout || '').slice(0, 200)}`); return false;
        }
      },
    },
    {
      name: 'Docker',
      fn: async () => {
        try {
          await execFileAsync('docker', ['--version']);
          success('Docker: available'); return true;
        } catch { warn('Docker: not found'); return true; }
      },
    },
    {
      name: 'Git repository',
      fn: async () => {
        try {
          const { stdout } = await execFileAsync('git', ['status', '--short'], { cwd: WORKSPACE_DIR });
          const modified = stdout.split('\n').filter(Boolean).length;
          success(`Git: ${modified} uncommitted changes`); return true;
        } catch { error('Git: not a git repository'); return false; }
      },
    },
    {
      name: 'package.json',
      fn: async () => {
        try {
          const data = await fs.readFile(path.join(WORKSPACE_DIR, 'package.json'), 'utf-8');
          JSON.parse(data);
          success('package.json: valid'); return true;
        } catch { error('package.json: missing or invalid'); return false; }
      },
    },
    {
      name: 'Prisma schema',
      fn: async () => {
        try {
          await fs.access(path.join(WORKSPACE_DIR, 'packages/database/prisma/schema.prisma'));
          success('Prisma schema: found'); return true;
        } catch { warn('Prisma schema: not found'); return false; }
      },
    },
    {
      name: '.env configuration',
      fn: async () => {
        try {
          await fs.access(path.join(WORKSPACE_DIR, '.env'));
          success('.env: found'); return true;
        } catch { warn('.env: not found — copy .env.production.example and configure'); return false; }
      },
    },
  ];

  let passed = 0;
  let failed = 0;

  for (const check of checks) {
    try {
      const result = await check.fn();
      if (result) passed++; else failed++;
    } catch {
      error(`${check.name}: unexpected error`);
      failed++;
    }
  }

  divider();
  console.log(`\n${c.bold}Doctor Summary: ${passed} passed, ${failed} issues${c.reset}`);
  if (failed === 0) success('All checks passed — project is healthy!');
  else warn(`${failed} issue(s) found. Review above for remediation.`);
}

async function cmdAnalyze(args: string[]) {
  header('SmartDev Analyze — Codebase Analysis');
  info('Analyzing project structure...');

  const stats = {
    files: 0, lines: 0, tsFiles: 0, testFiles: 0, size: 0,
  };

  async function walk(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      if (['node_modules', '.git', 'dist', 'dist-test', '.expo', '.smartdev'].includes(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(fullPath); continue; }
      stats.files++;
      if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        stats.tsFiles++;
        if (entry.name.includes('.test.') || entry.name.includes('.spec.')) stats.testFiles++;
        try {
          const content = await fs.readFile(fullPath, 'utf-8');
          stats.lines += content.split('\n').length;
          stats.size += content.length;
        } catch { /* skip */ }
      }
    }
  }

  await walk(WORKSPACE_DIR);

  console.log();
  info(`Total files: ${stats.files}`);
  info(`TypeScript files: ${stats.tsFiles}`);
  info(`Test files: ${stats.testFiles}`);
  info(`Lines of code: ${stats.lines.toLocaleString()}`);
  info(`Code size: ${(stats.size / 1024).toFixed(0)} KB`);
  console.log();

  const testRatio = stats.tsFiles > 0 ? ((stats.testFiles / stats.tsFiles) * 100).toFixed(0) : '0';
  info(`Test coverage ratio: ${testRatio}% of TypeScript files are tests`);

  divider();
  success('Analysis complete');
  info('Use `smartdev doctor` to validate project health');
  info('Use MCP tools for deeper code analysis: agent_analyze_code');
}

async function cmdGenerate(args: string[]) {
  header('SmartDev Generate — Code Generation');
  const type = args[0];
  const name = args[1];

  if (!type || !name) {
    console.log(`Usage: smartdev generate <type> <name>`);
    console.log('Types:');
    info('  component <Name>     — React Native component');
    info('  screen <Name>        — Expo screen with navigation');
    info('  hook <name>          — Custom React hook');
    info('  slice <name>         — Redux Toolkit slice');
    info('  api-module <name>    — Express API module');
    info('  prisma-model <Name>  — Prisma model');
    info('  test <name>          — Test suite');
    return;
  }

  const generators: Record<string, () => string> = {
    component: () => `import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';

interface ${name}Props {
  // Add props here
}

export const ${name}: React.FC<${name}Props> = (props) => {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.text, { color: colors.text }]}>${name}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  text: { fontSize: 16, fontWeight: '600' },
});`,
    screen: () => `import React from 'react';
import { View, StyleSheet, SafeAreaView } from 'react-native';
import { useTheme } from '../../theme';
import { Text } from '../../components/ui/Text';

export default function ${name}Screen() {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <Text variant="h1">${name}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: 16 },
});`,
    hook: () => `import { useState, useEffect, useCallback } from 'react';

interface Use${name.charAt(0).toUpperCase() + name.slice(1)}Result {
  data: any | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function use${name.charAt(0).toUpperCase() + name.slice(1)}(): Use${name.charAt(0).toUpperCase() + name.slice(1)}Result {
  const [data, setData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetch = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // TODO: implement
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  return { data, isLoading, error, refresh: fetch };
}`,
  };

  const generator = generators[type];
  if (!generator) {
    error(`Unknown type: ${type}. Use: component, screen, hook, slice, api-module, prisma-model, test`);
    return;
  }

  const code = generator();
  const ext = type === 'screen' || type === 'component' ? '.tsx' : '.ts';
  const fileName = `${name}${ext}`;

  console.log(`\n${c.dim}// Generated: ${fileName}${c.reset}`);
  console.log(code);
  console.log();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(`Save to ${fileName}? (y/N) `, async (answer) => {
    rl.close();
    if (answer.toLowerCase() === 'y') {
      await fs.writeFile(path.join(WORKSPACE_DIR, fileName), code);
      success(`Saved: ${fileName}`);
    } else {
      info('Not saved');
    }
  });
}

async function cmdDeploy(args: string[]) {
  header('SmartDev Deploy — Deployment Assistant');
  const target = args[0] || 'help';

  if (target === 'help' || !target) {
    console.log('Usage: smartdev deploy <target>');
    info('  android    — Build Android release AAB');
    info('  docker     — Build and push Docker images');
    info('  production — Full production deployment checklist');
    return;
  }

  if (target === 'android') {
    header('Android Release Build');
    info('Prerequisites:');
    info('  1. keystore.jks in apps/passenger/');
    info('  2. EXPO_PUBLIC_* env vars set for production');
    info('  3. eas.json configured with production profile');
    console.log();
    info('Build commands:');
    console.log(`  cd apps/passenger`);
    console.log(`  npx eas build --platform android --profile production`);
    console.log();
    info('Or for local build:');
    console.log(`  npx eas build --platform android --profile production --local`);
    return;
  }

  if (target === 'docker') {
    info('Building Docker images...');
    const apiResult = await safeRun('docker', ['build', '-t', 'merepath/api:latest', '-f', 'packages/api/Dockerfile', '.'], WORKSPACE_DIR);
    if (apiResult) success('API image built'); else error('API image build failed');
    return;
  }

  if (target === 'production') {
    info('Production Deployment Checklist:');
    const items = [
      '[ ] All tests passing (npm test)',
      '[ ] TypeScript compiles clean',
      '[ ] Security scan passed (smartdev security)',
      '[ ] Database migrations applied',
      '[ ] Environment variables configured',
      '[ ] Docker images built and pushed',
      '[ ] Nginx configured',
      '[ ] SSL certificates valid',
      '[ ] Health check endpoint responding',
      '[ ] Smoke tests passing',
    ];
    items.forEach(item => console.log(`  ${item}`));
  }
}

async function cmdTest(args: string[]) {
  header('SmartDev Test — Test Runner');
  const suite = args[0] || 'all';
  info(`Running tests: ${suite}`);

  const proc = spawn('npm', ['test'], {
    cwd: suite === 'api' ? path.join(WORKSPACE_DIR, 'packages/api') : WORKSPACE_DIR,
    stdio: 'inherit',
    shell: true,
  });

  proc.on('close', (code) => {
    if (code === 0) success('All tests passed!');
    else error(`Tests failed with exit code ${code}`);
  });
}

async function cmdMonitor(args: string[]) {
  header('SmartDev Monitor — System Health');
  info('Checking system health...\n');

  // Check Docker containers
  try {
    const { stdout } = await execFileAsync('docker', ['ps', '--format', 'table {{.Names}}\t{{.Status}}\t{{.Ports}}']);
    console.log('Docker Containers:');
    console.log(stdout || '  No running containers');
  } catch {
    warn('Docker not available');
  }

  // Check API health
  try {
    const response = await fetch('http://localhost:4000/health');
    if (response.ok) {
      const data = await response.json() as any;
      success(`API Server: ${data.status || 'OK'} (${data.uptime || 'N/A'})`);
    }
  } catch {
    warn('API Server: not reachable (start with npm run dev:api)');
  }

  // Check MCP server
  try {
    const response = await fetch('http://localhost:3100/health');
    if (response.ok) success('SmartDev MCP: running');
  } catch {
    warn('SmartDev MCP: not reachable');
  }
}

async function cmdBackup(args: string[]) {
  header('SmartDev Backup — Database Backup');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupFile = `merepath-backup-${timestamp}.sql`;

  info(`Creating backup: ${backupFile}`);
  info('Command to run:');
  console.log(`  docker exec merepath_postgres pg_dump -U merepath_user merepath_dev > ${backupFile}`);
  console.log();
  info('For production:');
  console.log(`  pg_dump $DATABASE_URL > ${backupFile}`);
  console.log(`  gzip ${backupFile}`);
  success('Backup script ready. Review commands above and run manually for safety.');
}

async function cmdRestore(args: string[]) {
  header('SmartDev Restore — Database Restore');
  const backupFile = args[0];

  if (!backupFile) {
    error('Usage: smartdev restore <backup-file.sql>');
    return;
  }

  warn('Database restore is a destructive operation. Manual review required.');
  info('Command to run:');
  console.log(`  docker exec -i merepath_postgres psql -U merepath_user merepath_dev < ${backupFile}`);
  console.log();
  info('For production:');
  console.log(`  psql $DATABASE_URL < ${backupFile}`);
}

async function cmdRelease(args: string[]) {
  header('SmartDev Release — Release Management');
  const version = args[0];

  if (!version) {
    error('Usage: smartdev release <version>');
    info('Example: smartdev release 1.2.0');
    return;
  }

  info(`Preparing release: v${version}`);

  const checklist = [
    `1. Update version: apps/passenger/app.json → version: "${version}"`,
    `2. Update package.json versions across monorepo`,
    `3. Run all tests: npm test`,
    `4. Build Docker images: smartdev deploy docker`,
    `5. Create git tag: git tag -a v${version} -m "Release v${version}"`,
    `6. Push tag: git push origin v${version}`,
    `7. Build Android AAB: smartdev deploy android`,
    `8. Create GitHub Release with changelog`,
    `9. Deploy to production: smartdev deploy production`,
    `10. Monitor: smartdev monitor`,
  ];

  console.log('\nRelease Checklist:');
  checklist.forEach(item => console.log(`  [ ] ${item}`));
  console.log();

  success(`Release v${version} checklist generated`);
  info('Follow steps above in order. Use enterprise_approval_create for deployment approval.');
}

async function cmdVersion() {
  console.log(`SmartDev CLI v${VERSION}`);
  console.log('SmartDev MCP Enterprise Platform');
}

async function cmdHelp() {
  header(`SmartDev CLI v${VERSION} — Enterprise AI Engineering Platform`);
  console.log('Usage: smartdev <command> [options]\n');
  const commands = [
    ['init [name]', 'Initialize SmartDev in current project'],
    ['analyze', 'Analyze codebase (files, LOC, tests)'],
    ['generate <type> <name>', 'Generate code (component/screen/hook/slice/api-module)'],
    ['deploy <target>', 'Deployment assistant (android/docker/production)'],
    ['doctor', 'Run project health checks'],
    ['test [suite]', 'Run tests (all/api/mcp)'],
    ['release <version>', 'Release management checklist'],
    ['monitor', 'Check system health (Docker, API, MCP)'],
    ['backup', 'Database backup commands'],
    ['restore <file>', 'Database restore commands'],
    ['version', 'Show CLI version'],
    ['help', 'Show this help message'],
  ];
  commands.forEach(([cmd, desc]) => {
    console.log(`  ${c.cyan}${cmd.padEnd(30)}${c.reset}${desc}`);
  });
  console.log();
  info('MCP Server: http://localhost:3100');
  info('Documentation: see docs/ directory in merepath-dev-mcp');
}

async function safeRun(cmd: string, args: string[], cwd?: string): Promise<boolean> {
  try {
    await execFileAsync(cmd, args, { cwd, timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
    return true;
  } catch { return false; }
}

// ==================== Main Entry ====================
async function main() {
  const [, , command, ...args] = process.argv;

  const commands: Record<string, (args: string[]) => Promise<void>> = {
    init: cmdInit,
    analyze: cmdAnalyze,
    generate: cmdGenerate,
    deploy: cmdDeploy,
    doctor: cmdDoctor,
    test: cmdTest,
    release: cmdRelease,
    monitor: cmdMonitor,
    backup: cmdBackup,
    restore: cmdRestore,
    version: async () => cmdVersion(),
    help: async () => cmdHelp(),
    '--version': async () => cmdVersion(),
    '--help': async () => cmdHelp(),
    '-v': async () => cmdVersion(),
    '-h': async () => cmdHelp(),
  };

  const handler = commands[command];
  if (!handler) {
    if (command) error(`Unknown command: ${command}`);
    await cmdHelp();
    process.exit(command ? 1 : 0);
    return;
  }

  try {
    await handler(args);
  } catch (err: any) {
    error(`Command failed: ${err.message}`);
    process.exit(1);
  }
}

main();
