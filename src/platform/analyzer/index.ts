import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../types';

export interface AnalysisIssue {
  type: 'dead-code' | 'large-file' | 'duplicate' | 'missing-test' | 'security' | 'performance' | 'unused-dep';
  severity: 'low' | 'medium' | 'high' | 'critical';
  file: string;
  message: string;
  suggestion?: string;
}

export interface AnalysisReport {
  timestamp: string;
  totalFiles: number;
  issues: AnalysisIssue[];
  summary: Record<string, number>;
}

/**
 * Code analyzer: detects dead code, large files, missing tests, security issues.
 */
export class CodeAnalyzer {
  private logger: Logger;
  private workspacePath: string;

  constructor(workspacePath: string, logger: Logger) {
    this.workspacePath = workspacePath;
    this.logger = logger;
  }

  async analyze(directory?: string): Promise<AnalysisReport> {
    const dir = directory ? path.resolve(this.workspacePath, directory) : this.workspacePath;
    const issues: AnalysisIssue[] = [];
    let totalFiles = 0;

    await this.walkFiles(dir, async (filePath, stat) => {
      totalFiles++;
      const relative = path.relative(this.workspacePath, filePath).replace(/\\/g, '/');

      // Large files (>500 lines or >50KB)
      if (stat.size > 50 * 1024) {
        issues.push({
          type: 'large-file',
          severity: stat.size > 100 * 1024 ? 'high' : 'medium',
          file: relative,
          message: `File is ${(stat.size / 1024).toFixed(0)}KB`,
          suggestion: 'Consider splitting into smaller modules',
        });
      }

      // Check for potential security issues in source files
      if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) {
        const content = await fs.readFile(filePath, 'utf-8');

        // Hardcoded secrets
        if (/(?:password|secret|api_key|token)\s*[:=]\s*['"][^'"]{8,}['"]/i.test(content)) {
          issues.push({
            type: 'security',
            severity: 'critical',
            file: relative,
            message: 'Possible hardcoded secret detected',
            suggestion: 'Use environment variables or secrets manager',
          });
        }

        // console.log in production code
        if (content.includes('console.log') && !filePath.includes('.test.') && !filePath.includes('logger')) {
          issues.push({
            type: 'performance',
            severity: 'low',
            file: relative,
            message: 'console.log found (use logger instead)',
            suggestion: 'Replace with structured logger',
          });
        }

        // Missing error handling
        if (content.includes('catch {}') || content.includes('catch { }')) {
          issues.push({
            type: 'performance',
            severity: 'medium',
            file: relative,
            message: 'Empty catch block (swallowed error)',
            suggestion: 'Log the error or handle it appropriately',
          });
        }
      }

      // Missing test files
      if ((filePath.endsWith('.service.ts') || filePath.endsWith('.controller.ts')) && !filePath.includes('node_modules')) {
        const testFile = filePath.replace('.ts', '.test.ts');
        try {
          await fs.access(testFile);
        } catch {
          issues.push({
            type: 'missing-test',
            severity: 'medium',
            file: relative,
            message: 'No test file found for this module',
            suggestion: `Create ${path.basename(testFile)}`,
          });
        }
      }
    });

    const summary: Record<string, number> = {};
    for (const issue of issues) {
      summary[issue.type] = (summary[issue.type] || 0) + 1;
    }

    const report: AnalysisReport = { timestamp: new Date().toISOString(), totalFiles, issues, summary };
    this.logger.info(`Analysis complete: ${totalFiles} files, ${issues.length} issues`);
    return report;
  }

  private async walkFiles(dir: string, callback: (filePath: string, stat: any) => Promise<void>): Promise<void> {
    const skipDirs = ['node_modules', '.git', 'dist', 'dist-test', '.expo', 'android', 'ios', '.smartdev'];
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (skipDirs.includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await this.walkFiles(full, callback);
        } else {
          const stat = await fs.stat(full);
          await callback(full, stat);
        }
      }
    } catch { /* skip unreadable dirs */ }
  }
}
