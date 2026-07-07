import { z } from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

export const codeGeneratorPlugin: MCPPlugin = {
  name: 'code-generators',
  version: '1.0.0',
  description: 'Code generators for React Native screens, components, hooks, Redux slices, Express APIs, Prisma models',

  capabilities: {
    tools: [
      // ==================== React Native Generators ====================
      {
        name: 'generate_screen',
        description: 'Generate a new Expo Router screen with proper structure (component, styles, theme support).',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Screen name in PascalCase (e.g., "RideDetails")'),
          route: z.string().describe('Expo Router path (e.g., "(app)/ride-details")'),
          type: z.enum(['tab', 'stack', 'modal']).optional().describe('Screen type'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const fileName = input.name.replace(/([A-Z])/g, '-$1').toLowerCase().slice(1);
          const filePath = path.join(ctx.workspacePath, 'apps/passenger/app', input.route + '.tsx');
          const content = screenTemplate(input.name);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, content, 'utf-8');
          return { content: [{ type: 'text', text: `Created screen: apps/passenger/app/${input.route}.tsx` }] };
        },
      },
      {
        name: 'generate_component',
        description: 'Generate a reusable React Native component with TypeScript props.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Component name in PascalCase'),
          directory: z.string().optional().describe('Target directory (default: src/components)'),
          withStyles: z.boolean().optional().describe('Include StyleSheet'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dir = input.directory || 'apps/passenger/src/components';
          const filePath = path.join(ctx.workspacePath, dir, `${input.name}.tsx`);
          const content = componentTemplate(input.name, input.withStyles !== false);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, content, 'utf-8');
          return { content: [{ type: 'text', text: `Created component: ${dir}/${input.name}.tsx` }] };
        },
      },
      {
        name: 'generate_hook',
        description: 'Generate a custom React hook.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Hook name (e.g., "useRideStatus")'),
          directory: z.string().optional(),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const dir = input.directory || 'apps/passenger/src/hooks';
          const filePath = path.join(ctx.workspacePath, dir, `${input.name}.ts`);
          const content = hookTemplate(input.name);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, content, 'utf-8');
          return { content: [{ type: 'text', text: `Created hook: ${dir}/${input.name}.ts` }] };
        },
      },
      {
        name: 'generate_redux_slice',
        description: 'Generate a Redux Toolkit slice with typed state, reducers, and actions.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Slice name (e.g., "ride", "payment")'),
          fields: z.array(z.object({ name: z.string(), type: z.string(), default: z.string() })).describe('State fields'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const filePath = path.join(ctx.workspacePath, 'apps/passenger/src/store/slices', `${input.name}Slice.ts`);
          const content = reduxSliceTemplate(input.name, input.fields);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, content, 'utf-8');
          return { content: [{ type: 'text', text: `Created Redux slice: src/store/slices/${input.name}Slice.ts` }] };
        },
      },
      {
        name: 'generate_react_query_hook',
        description: 'Generate a React Query hook with proper typing for an API endpoint.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Hook name (e.g., "useRides")'),
          method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).describe('HTTP method'),
          endpoint: z.string().describe('API endpoint path'),
          responseType: z.string().optional().describe('TypeScript return type'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const filePath = path.join(ctx.workspacePath, 'apps/passenger/src/hooks', `${input.name}.ts`);
          const content = reactQueryHookTemplate(input.name, input.method, input.endpoint, input.responseType);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, content, 'utf-8');
          return { content: [{ type: 'text', text: `Created React Query hook: src/hooks/${input.name}.ts` }] };
        },
      },
      // ==================== Backend Generators ====================
      {
        name: 'generate_api_module',
        description: 'Generate a complete Express API module (router, controller, service, schema) for the MerePath backend.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Module name (e.g., "coupon", "support")'),
          endpoints: z.array(z.object({
            method: z.enum(['get', 'post', 'put', 'delete']),
            path: z.string(),
            description: z.string(),
          })).describe('API endpoints to generate'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const moduleDir = path.join(ctx.workspacePath, 'packages/api/src/modules', input.name);
          await fs.mkdir(moduleDir, { recursive: true });

          // Router
          await fs.writeFile(path.join(moduleDir, `${input.name}.router.ts`), routerTemplate(input.name, input.endpoints), 'utf-8');
          // Schema
          await fs.writeFile(path.join(moduleDir, `${input.name}.schema.ts`), schemaTemplate(input.name), 'utf-8');

          return { content: [{ type: 'text', text: `Created API module: packages/api/src/modules/${input.name}/\n  - ${input.name}.router.ts\n  - ${input.name}.schema.ts\nEndpoints: ${input.endpoints.length}` }] };
        },
      },
      {
        name: 'generate_prisma_model',
        description: 'Generate a Prisma model definition and append to schema.prisma.',
        category: 'generator',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          name: z.string().describe('Model name in PascalCase'),
          fields: z.array(z.object({
            name: z.string(),
            type: z.string(),
            optional: z.boolean().optional(),
            unique: z.boolean().optional(),
            default: z.string().optional(),
          })).describe('Model fields'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const schemaPath = path.join(ctx.workspacePath, 'packages/database/prisma/schema.prisma');
          const model = prismaModelTemplate(input.name, input.fields);
          const existing = await fs.readFile(schemaPath, 'utf-8');
          if (existing.includes(`model ${input.name}`)) {
            return { content: [{ type: 'text', text: `Model ${input.name} already exists in schema.prisma` }], isError: true };
          }
          await fs.writeFile(schemaPath, existing + '\n' + model, 'utf-8');
          return { content: [{ type: 'text', text: `Added model ${input.name} to schema.prisma (${input.fields.length} fields)` }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('Code Generators plugin loaded');
  },
};

// ==================== Templates ====================

function screenTemplate(name: string): string {
  return `import { View, Text, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { TouchableOpacity } from 'react-native';

export default function ${name}Screen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={[styles.backBtn, { color: colors.text }]}>← Back</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>${name.replace(/([A-Z])/g, ' $1').trim()}</Text>
        <View style={{ width: 50 }} />
      </View>
      {/* Content */}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 60 : 40, paddingBottom: 16 },
  backBtn: { fontSize: 16, fontWeight: '500' },
  title: { fontSize: 18, fontWeight: '700' },
});
`;
}

function componentTemplate(name: string, withStyles: boolean): string {
  return `import { View, Text${withStyles ? ', StyleSheet' : ''} } from 'react-native';

interface ${name}Props {
  // Add props here
}

export function ${name}({}: ${name}Props) {
  return (
    <View${withStyles ? ' style={styles.container}' : ''}>
      <Text>${name}</Text>
    </View>
  );
}
${withStyles ? `
const styles = StyleSheet.create({
  container: {},
});` : ''}
`;
}

function hookTemplate(name: string): string {
  return `import { useState, useEffect } from 'react';

export function ${name}() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return { data, loading, error };
}
`;
}

function reduxSliceTemplate(name: string, fields: Array<{ name: string; type: string; default: string }>): string {
  const interfaceName = `${name.charAt(0).toUpperCase() + name.slice(1)}State`;
  const fieldDefs = fields.map(f => `  ${f.name}: ${f.type};`).join('\n');
  const defaults = fields.map(f => `  ${f.name}: ${f.default},`).join('\n');
  const reducers = fields.map(f => `    set${f.name.charAt(0).toUpperCase() + f.name.slice(1)}: (state, action: PayloadAction<${f.type}>) => {\n      state.${f.name} = action.payload;\n    },`).join('\n');

  return `import { createSlice, PayloadAction } from '@reduxjs/toolkit';

interface ${interfaceName} {
${fieldDefs}
}

const initialState: ${interfaceName} = {
${defaults}
};

const ${name}Slice = createSlice({
  name: '${name}',
  initialState,
  reducers: {
${reducers}
    reset: () => initialState,
  },
});

export const { ${fields.map(f => `set${f.name.charAt(0).toUpperCase() + f.name.slice(1)}`).join(', ')}, reset } = ${name}Slice.actions;
export default ${name}Slice.reducer;
`;
}

function reactQueryHookTemplate(name: string, method: string, endpoint: string, responseType?: string): string {
  const type = responseType || 'any';
  if (method === 'GET') {
    return `import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

export function ${name}(params?: any) {
  return useQuery({
    queryKey: ['${name}', params],
    queryFn: async (): Promise<${type}> => {
      const response = await api.get('${endpoint}', { params });
      return response.data.data;
    },
  });
}
`;
  }
  return `import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';

export function ${name}() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: any): Promise<${type}> => {
      const response = await api.${method.toLowerCase()}('${endpoint}', data);
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['${name}'] });
    },
  });
}
`;
}

function routerTemplate(name: string, endpoints: Array<{ method: string; path: string; description: string }>): string {
  const routes = endpoints.map(e => `
/**
 * @swagger
 * /${name}${e.path}:
 *   ${e.method}:
 *     tags: [${name.charAt(0).toUpperCase() + name.slice(1)}]
 *     summary: ${e.description}
 *     security:
 *       - bearerAuth: []
 */
router.${e.method}('${e.path}', authenticate, async (req: AuthRequest, res, next) => {
  try {
    // TODO: Implement ${e.description}
    sendSuccess(res, { message: '${e.description}' });
  } catch (error) {
    next(error);
  }
});`).join('\n');

  return `import { Router } from 'express';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { sendSuccess } from '../../utils/response';

const router = Router();
${routes}

export { router as ${name}Router };
`;
}

function schemaTemplate(name: string): string {
  return `import { z } from 'zod';

// Add validation schemas for ${name} module
export const create${name.charAt(0).toUpperCase() + name.slice(1)}Schema = z.object({
  body: z.object({
    // Add fields
  }),
});

export type Create${name.charAt(0).toUpperCase() + name.slice(1)}Input = z.infer<typeof create${name.charAt(0).toUpperCase() + name.slice(1)}Schema>['body'];
`;
}

function prismaModelTemplate(name: string, fields: Array<{ name: string; type: string; optional?: boolean; unique?: boolean; default?: string }>): string {
  const fieldLines = fields.map(f => {
    let line = `  ${f.name.padEnd(20)} ${f.type}`;
    if (f.optional) line += '?';
    if (f.unique) line += '     @unique';
    if (f.default) line += `     @default(${f.default})`;
    return line;
  }).join('\n');

  return `\nmodel ${name} {
  id        String   @id @default(cuid())
${fieldLines}
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  @@map("${name.replace(/([A-Z])/g, '_$1').toLowerCase().slice(1)}s")
}
`;
}
