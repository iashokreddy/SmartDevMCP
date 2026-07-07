import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { v4 as uuidv4 } from 'uuid';
import { MCPConfig, Logger, ExecutionContext, ToolDefinition, ToolRegistry as IToolRegistry } from '../types';
import { ToolRegistry } from './tool-registry';
import { PluginManager } from './plugin-manager';
import { AuthManager } from '../auth';
import { zodToJsonSchema } from '../utils/zod-to-json-schema';

export class MCPServer {
  private server: Server;
  private config: MCPConfig;
  private logger: Logger;
  private toolRegistry: ToolRegistry;
  private pluginManager: PluginManager;
  private authManager: AuthManager;

  constructor(config: MCPConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.toolRegistry = new ToolRegistry(logger);
    this.pluginManager = new PluginManager(logger, config, this.toolRegistry);
    this.authManager = new AuthManager(config, logger);

    this.server = new Server(
      {
        name: 'merepath-dev-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
          resources: {},
          prompts: {},
        },
      }
    );

    this.registerHandlers();
  }

  private registerHandlers(): void {
    // List Tools
    this.server.setRequestHandler(ListToolsRequestSchema, async (): Promise<any> => {
      const tools = this.toolRegistry.list();
      return {
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: zodToJsonSchema(tool.inputSchema),
        })),
      };
    });

    // Call Tool
    this.server.setRequestHandler(CallToolRequestSchema, async (request): Promise<any> => {
      const { name, arguments: args } = request.params;
      const tool = this.toolRegistry.get(name);

      if (!tool) {
        return {
          content: [{ type: 'text' as const, text: `Error: Tool "${name}" not found` }],
          isError: true,
        };
      }

      const context: ExecutionContext = {
        requestId: uuidv4(),
        logger: this.logger,
        workspacePath: this.config.workspacePath,
      };

      // Check permissions
      if (tool.permissions && tool.permissions.length > 0) {
        const authContext = this.authManager.authenticate();
        if (!this.authManager.authorize(authContext, tool.permissions)) {
          return {
            content: [{ type: 'text' as const, text: `Error: Permission denied for tool "${name}"` }],
            isError: true,
          };
        }
        context.userId = authContext.userId;
        context.role = authContext.role;
      }

      try {
        // Validate input
        const validatedInput = tool.inputSchema.parse(args || {});

        this.logger.debug(`Executing tool: ${name}`, { requestId: context.requestId });
        const startTime = Date.now();

        const result = await tool.handler(validatedInput, context);

        this.logger.info(`Tool completed: ${name}`, {
          requestId: context.requestId,
          duration: Date.now() - startTime,
          isError: result.isError,
        });

        return result;
      } catch (error: any) {
        this.logger.error(`Tool failed: ${name}`, {
          requestId: context.requestId,
          error: error.message,
        });
        return {
          content: [{ type: 'text' as const, text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    });

    // List Resources
    this.server.setRequestHandler(ListResourcesRequestSchema, async (): Promise<any> => {
      const plugins = this.pluginManager.list();
      const resources = plugins.flatMap((p) => p.capabilities.resources || []);
      return {
        resources: resources.map((r) => ({
          uri: r.uri,
          name: r.name,
          description: r.description,
          mimeType: r.mimeType,
        })),
      };
    });

    // Read Resource
    this.server.setRequestHandler(ReadResourceRequestSchema, async (request): Promise<any> => {
      const { uri } = request.params;
      const plugins = this.pluginManager.list();

      for (const plugin of plugins) {
        const resource = plugin.capabilities.resources?.find((r) => r.uri === uri);
        if (resource) {
          const context: ExecutionContext = {
            requestId: uuidv4(),
            logger: this.logger,
            workspacePath: this.config.workspacePath,
          };
          return resource.handler(uri, context);
        }
      }

      throw new Error(`Resource not found: ${uri}`);
    });

    // List Prompts
    this.server.setRequestHandler(ListPromptsRequestSchema, async (): Promise<any> => {
      const plugins = this.pluginManager.list();
      const prompts = plugins.flatMap((p) => p.capabilities.prompts || []);
      return {
        prompts: prompts.map((p) => ({
          name: p.name,
          description: p.description,
          arguments: p.arguments,
        })),
      };
    });

    // Get Prompt
    this.server.setRequestHandler(GetPromptRequestSchema, async (request): Promise<any> => {
      const { name, arguments: args } = request.params;
      const plugins = this.pluginManager.list();

      for (const plugin of plugins) {
        const prompt = plugin.capabilities.prompts?.find((p) => p.name === name);
        if (prompt) {
          const context: ExecutionContext = {
            requestId: uuidv4(),
            logger: this.logger,
            workspacePath: this.config.workspacePath,
          };
          return prompt.handler(args || {}, context);
        }
      }

      throw new Error(`Prompt not found: ${name}`);
    });
  }

  getToolRegistry(): ToolRegistry {
    return this.toolRegistry;
  }

  getPluginManager(): PluginManager {
    return this.pluginManager;
  }

  async start(): Promise<void> {
    if (this.config.transport === 'stdio') {
      const transport = new StdioServerTransport();
      await this.server.connect(transport);
      this.logger.info('MCP Server started (STDIO transport)');
    } else {
      // HTTP/SSE transport - using streamable HTTP
      const { createHTTPTransport } = await import('../transport/http');
      await createHTTPTransport(this.server, this.config, this.logger);
    }
  }

  async shutdown(): Promise<void> {
    this.logger.info('Shutting down MCP server...');
    await this.pluginManager.shutdownAll();
    await this.server.close();
    this.logger.info('MCP server stopped');
  }
}
