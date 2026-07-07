import { exec } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { Logger } from '../../types';

const execAsync = promisify(exec);

export interface QualityGateResult {
  gate: string;
  passed: boolean;
  message: string;
  duration: number;
}

export interface QualityReport {
  timestamp: string;
  passed: boolean;
  gates: QualityGateResult[];
  summary: string;
}

/**
 * Quality gates: auto-verify TypeScript, tests, Docker, etc. before completing tasks.
 */
export class QualityGates {
  private logger: Logger;
  private workspacePath: string;

  constructor(workspacePath: string, logger: Logger) {
    this.workspacePath = workspacePath;
    this.logger = logger;
  }

  async runAll(): Promise<QualityReport> {
    const gates: QualityGateResult[] = [];
    const start = Date.now();

    gates.push(await this.checkTypeScript('packages/api'));
    gates.push(await this.checkTypeScript('apps/passenger'));
    gates.push(await this.checkTests());
    gates.push(await this.checkDockerCompose());

    const passed = gates.every(g => g.passed);
    const report: QualityReport = {
      timestamp: new Date().toISOString(),
      passed,
      gates,
      summary: `${gates.filter(g => g.passed).length}/${gates.length} gates passed (${Date.now() - start}ms)`,
    };

    this.logger.info(`Quality gates: ${report.summary}`);
    return report;
  }

  async checkTypeScript(subdir: string): Promise<QualityGateResult> {
    const start = Date.now();
    const cwd = path.resolve(this.workspacePath, subdir);
    try {
      await execAsync('node ../../node_modules/typescript/bin/tsc --noEmit', { cwd, timeout: 30000 });
      return { gate: `typescript:${subdir}`, passed: true, message: 'No type errors', duration: Date.now() - start };
    } catch (e: any) {
      const errors = (e.stdout || '').split('\n').filter((l: string) => l.includes('error TS')).length;
      return { gate: `typescript:${subdir}`, passed: false, message: `${errors} type errors`, duration: Date.now() - start };
    }
  }

  async checkTests(): Promise<QualityGateResult> {
    const start = Date.now();
    try {
      const cwd = path.resolve(this.workspacePath, 'packages/api');
      await execAsync('node ../../node_modules/jest/bin/jest.js --passWithNoTests --forceExit', { cwd, timeout: 60000 });
      return { gate: 'tests', passed: true, message: 'All tests pass', duration: Date.now() - start };
    } catch (e: any) {
      return { gate: 'tests', passed: false, message: e.stderr?.slice(0, 200) || 'Tests failed', duration: Date.now() - start };
    }
  }

  async checkDockerCompose(): Promise<QualityGateResult> {
    const start = Date.now();
    try {
      await execAsync('docker compose config --quiet', { cwd: this.workspacePath, timeout: 10000 });
      return { gate: 'docker-compose', passed: true, message: 'Valid', duration: Date.now() - start };
    } catch {
      return { gate: 'docker-compose', passed: false, message: 'Invalid or Docker not available', duration: Date.now() - start };
    }
  }

  async checkSingleGate(gate: string): Promise<QualityGateResult> {
    switch (gate) {
      case 'typescript:api': return this.checkTypeScript('packages/api');
      case 'typescript:app': return this.checkTypeScript('apps/passenger');
      case 'tests': return this.checkTests();
      case 'docker': return this.checkDockerCompose();
      default: return { gate, passed: false, message: 'Unknown gate', duration: 0 };
    }
  }
}
