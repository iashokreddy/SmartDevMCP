import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../types';

export interface MemoryEntry {
  key: string;
  category: MemoryCategory;
  content: string;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
}

export type MemoryCategory =
  | 'architecture'
  | 'database'
  | 'api-contracts'
  | 'coding-standards'
  | 'milestones'
  | 'issues'
  | 'technical-debt'
  | 'decisions'
  | 'roadmap'
  | 'general';

/**
 * Persistent AI memory for project context.
 * Stores architecture decisions, completed work, known issues, etc.
 * The AI should consult memory before generating new code.
 */
export class AIMemory {
  private memories = new Map<string, MemoryEntry>();
  private storagePath: string;
  private logger: Logger;
  private projectId: string;

  constructor(storagePath: string, projectId: string, logger: Logger) {
    this.storagePath = path.join(storagePath, '.smartdev', 'memory', projectId);
    this.projectId = projectId;
    this.logger = logger;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.storagePath, { recursive: true });
    try {
      const files = await fs.readdir(this.storagePath);
      for (const file of files.filter(f => f.endsWith('.json'))) {
        const data = await fs.readFile(path.join(this.storagePath, file), 'utf-8');
        const entry: MemoryEntry = JSON.parse(data);
        this.memories.set(entry.key, entry);
      }
      this.logger.info(`AI Memory loaded: ${this.memories.size} entries for ${this.projectId}`);
    } catch { /* fresh memory */ }
  }

  async remember(key: string, content: string, category: MemoryCategory, tags?: string[]): Promise<void> {
    const existing = this.memories.get(key);
    const entry: MemoryEntry = {
      key,
      category,
      content,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tags,
    };
    this.memories.set(key, entry);
    await this.persistEntry(entry);
    this.logger.debug(`Memory stored: ${key} [${category}]`);
  }

  recall(key: string): MemoryEntry | undefined {
    return this.memories.get(key);
  }

  recallByCategory(category: MemoryCategory): MemoryEntry[] {
    return Array.from(this.memories.values()).filter(m => m.category === category);
  }

  search(query: string): MemoryEntry[] {
    const lower = query.toLowerCase();
    return Array.from(this.memories.values()).filter(m =>
      m.key.toLowerCase().includes(lower) ||
      m.content.toLowerCase().includes(lower) ||
      m.tags?.some(t => t.toLowerCase().includes(lower))
    );
  }

  listAll(): MemoryEntry[] {
    return Array.from(this.memories.values());
  }

  async forget(key: string): Promise<void> {
    this.memories.delete(key);
    const filePath = path.join(this.storagePath, `${this.sanitizeKey(key)}.json`);
    try { await fs.unlink(filePath); } catch { /* ok */ }
  }

  getContextSummary(): string {
    const categories = new Map<string, number>();
    for (const m of this.memories.values()) {
      categories.set(m.category, (categories.get(m.category) || 0) + 1);
    }
    const lines = [`AI Memory Summary (${this.memories.size} entries):`];
    for (const [cat, count] of categories) {
      lines.push(`  ${cat}: ${count}`);
    }
    return lines.join('\n');
  }

  private async persistEntry(entry: MemoryEntry): Promise<void> {
    const filePath = path.join(this.storagePath, `${this.sanitizeKey(entry.key)}.json`);
    await fs.writeFile(filePath, JSON.stringify(entry, null, 2), 'utf-8');
  }

  private sanitizeKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  }
}
