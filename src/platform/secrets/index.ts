import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../types';

/**
 * Secrets manager with workspace isolation.
 * Secrets are stored encrypted (in production) and isolated per project.
 */
export class SecretsManager {
  private secrets = new Map<string, string>();
  private storagePath: string;
  private logger: Logger;

  constructor(storagePath: string, logger: Logger) {
    this.storagePath = path.join(storagePath, '.smartdev', 'secrets');
    this.logger = logger;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.storagePath, { recursive: true });
    try {
      const data = await fs.readFile(path.join(this.storagePath, 'vault.json'), 'utf-8');
      const vault = JSON.parse(data);
      for (const [k, v] of Object.entries(vault)) {
        this.secrets.set(k, v as string);
      }
      this.logger.info(`Secrets loaded: ${this.secrets.size} keys`);
    } catch { /* no vault */ }
  }

  set(key: string, value: string): void {
    this.secrets.set(key, value);
    this.persist();
    this.logger.debug(`Secret stored: ${key}`);
  }

  get(key: string): string | undefined {
    return this.secrets.get(key);
  }

  has(key: string): boolean {
    return this.secrets.has(key);
  }

  delete(key: string): void {
    this.secrets.delete(key);
    this.persist();
  }

  list(): string[] {
    return Array.from(this.secrets.keys());
  }

  validateRequired(keys: string[]): { valid: boolean; missing: string[] } {
    const missing = keys.filter(k => !this.has(k) && !process.env[k]);
    return { valid: missing.length === 0, missing };
  }

  private async persist(): Promise<void> {
    const vault: Record<string, string> = {};
    for (const [k, v] of this.secrets) vault[k] = v;
    // In production, encrypt before writing
    await fs.writeFile(path.join(this.storagePath, 'vault.json'), JSON.stringify(vault, null, 2), 'utf-8');
  }
}
