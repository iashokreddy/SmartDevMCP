import { Logger } from '../../types';

export interface ToolExecution {
  id: string;
  toolName: string;
  input: any;
  output: any;
  isError: boolean;
  startedAt: number;
  duration: number;
  userId?: string;
}

export interface MetricPoint {
  name: string;
  value: number;
  timestamp: number;
  labels?: Record<string, string>;
}

/**
 * Observability system: tracks tool executions, metrics, and performance.
 */
export class Observability {
  private executions: ToolExecution[] = [];
  private metrics: MetricPoint[] = [];
  private maxHistory = 1000;
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  recordExecution(execution: ToolExecution): void {
    this.executions.push(execution);
    if (this.executions.length > this.maxHistory) {
      this.executions = this.executions.slice(-this.maxHistory);
    }

    // Track as metric
    this.recordMetric(`tool.execution.${execution.toolName}`, execution.duration, { error: String(execution.isError) });
  }

  recordMetric(name: string, value: number, labels?: Record<string, string>): void {
    this.metrics.push({ name, value, timestamp: Date.now(), labels });
    if (this.metrics.length > this.maxHistory * 10) {
      this.metrics = this.metrics.slice(-this.maxHistory * 5);
    }
  }

  getExecutionHistory(limit = 50): ToolExecution[] {
    return this.executions.slice(-limit);
  }

  getToolStats(): Record<string, { count: number; avgDuration: number; errorRate: number }> {
    const stats: Record<string, { total: number; errors: number; totalDuration: number }> = {};

    for (const exec of this.executions) {
      if (!stats[exec.toolName]) stats[exec.toolName] = { total: 0, errors: 0, totalDuration: 0 };
      stats[exec.toolName].total++;
      stats[exec.toolName].totalDuration += exec.duration;
      if (exec.isError) stats[exec.toolName].errors++;
    }

    const result: Record<string, { count: number; avgDuration: number; errorRate: number }> = {};
    for (const [name, s] of Object.entries(stats)) {
      result[name] = {
        count: s.total,
        avgDuration: Math.round(s.totalDuration / s.total),
        errorRate: Math.round((s.errors / s.total) * 100),
      };
    }
    return result;
  }

  getSummary(): string {
    const stats = this.getToolStats();
    const totalExec = this.executions.length;
    const errors = this.executions.filter(e => e.isError).length;
    const tools = Object.keys(stats).length;

    return `Observability Summary:
  Total executions: ${totalExec}
  Unique tools used: ${tools}
  Error rate: ${totalExec ? Math.round((errors / totalExec) * 100) : 0}%
  Top tools: ${Object.entries(stats).sort((a, b) => b[1].count - a[1].count).slice(0, 5).map(([n, s]) => `${n}(${s.count})`).join(', ')}`;
  }
}
