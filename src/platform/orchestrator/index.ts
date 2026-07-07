import { Logger } from '../../types';
import { TaskPlanner, Task, ExecutionPlan } from '../planner';
import { QualityGates } from '../quality-gates';
import { CodeAnalyzer } from '../analyzer';

export type WorkflowType = 'generate-feature' | 'generate-api' | 'generate-screen' | 'fix-and-verify' | 'full-validate' | 'deploy-prepare';

export interface WorkflowStep {
  name: string;
  tool: string;
  input: Record<string, any>;
  continueOnError?: boolean;
}

export interface WorkflowResult {
  type: WorkflowType;
  success: boolean;
  steps: Array<{ name: string; success: boolean; output?: string; error?: string }>;
  duration: number;
}

/**
 * Orchestrator: chains tool executions into autonomous workflows.
 * Implements generate → test → fix → commit patterns.
 */
export class Orchestrator {
  private logger: Logger;
  private planner: TaskPlanner;
  private qualityGates: QualityGates;
  private analyzer: CodeAnalyzer;

  constructor(workspacePath: string, logger: Logger) {
    this.logger = logger;
    this.planner = new TaskPlanner(logger);
    this.qualityGates = new QualityGates(workspacePath, logger);
    this.analyzer = new CodeAnalyzer(workspacePath, logger);
  }

  getPlanner(): TaskPlanner { return this.planner; }
  getQualityGates(): QualityGates { return this.qualityGates; }
  getAnalyzer(): CodeAnalyzer { return this.analyzer; }

  /**
   * Generate an execution plan for a workflow type.
   */
  planWorkflow(type: WorkflowType, params: Record<string, any>): ExecutionPlan {
    switch (type) {
      case 'generate-feature':
        return this.planner.createPlan(`Generate feature: ${params.name}`, [
          { title: 'Analyze requirements', description: `Understand ${params.name} feature scope`, complexity: 'simple', dependencies: [], estimatedMinutes: 2 },
          { title: 'Generate code', description: `Create ${params.name} implementation`, complexity: 'moderate', dependencies: [], estimatedMinutes: 10 },
          { title: 'Generate tests', description: `Create tests for ${params.name}`, complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
          { title: 'Run quality gates', description: 'TypeScript + tests + lint', complexity: 'simple', dependencies: [], estimatedMinutes: 3 },
          { title: 'Update documentation', description: 'Update relevant docs', complexity: 'trivial', dependencies: [], estimatedMinutes: 2 },
        ]);

      case 'generate-api':
        return this.planner.createPlan(`Generate API: ${params.name}`, [
          { title: 'Create router', description: `Generate Express router for ${params.name}`, complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
          { title: 'Create schema', description: 'Generate Zod validation schemas', complexity: 'simple', dependencies: [], estimatedMinutes: 3 },
          { title: 'Create tests', description: 'Generate API tests', complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
          { title: 'Verify compilation', description: 'Run tsc --noEmit', complexity: 'trivial', dependencies: [], estimatedMinutes: 1 },
          { title: 'Run tests', description: 'Execute jest', complexity: 'simple', dependencies: [], estimatedMinutes: 2 },
        ]);

      case 'fix-and-verify':
        return this.planner.createPlan('Fix and verify', [
          { title: 'Analyze error', description: 'Determine root cause', complexity: 'moderate', dependencies: [], estimatedMinutes: 3 },
          { title: 'Apply fix', description: 'Implement the fix', complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
          { title: 'Re-run validation', description: 'Verify fix works', complexity: 'simple', dependencies: [], estimatedMinutes: 2 },
        ]);

      case 'full-validate':
        return this.planner.createPlan('Full validation', [
          { title: 'TypeScript (API)', description: 'Check packages/api', complexity: 'simple', dependencies: [], estimatedMinutes: 1 },
          { title: 'TypeScript (App)', description: 'Check apps/passenger', complexity: 'simple', dependencies: [], estimatedMinutes: 1 },
          { title: 'Unit tests', description: 'Run jest', complexity: 'simple', dependencies: [], estimatedMinutes: 3 },
          { title: 'Code analysis', description: 'Run analyzer', complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
        ]);

      case 'deploy-prepare':
        return this.planner.createPlan('Prepare deployment', [
          { title: 'Run quality gates', description: 'All checks must pass', complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
          { title: 'Validate environment', description: 'Check env vars and secrets', complexity: 'simple', dependencies: [], estimatedMinutes: 2 },
          { title: 'Build Docker', description: 'docker compose build', complexity: 'moderate', dependencies: [], estimatedMinutes: 10 },
          { title: 'Generate release notes', description: 'From git log', complexity: 'simple', dependencies: [], estimatedMinutes: 2 },
        ]);

      default:
        return this.planner.createPlan(type, [
          { title: 'Execute', description: type, complexity: 'moderate', dependencies: [], estimatedMinutes: 5 },
        ]);
    }
  }

  /**
   * Self-healing: analyze a failure and suggest a fix.
   */
  async diagnose(error: string, context: string): Promise<{ rootCause: string; suggestion: string; canAutoFix: boolean }> {
    const lower = error.toLowerCase();

    if (lower.includes('cannot find module') || lower.includes('module not found')) {
      return { rootCause: 'Missing import or dependency', suggestion: 'Run npm install or fix the import path', canAutoFix: true };
    }
    if (lower.includes('type') && lower.includes('not assignable')) {
      return { rootCause: 'TypeScript type mismatch', suggestion: 'Fix the type annotation or add a type assertion', canAutoFix: true };
    }
    if (lower.includes('econnrefused') || lower.includes('connection refused')) {
      return { rootCause: 'Service not running', suggestion: 'Start the required service (database, Redis, etc.)', canAutoFix: false };
    }
    if (lower.includes('permission denied') || lower.includes('eacces')) {
      return { rootCause: 'File permission issue', suggestion: 'Check file permissions or run with appropriate access', canAutoFix: false };
    }
    if (lower.includes('out of memory') || lower.includes('heap')) {
      return { rootCause: 'Memory exhaustion', suggestion: 'Increase Node.js memory limit or optimize memory usage', canAutoFix: false };
    }

    return { rootCause: 'Unknown error', suggestion: `Manual investigation needed. Error: ${error.slice(0, 200)}`, canAutoFix: false };
  }
}
