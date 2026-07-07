import { z } from 'zod';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

/**
 * Example "Hello" plugin demonstrating the plugin architecture.
 */
export const helloPlugin: MCPPlugin = {
  name: 'hello',
  version: '1.0.0',
  description: 'Example plugin to demonstrate the MCP plugin architecture',

  capabilities: {
    tools: [
      {
        name: 'hello_world',
        description: 'Returns a greeting message. Use this to test the MCP connection.',
        category: 'example',
        inputSchema: z.object({
          name: z.string().optional().describe('Name to greet'),
        }),
        handler: async (input: { name?: string }, _context: ExecutionContext): Promise<ToolResult> => {
          const name = input.name || 'World';
          return {
            content: [{ type: 'text', text: `Hello, ${name}! MerePath Dev MCP is running.` }],
          };
        },
      },
      {
        name: 'server_info',
        description: 'Returns MCP server information and capabilities.',
        category: 'example',
        inputSchema: z.object({}),
        handler: async (_input: any, context: ExecutionContext): Promise<ToolResult> => {
          const info = {
            name: 'merepath-dev-mcp',
            version: '1.0.0',
            workspace: context.workspacePath,
            requestId: context.requestId,
            timestamp: new Date().toISOString(),
          };
          return {
            content: [{ type: 'text', text: JSON.stringify(info, null, 2) }],
          };
        },
      },
    ],
    resources: [
      {
        uri: 'mcp://info',
        name: 'MCP Server Info',
        description: 'Information about this MCP server',
        mimeType: 'application/json',
        handler: async () => ({
          contents: [{
            uri: 'mcp://info',
            mimeType: 'application/json',
            text: JSON.stringify({ name: 'merepath-dev-mcp', version: '1.0.0', status: 'running' }),
          }],
        }),
      },
    ],
    prompts: [
      {
        name: 'analyze_project',
        description: 'Prompt to analyze the MerePath project structure',
        arguments: [{ name: 'focus', description: 'Area to focus analysis on', required: false }],
        handler: async (args) => ({
          messages: [{
            role: 'user',
            content: {
              type: 'text',
              text: `Analyze the MerePath project${args.focus ? ` focusing on ${args.focus}` : ''}. Provide architecture overview, dependencies, and potential improvements.`,
            },
          }],
        }),
      },
    ],
  },

  async initialize(context: PluginContext): Promise<void> {
    context.logger.info('Hello plugin initialized');
  },

  async shutdown(): Promise<void> {
    // Cleanup if needed
  },
};
