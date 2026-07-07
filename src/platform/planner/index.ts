import { Logger } from '../../types';

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped';
export type TaskComplexity = 'trivial' | 'simple' | 'moderate' | 'complex' | 'critical';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  complexity: TaskComplexity;
  dependencies: string[];
  estimatedMinutes: number;
  result?: string;
  error?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface ExecutionPlan {
  id: string;
  title: string;
  tasks: Task[];
  createdAt: string;
  status: 'draft' | 'running' | 'completed' | 'failed' | 'paused';
  progress: number; // 0-100
}

/**
 * Intelligent task planner: breaks requests into tasks, resolves deps, tracks progress.
 */
export class TaskPlanner {
  private plans = new Map<string, ExecutionPlan>();
  private logger: Logger;
  private idCounter = 0;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  createPlan(title: string, tasks: Omit<Task, 'id' | 'status' | 'startedAt' | 'completedAt'>[]): ExecutionPlan {
    const planId = `plan-${++this.idCounter}`;
    const plan: ExecutionPlan = {
      id: planId,
      title,
      tasks: tasks.map((t, i) => ({ ...t, id: `${planId}-task-${i + 1}`, status: 'pending' as TaskStatus })),
      createdAt: new Date().toISOString(),
      status: 'draft',
      progress: 0,
    };
    this.plans.set(planId, plan);
    this.logger.info(`Plan created: ${title} (${plan.tasks.length} tasks)`);
    return plan;
  }

  getPlan(id: string): ExecutionPlan | undefined {
    return this.plans.get(id);
  }

  listPlans(): ExecutionPlan[] {
    return Array.from(this.plans.values());
  }

  getNextTask(planId: string): Task | null {
    const plan = this.plans.get(planId);
    if (!plan) return null;

    for (const task of plan.tasks) {
      if (task.status !== 'pending') continue;
      // Check if all dependencies are completed
      const depsOk = task.dependencies.every(depId => {
        const dep = plan.tasks.find(t => t.id === depId);
        return dep?.status === 'completed';
      });
      if (depsOk) return task;
    }
    return null;
  }

  startTask(planId: string, taskId: string): void {
    const plan = this.plans.get(planId);
    if (!plan) return;
    const task = plan.tasks.find(t => t.id === taskId);
    if (task) {
      task.status = 'running';
      task.startedAt = Date.now();
      plan.status = 'running';
      this.updateProgress(plan);
    }
  }

  completeTask(planId: string, taskId: string, result?: string): void {
    const plan = this.plans.get(planId);
    if (!plan) return;
    const task = plan.tasks.find(t => t.id === taskId);
    if (task) {
      task.status = 'completed';
      task.completedAt = Date.now();
      task.result = result;
      this.updateProgress(plan);
      if (plan.progress === 100) plan.status = 'completed';
    }
  }

  failTask(planId: string, taskId: string, error: string): void {
    const plan = this.plans.get(planId);
    if (!plan) return;
    const task = plan.tasks.find(t => t.id === taskId);
    if (task) {
      task.status = 'failed';
      task.completedAt = Date.now();
      task.error = error;
      plan.status = 'failed';
      this.updateProgress(plan);
    }
  }

  estimateComplexity(description: string): TaskComplexity {
    const lower = description.toLowerCase();
    if (lower.includes('generate') && lower.includes('simple')) return 'trivial';
    if (lower.includes('fix') || lower.includes('update')) return 'simple';
    if (lower.includes('implement') || lower.includes('create')) return 'moderate';
    if (lower.includes('refactor') || lower.includes('optimize') || lower.includes('migrate')) return 'complex';
    if (lower.includes('architecture') || lower.includes('security') || lower.includes('production')) return 'critical';
    return 'moderate';
  }

  private updateProgress(plan: ExecutionPlan): void {
    const completed = plan.tasks.filter(t => t.status === 'completed').length;
    plan.progress = Math.round((completed / plan.tasks.length) * 100);
  }
}
