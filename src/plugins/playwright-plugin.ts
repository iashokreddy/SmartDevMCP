import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

const execAsync = promisify(exec);

export const playwrightPlugin: MCPPlugin = {
  name: 'playwright',
  version: '1.0.0',
  description: 'Playwright E2E testing: run tests, screenshots, videos, accessibility, performance',

  capabilities: {
    tools: [
      {
        name: 'playwright_run_tests',
        description: 'Run Playwright E2E tests. Supports filtering by file, grep, and project.',
        category: 'testing',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          file: z.string().optional().describe('Test file or pattern to run'),
          grep: z.string().optional().describe('Filter tests by title pattern'),
          project: z.string().optional().describe('Browser project (chromium, firefox, webkit)'),
          headed: z.boolean().optional().describe('Run in headed mode'),
          cwd: z.string().optional().describe('Project directory'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? path.resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          let cmd = 'npx playwright test';
          if (input.file) cmd += ` ${input.file}`;
          if (input.grep) cmd += ` --grep "${input.grep}"`;
          if (input.project) cmd += ` --project=${input.project}`;
          if (input.headed) cmd += ' --headed';
          try {
            const { stdout, stderr } = await execAsync(cmd, { cwd, timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
          } catch (error: any) {
            // Playwright exits with non-zero on test failures, still return output
            const output = (error.stdout || '') + '\n' + (error.stderr || '');
            return { content: [{ type: 'text', text: output.trim() || error.message }], isError: true };
          }
        },
      },
      {
        name: 'playwright_screenshot',
        description: 'Capture a screenshot of a web page.',
        category: 'testing',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          url: z.string().describe('URL to capture'),
          output: z.string().describe('Output file path (relative to workspace)'),
          fullPage: z.boolean().optional().describe('Capture full page'),
          width: z.number().optional().describe('Viewport width'),
          height: z.number().optional().describe('Viewport height'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const outPath = path.resolve(ctx.workspacePath, input.output);
          const width = input.width || 1280;
          const height = input.height || 720;
          const fullPage = input.fullPage ? 'true' : 'false';
          // Use inline Playwright script
          const script = `
            const { chromium } = require('playwright');
            (async () => {
              const browser = await chromium.launch();
              const page = await browser.newPage({ viewport: { width: ${width}, height: ${height} } });
              await page.goto('${input.url}', { waitUntil: 'networkidle' });
              await page.screenshot({ path: '${outPath.replace(/\\/g, '\\\\')}', fullPage: ${fullPage} });
              await browser.close();
              console.log('Screenshot saved');
            })();
          `.trim();
          try {
            const { stdout } = await execAsync(`node -e "${script.replace(/"/g, '\\"').replace(/\n/g, ' ')}"`, { cwd: ctx.workspacePath, timeout: 30000 });
            return { content: [{ type: 'text', text: `Screenshot saved: ${input.output}` }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Screenshot failed: ${error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'playwright_accessibility',
        description: 'Run accessibility audit on a web page using Playwright.',
        category: 'testing',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          url: z.string().describe('URL to audit'),
          cwd: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? path.resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          const script = `
            const { chromium } = require('playwright');
            (async () => {
              const browser = await chromium.launch();
              const page = await browser.newPage();
              await page.goto('${input.url}', { waitUntil: 'networkidle' });
              const snapshot = await page.accessibility.snapshot();
              console.log(JSON.stringify(snapshot, null, 2));
              await browser.close();
            })();
          `.trim();
          try {
            const { stdout } = await execAsync(`node -e "${script.replace(/"/g, '\\"').replace(/\n/g, ' ')}"`, { cwd, timeout: 30000 });
            return { content: [{ type: 'text', text: stdout || 'Accessibility tree empty' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: `Accessibility audit failed: ${error.message}` }], isError: true };
          }
        },
      },
      {
        name: 'playwright_test_report',
        description: 'Show the latest Playwright test results and open the HTML report.',
        category: 'testing',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          cwd: z.string().optional(),
          open: z.boolean().optional().describe('Open HTML report in browser'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const cwd = input.cwd ? path.resolve(ctx.workspacePath, input.cwd) : ctx.workspacePath;
          if (input.open) {
            await execAsync('npx playwright show-report', { cwd, timeout: 5000 }).catch(() => {});
          }
          try {
            const { stdout } = await execAsync('npx playwright test --list', { cwd, timeout: 15000 });
            return { content: [{ type: 'text', text: stdout || 'No tests found' }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stdout || error.message }] };
          }
        },
      },
      {
        name: 'playwright_install',
        description: 'Install Playwright browsers.',
        category: 'testing',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          browsers: z.string().optional().describe('Specific browser (chromium, firefox, webkit)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const browser = input.browsers || '';
          try {
            const { stdout, stderr } = await execAsync(`npx playwright install ${browser}`.trim(), { cwd: ctx.workspacePath, timeout: 120000 });
            return { content: [{ type: 'text', text: (stdout + '\n' + stderr).trim() }] };
          } catch (error: any) {
            return { content: [{ type: 'text', text: error.stderr || error.message }], isError: true };
          }
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Playwright plugin loaded');
  },
};
