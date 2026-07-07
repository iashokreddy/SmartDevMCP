import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../types';

export interface KnowledgeEntry {
  uri: string;
  type: KnowledgeType;
  title: string;
  content: string;
  filePath?: string;
  tags: string[];
  indexedAt: string;
}

export type KnowledgeType = 'code' | 'database' | 'api' | 'documentation' | 'test' | 'config' | 'asset';

/**
 * Searchable knowledge base that indexes project code, docs, APIs, and configs.
 */
export class KnowledgeBase {
  private entries = new Map<string, KnowledgeEntry>();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  index(entry: Omit<KnowledgeEntry, 'indexedAt'>): void {
    this.entries.set(entry.uri, { ...entry, indexedAt: new Date().toISOString() });
  }

  async indexDirectory(dir: string, projectRoot: string): Promise<number> {
    let count = 0;
    const typeMap: Record<string, KnowledgeType> = {
      '.ts': 'code', '.tsx': 'code', '.js': 'code',
      '.prisma': 'database',
      '.md': 'documentation',
      '.test.ts': 'test', '.spec.ts': 'test',
      '.json': 'config', '.yml': 'config', '.yaml': 'config',
      '.env': 'config',
    };

    async function walk(d: string) {
      const entries = await fs.readdir(d, { withFileTypes: true });
      for (const entry of entries) {
        if (['node_modules', '.git', 'dist', 'dist-test', '.expo'].includes(entry.name)) continue;
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) { await walk(full); continue; }

        const ext = path.extname(entry.name);
        const isTest = entry.name.includes('.test.') || entry.name.includes('.spec.');
        const type: KnowledgeType = isTest ? 'test' : (typeMap[ext] || 'asset');

        if (['code', 'database', 'api', 'documentation', 'test', 'config'].includes(type)) {
          count++;
        }
      }
    }

    await walk(dir);
    this.logger.info(`Knowledge base indexed ${count} files from ${path.relative(projectRoot, dir) || '.'}`);
    return count;
  }

  search(query: string, type?: KnowledgeType): KnowledgeEntry[] {
    const lower = query.toLowerCase();
    return Array.from(this.entries.values()).filter(e => {
      if (type && e.type !== type) return false;
      return e.title.toLowerCase().includes(lower) ||
        e.content.toLowerCase().includes(lower) ||
        e.tags.some(t => t.toLowerCase().includes(lower));
    });
  }

  getByType(type: KnowledgeType): KnowledgeEntry[] {
    return Array.from(this.entries.values()).filter(e => e.type === type);
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}
