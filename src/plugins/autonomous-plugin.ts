import { z } from 'zod';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';
import { Orchestrator } from '../platform/orchestrator';
import { TaskPlanner } from '../platform/planner';
import { QualityGates } from '../platform/quality-gates';
import { CodeAnalyzer } from '../platform/analyzer';

let orchestrator: Orchestrator;

export const autonomousPlugin: MCPPlugin = {
  name: 'autonomous-agent',
  version: '3.0.0',
  description: 'Autonomous engineering agent: task planning, orchestration, quality gates, code analysis, self-healing',

  capabilities: {
    tools: [
      // ==================== Task Planner ====================
      {
        name: 'agent_plan',
        description: 'Create an execution plan for a workflow. Returns the plan with tasks, dependencies, and estimates.',
        category: 'agent',
        inputSchema: z.object({
          type: z.enum(['generate-feature', 'generate-api', 'generate-screen', 'fix-and-verify', 'full-validate', 'deploy-prepare']),
          params: z.record(z.string()).optional().describe('Parameters for the workflow (e.g., { name: "ride-history" })'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const plan = orchestrator.planWorkflow(input.type, input.params || {});
          const lines = [
            `# Execution Plan: ${plan.title}`,
            `ID: ${plan.id} | Tasks: ${plan.tasks.length} | Status: ${plan.status}`,
            '',
            ...plan.tasks.map((t, i) => `${i + 1}. [${t.complexity}] ${t.title} (~${t.estimatedMinutes}min)`),
            '',
            `Total estimate: ~${plan.tasks.reduce((s, t) => s + t.estimatedMinutes, 0)} minutes`,
          ];
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      {
        name: 'agent_plan_custom',
        description: 'Create a custom execution plan with specific tasks.',
        category: 'agent',
        inputSchema: z.object({
          title: z.string(),
          tasks: z.array(z.object({
            title: z.string(),
            description: z.string(),
            complexity: z.enum(['trivial', 'simple', 'moderate', 'complex', 'critical']).optional(),
            estimatedMinutes: z.number().optional(),
            dependencies: z.array(z.string()).optional(),
          })),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const plan = orchestrator.getPlanner().createPlan(input.title, input.tasks.map((t: any) => ({
            ...t,
            complexity: t.complexity || 'moderate',
            estimatedMinutes: t.estimatedMinutes || 5,
            dependencies: t.dependencies || [],
          })));
          return { content: [{ type: 'text', text: `Plan created: ${plan.id}\nTasks: ${plan.tasks.length}\nEstimate: ~${plan.tasks.reduce((s, t) => s + t.estimatedMinutes, 0)} min` }] };
        },
      },
      {
        name: 'agent_plan_status',
        description: 'Get the status of all execution plans or a specific plan.',
        category: 'agent',
        inputSchema: z.object({
          planId: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          if (input.planId) {
            const plan = orchestrator.getPlanner().getPlan(input.planId);
            if (!plan) return { content: [{ type: 'text', text: 'Plan not found' }], isError: true };
            const lines = plan.tasks.map(t => {
              const icon = t.status === 'completed' ? '✅' : t.status === 'failed' ? '❌' : t.status === 'running' ? '🔄' : '⬜';
              return `${icon} ${t.title} [${t.status}]${t.error ? ` — ${t.error}` : ''}`;
            });
            return { content: [{ type: 'text', text: `${plan.title} (${plan.progress}%)\n${lines.join('\n')}` }] };
          }
          const plans = orchestrator.getPlanner().listPlans();
          const text = plans.map(p => `${p.id}: ${p.title} [${p.status}] ${p.progress}%`).join('\n');
          return { content: [{ type: 'text', text: text || 'No plans' }] };
        },
      },
      // ==================== Quality Gates ====================
      {
        name: 'agent_quality_check',
        description: 'Run all quality gates (TypeScript, tests, Docker) and report results.',
        category: 'agent',
        permissions: ['terminal:execute'],
        inputSchema: z.object({
          gate: z.string().optional().describe('Specific gate to run (typescript:api, typescript:app, tests, docker). Runs all if omitted.'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          if (input.gate) {
            const result = await orchestrator.getQualityGates().checkSingleGate(input.gate);
            const icon = result.passed ? '✅' : '❌';
            return { content: [{ type: 'text', text: `${icon} ${result.gate}: ${result.message} (${result.duration}ms)` }] };
          }
          const report = await orchestrator.getQualityGates().runAll();
          const lines = report.gates.map(g => `${g.passed ? '✅' : '❌'} ${g.gate}: ${g.message} (${g.duration}ms)`);
          return { content: [{ type: 'text', text: `Quality Gates: ${report.passed ? 'PASSED ✅' : 'FAILED ❌'}\n${lines.join('\n')}\n\n${report.summary}` }] };
        },
      },
      // ==================== Code Analysis ====================
      {
        name: 'agent_analyze_code',
        description: 'Run comprehensive code analysis. Detects: dead code, large files, security issues, missing tests, code smells.',
        category: 'agent',
        permissions: ['filesystem:read'],
        inputSchema: z.object({
          directory: z.string().optional().describe('Subdirectory to analyze (defaults to entire workspace)'),
          severity: z.enum(['low', 'medium', 'high', 'critical']).optional().describe('Minimum severity to report'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const report = await orchestrator.getAnalyzer().analyze(input.directory);
          let issues = report.issues;
          if (input.severity) {
            const severityOrder = ['low', 'medium', 'high', 'critical'];
            const minIdx = severityOrder.indexOf(input.severity);
            issues = issues.filter(i => severityOrder.indexOf(i.severity) >= minIdx);
          }
          const lines = [
            `# Code Analysis Report`,
            `Files scanned: ${report.totalFiles}`,
            `Issues found: ${issues.length}`,
            '',
            ...Object.entries(report.summary).map(([type, count]) => `  ${type}: ${count}`),
            '',
            ...issues.slice(0, 30).map(i => `[${i.severity.toUpperCase()}] ${i.type}: ${i.file}\n  ${i.message}${i.suggestion ? `\n  → ${i.suggestion}` : ''}`),
            issues.length > 30 ? `\n... and ${issues.length - 30} more` : '',
          ];
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },
      // ==================== Self Healing ====================
      {
        name: 'agent_diagnose',
        description: 'Diagnose an error and suggest a fix. Self-healing capability.',
        category: 'agent',
        inputSchema: z.object({
          error: z.string().describe('Error message or stack trace'),
          context: z.string().optional().describe('Additional context about what was being done'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const diagnosis = await orchestrator.diagnose(input.error, input.context || '');
          return {
            content: [{
              type: 'text',
              text: `# Diagnosis\n\nRoot Cause: ${diagnosis.rootCause}\nSuggestion: ${diagnosis.suggestion}\nAuto-fixable: ${diagnosis.canAutoFix ? 'Yes ✅' : 'No (manual intervention needed)'}`,
            }],
          };
        },
      },
      // ==================== Capability Report ====================
      {
        name: 'agent_capabilities',
        description: 'Generate a complete SmartDev platform capability report.',
        category: 'agent',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const report = `# SmartDev MCP Platform — Capability Report

## Version: 3.0.0 (Autonomous Agent)

## Platform Capabilities
✅ Multi-project workspace management
✅ Persistent AI memory (per-project)
✅ Searchable knowledge base
✅ Observability (metrics, execution history)
✅ Secrets management with workspace isolation
✅ Autonomous task planning
✅ Quality gates (TypeScript, tests, Docker)
✅ Code analysis (security, performance, dead code)
✅ Self-healing (diagnose → suggest → auto-fix)
✅ Workflow orchestration

## Plugin Ecosystem (12 plugins)
• SmartDev Platform — workspace, memory, secrets
• Autonomous Agent — planner, quality gates, analysis
• Filesystem — 8 tools (read, write, replace, search, mkdir, delete, rename, list)
• Terminal — 4 tools (execute, npm, git, prisma)
• GitHub — 7 tools (clone, commit, push, pull, branch, status, diff)
• Docker — 7 tools (build, run, compose, logs, ps, stop, restart)
• PostgreSQL — 6 tools (query, schema, backup, restore, migrate, seed)
• Playwright — 5 tools (run, screenshot, accessibility, report, install)
• Project Analysis — 4 tools (analyze, deps, unused files, architecture)
• Code Generators — 7 tools (screen, component, hook, slice, query, api, prisma)
• Quality & Deploy — 8 tools (typecheck, lint, audit, bundle, docker, android, env, checklist)
• MerePath Business — 6 tools (ride flow, fare, matching, test data, api overview, socket events)

## Total: 75+ tools

## Roadmap
v3.0 — Autonomous Agent (current)
v3.5 — CI/CD Integration (GitHub Actions, releases)
v4.0 — Production Operations (monitoring, alerting, incident management)
v5.0 — Enterprise Platform (multi-team, SDK, CLI)`;

          return { content: [{ type: 'text', text: report }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    orchestrator = new Orchestrator(ctx.workspacePath, ctx.logger);
    ctx.logger.info('Autonomous Agent plugin initialized (planner + quality gates + analyzer + orchestrator)');
  },
};
