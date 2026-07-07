import { MCPPlugin, PluginContext, Logger, MCPConfig, ToolRegistry } from '../types';

export class PluginManager {
  private plugins = new Map<string, MCPPlugin>();
  private logger: Logger;
  private context: PluginContext;

  constructor(logger: Logger, config: MCPConfig, registry: ToolRegistry) {
    this.logger = logger;
    this.context = {
      logger,
      config,
      registry,
      workspacePath: config.workspacePath,
    };
  }

  async register(plugin: MCPPlugin): Promise<void> {
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin "${plugin.name}" is already registered`);
    }

    // Check dependencies
    if (plugin.dependencies) {
      for (const dep of plugin.dependencies) {
        if (!this.plugins.has(dep)) {
          throw new Error(`Plugin "${plugin.name}" requires "${dep}" which is not loaded`);
        }
      }
    }

    // Initialize plugin
    try {
      await plugin.initialize(this.context);

      // Register tools from plugin
      if (plugin.capabilities.tools) {
        for (const tool of plugin.capabilities.tools) {
          this.context.registry.register(tool);
        }
      }

      this.plugins.set(plugin.name, plugin);
      this.logger.info(`Plugin loaded: ${plugin.name} v${plugin.version}`, {
        tools: plugin.capabilities.tools?.length || 0,
        resources: plugin.capabilities.resources?.length || 0,
        prompts: plugin.capabilities.prompts?.length || 0,
      });
    } catch (error: any) {
      this.logger.error(`Failed to load plugin: ${plugin.name}`, { error: error.message });
      throw error;
    }
  }

  async unregister(name: string): Promise<void> {
    const plugin = this.plugins.get(name);
    if (!plugin) return;

    // Unregister tools
    if (plugin.capabilities.tools) {
      for (const tool of plugin.capabilities.tools) {
        this.context.registry.unregister(tool.name);
      }
    }

    // Shutdown plugin
    if (plugin.shutdown) {
      await plugin.shutdown();
    }

    this.plugins.delete(name);
    this.logger.info(`Plugin unloaded: ${name}`);
  }

  get(name: string): MCPPlugin | undefined {
    return this.plugins.get(name);
  }

  list(): MCPPlugin[] {
    return Array.from(this.plugins.values());
  }

  async shutdownAll(): Promise<void> {
    for (const [name, plugin] of this.plugins) {
      try {
        if (plugin.shutdown) await plugin.shutdown();
        this.logger.debug(`Plugin shutdown: ${name}`);
      } catch (error: any) {
        this.logger.error(`Error shutting down plugin: ${name}`, { error: error.message });
      }
    }
    this.plugins.clear();
  }

  get size(): number {
    return this.plugins.size;
  }
}
