import { ToolDefinition, ToolRegistry as IToolRegistry, Logger } from '../types';

export class ToolRegistry implements IToolRegistry {
  private tools = new Map<string, ToolDefinition>();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  register(tool: ToolDefinition): void {
    if (this.tools.has(tool.name)) {
      this.logger.warn(`Tool "${tool.name}" is being overwritten`);
    }
    this.tools.set(tool.name, tool);
    this.logger.debug(`Tool registered: ${tool.name}`, { category: tool.category });
  }

  unregister(name: string): void {
    if (this.tools.delete(name)) {
      this.logger.debug(`Tool unregistered: ${name}`);
    }
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  listByCategory(category: string): ToolDefinition[] {
    return this.list().filter((t) => t.category === category);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  get size(): number {
    return this.tools.size;
  }

  clear(): void {
    this.tools.clear();
  }
}
