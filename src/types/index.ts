import { z } from 'zod';

// ==================== Plugin System ====================

export interface MCPPlugin {
  name: string;
  version: string;
  description: string;
  author?: string;
  capabilities: PluginCapabilities;
  dependencies?: string[];
  initialize(context: PluginContext): Promise<void>;
  shutdown?(): Promise<void>;
}

export interface PluginCapabilities {
  tools?: ToolDefinition[];
  resources?: ResourceDefinition[];
  prompts?: PromptDefinition[];
}

export interface PluginContext {
  logger: Logger;
  config: MCPConfig;
  registry: ToolRegistry;
  workspacePath: string;
}

// ==================== Tool System ====================

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodType<any>;
  handler: ToolHandler;
  category?: string;
  permissions?: Permission[];
}

export type ToolHandler = (input: any, context: ExecutionContext) => Promise<ToolResult>;

export interface ToolResult {
  content: Array<{ type: 'text' | 'image' | 'resource'; text?: string; data?: string; mimeType?: string }>;
  isError?: boolean;
}

export interface ExecutionContext {
  requestId: string;
  userId?: string;
  role?: UserRole;
  logger: Logger;
  workspacePath: string;
}

// ==================== Resource System ====================

export interface ResourceDefinition {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
  handler: ResourceHandler;
}

export type ResourceHandler = (uri: string, context: ExecutionContext) => Promise<ResourceResult>;

export interface ResourceResult {
  contents: Array<{ uri: string; mimeType?: string; text?: string; blob?: string }>;
}

// ==================== Prompt System ====================

export interface PromptDefinition {
  name: string;
  description?: string;
  arguments?: PromptArgument[];
  handler: PromptHandler;
}

export interface PromptArgument {
  name: string;
  description?: string;
  required?: boolean;
}

export type PromptHandler = (args: Record<string, string>, context: ExecutionContext) => Promise<PromptResult>;

export interface PromptResult {
  messages: Array<{ role: 'user' | 'assistant'; content: { type: 'text'; text: string } }>;
}

// ==================== Tool Registry ====================

export interface ToolRegistry {
  register(tool: ToolDefinition): void;
  unregister(name: string): void;
  get(name: string): ToolDefinition | undefined;
  list(): ToolDefinition[];
  listByCategory(category: string): ToolDefinition[];
  has(name: string): boolean;
}

// ==================== Auth & Permissions ====================

export type UserRole = 'admin' | 'developer' | 'viewer' | 'ci';

export type Permission =
  | 'filesystem:read'
  | 'filesystem:write'
  | 'terminal:execute'
  | 'database:read'
  | 'database:write'
  | 'docker:manage'
  | 'github:read'
  | 'github:write'
  | 'deploy:execute'
  | '*';

export interface AuthContext {
  userId: string;
  role: UserRole;
  permissions: Permission[];
}

// ==================== Configuration ====================

export type PluginProfile =
  | 'minimal'       // filesystem, terminal
  | 'developer'     // + github, docker, postgresql, playwright, code-generators
  | 'devops'        // + cloud-platform, devsecops, quality-deploy, production-ops
  | 'enterprise'    // + enterprise, marketplace, enterprise-testing, platform, autonomous
  | 'merepath'      // all MerePath domain plugins + enterprise
  | 'security'      // devsecops, doctor, platform
  | 'testing'       // enterprise-testing, playwright, quality-deploy
  | 'all';          // every plugin (default)

export interface MCPConfig {
  port: number;
  transport: 'stdio' | 'http';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  authEnabled: boolean;
  authSecret: string;
  workspacePath: string;
  maxPlugins: number;
  env: string;
  /** Explicit plugin allow-list. Overrides profile. */
  enabledPlugins?: string[];
  /** Named profile — preset group of plugins. Default: 'all' */
  profile?: PluginProfile;
}

// ==================== Logging ====================

export interface Logger {
  debug(message: string, meta?: Record<string, any>): void;
  info(message: string, meta?: Record<string, any>): void;
  warn(message: string, meta?: Record<string, any>): void;
  error(message: string, meta?: Record<string, any>): void;
}

// ==================== Events ====================

export interface MCPEvent {
  type: string;
  timestamp: number;
  data?: any;
}

export type EventHandler = (event: MCPEvent) => void;
