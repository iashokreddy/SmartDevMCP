/**
 * SmartDev MCP TypeScript SDK v5.0
 * Enterprise AI Software Engineering Platform
 *
 * Usage:
 *   import { SmartDevClient } from '@smartdev/sdk';
 *   const client = new SmartDevClient({ endpoint: 'http://localhost:3100' });
 *   const result = await client.callTool('memory_remember', { key: 'arch', content: '...', category: 'architecture' });
 */

// ==================== Types ====================

export interface SmartDevConfig {
  /** MCP server HTTP endpoint (default: http://localhost:3100) */
  endpoint?: string;
  /** Request timeout in milliseconds (default: 30000) */
  timeout?: number;
  /** API key if authentication is configured */
  apiKey?: string;
  /** Default workspace/project path */
  workspace?: string;
}

export interface ToolResult {
  content: Array<{ type: 'text' | 'image'; text?: string; data?: string; mimeType?: string }>;
  isError?: boolean;
}

export interface ToolInfo {
  name: string;
  description: string;
  category: string;
  inputSchema: Record<string, any>;
}

export interface ServerInfo {
  name: string;
  version: string;
  plugins: number;
  tools: number;
  uptime: number;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  path: string;
  type: string;
  techStack: string[];
  status: string;
}

export interface MemoryEntry {
  key: string;
  category: string;
  content: string;
  updatedAt: string;
}

// ==================== SmartDev Client ====================

export class SmartDevClient {
  private endpoint: string;
  private timeout: number;
  private apiKey?: string;
  private workspace?: string;

  constructor(config: SmartDevConfig = {}) {
    this.endpoint = (config.endpoint || 'http://localhost:3100').replace(/\/$/, '');
    this.timeout = config.timeout || 30000;
    this.apiKey = config.apiKey;
    this.workspace = config.workspace;
  }

  private async request<T>(path: string, body?: any): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;

    try {
      const response = await fetch(`${this.endpoint}${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text();
        throw new SmartDevError(`HTTP ${response.status}: ${text}`, response.status);
      }

      return response.json() as Promise<T>;
    } catch (err: any) {
      if (err.name === 'AbortError') throw new SmartDevError('Request timed out', 408);
      if (err instanceof SmartDevError) throw err;
      throw new SmartDevError(`Connection failed: ${err.message}`, 0);
    } finally {
      clearTimeout(timer);
    }
  }

  // ==================== Core Methods ====================

  /**
   * Call any SmartDev MCP tool by name.
   */
  async callTool(toolName: string, args: Record<string, any> = {}): Promise<ToolResult> {
    return this.request<ToolResult>('/tools/call', { name: toolName, arguments: args });
  }

  /**
   * List all available tools.
   */
  async listTools(): Promise<ToolInfo[]> {
    return this.request<ToolInfo[]>('/tools');
  }

  /**
   * Get server information.
   */
  async getServerInfo(): Promise<ServerInfo> {
    return this.request<ServerInfo>('/info');
  }

  /**
   * Health check.
   */
  async health(): Promise<{ status: string; uptime: number }> {
    return this.request('/health');
  }

  // ==================== Workspace ====================

  /** Register a project in the workspace. */
  async registerProject(projectPath: string, name?: string): Promise<WorkspaceProject> {
    const result = await this.callTool('workspace_register', { path: projectPath, name });
    return this.parseResult<WorkspaceProject>(result);
  }

  /** Switch active project. */
  async switchProject(id: string): Promise<void> {
    await this.callTool('workspace_switch', { id });
  }

  /** List all workspace projects. */
  async listProjects(): Promise<string> {
    const result = await this.callTool('workspace_list', {});
    return result.content[0]?.text || '';
  }

  // ==================== AI Memory ====================

  /** Store information in AI memory. */
  async remember(key: string, content: string, category: string, tags?: string[]): Promise<void> {
    await this.callTool('memory_remember', { key, content, category, tags });
  }

  /** Recall information from AI memory. */
  async recall(query: string, category?: string): Promise<string> {
    const result = await this.callTool('memory_recall', { query, category });
    return result.content[0]?.text || '';
  }

  /** Get summary of all memories. */
  async memorySummary(): Promise<string> {
    const result = await this.callTool('memory_summary', {});
    return result.content[0]?.text || '';
  }

  // ==================== Filesystem ====================

  /** Read a file. */
  async readFile(filePath: string): Promise<string> {
    const result = await this.callTool('fs_read_file', { path: filePath });
    return result.content[0]?.text || '';
  }

  /** Write a file. */
  async writeFile(filePath: string, content: string): Promise<void> {
    await this.callTool('fs_write_file', { path: filePath, content });
  }

  /** List directory contents. */
  async listDirectory(dirPath: string): Promise<string> {
    const result = await this.callTool('fs_list_directory', { path: dirPath });
    return result.content[0]?.text || '';
  }

  /** Search files by pattern. */
  async searchFiles(directory: string, pattern: string): Promise<string> {
    const result = await this.callTool('fs_search_files', { directory, pattern });
    return result.content[0]?.text || '';
  }

  // ==================== Terminal ====================

  /** Execute a terminal command (be careful with destructive commands). */
  async execute(command: string, cwd?: string): Promise<string> {
    const result = await this.callTool('terminal_execute', { command, cwd });
    return result.content[0]?.text || '';
  }

  /** Run npm command. */
  async npm(args: string, cwd?: string): Promise<string> {
    const result = await this.callTool('terminal_npm', { args, cwd });
    return result.content[0]?.text || '';
  }

  // ==================== Enterprise ====================

  /** Create an enterprise project. */
  async createEnterpriseProject(input: {
    id: string; name: string; description?: string;
    path: string; type?: string; techStack?: string[];
  }): Promise<string> {
    const result = await this.callTool('enterprise_project_create', input);
    return result.content[0]?.text || '';
  }

  /** Add a roadmap item. */
  async addRoadmapItem(item: {
    projectId?: string; title: string; description?: string;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    estimatedDays?: number;
  }): Promise<string> {
    const result = await this.callTool('enterprise_roadmap_add', item);
    return result.content[0]?.text || '';
  }

  /** Track technical debt. */
  async trackDebt(item: {
    title: string; description?: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    area?: string;
  }): Promise<string> {
    const result = await this.callTool('enterprise_debt_add', item);
    return result.content[0]?.text || '';
  }

  /** Create an approval request. */
  async createApproval(input: {
    type: string; title: string; description: string;
    requestedBy: string; reviewers: string[];
  }): Promise<string> {
    const result = await this.callTool('enterprise_approval_create', input);
    return result.content[0]?.text || '';
  }

  /** Create an ADR (Architecture Decision Record). */
  async createADR(input: {
    title: string; context: string; decision: string;
    consequences: string; author: string;
  }): Promise<string> {
    const result = await this.callTool('enterprise_adr_create', input);
    return result.content[0]?.text || '';
  }

  // ==================== Security ====================

  /** Scan for security vulnerabilities in dependencies. */
  async securityScan(): Promise<string> {
    const result = await this.callTool('security_dependency_scan', {});
    return result.content[0]?.text || '';
  }

  /** Scan for hardcoded secrets. */
  async secretScan(): Promise<string> {
    const result = await this.callTool('security_secret_scan', {});
    return result.content[0]?.text || '';
  }

  /** Run OWASP compliance check. */
  async owaspCheck(): Promise<string> {
    const result = await this.callTool('security_owasp_check', {});
    return result.content[0]?.text || '';
  }

  // ==================== Doctor ====================

  /** Run SmartDev Doctor health check. */
  async runDoctor(): Promise<string> {
    const result = await this.callTool('doctor_run_full', {});
    return result.content[0]?.text || '';
  }

  /** Check TypeScript compilation. */
  async checkTypeScript(packageName?: string): Promise<string> {
    const result = await this.callTool('doctor_typescript', { package: packageName });
    return result.content[0]?.text || '';
  }

  // ==================== Agent ====================

  /** Create an execution plan. */
  async createPlan(type: string, params?: Record<string, string>): Promise<string> {
    const result = await this.callTool('agent_plan', { type, params });
    return result.content[0]?.text || '';
  }

  /** Run quality gates. */
  async qualityCheck(): Promise<string> {
    const result = await this.callTool('agent_quality_check', {});
    return result.content[0]?.text || '';
  }

  // ==================== Business Intelligence ====================

  /** Get business metrics dashboard. */
  async businessDashboard(): Promise<string> {
    const result = await this.callTool('enterprise_bi_business', {});
    return result.content[0]?.text || '';
  }

  /** Get development velocity dashboard. */
  async velocityDashboard(): Promise<string> {
    const result = await this.callTool('enterprise_bi_velocity', {});
    return result.content[0]?.text || '';
  }

  // ==================== Helpers ====================

  private parseResult<T>(result: ToolResult): T {
    const text = result.content[0]?.text || '{}';
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }
}

// ==================== Convenience Functions ====================

let _defaultClient: SmartDevClient | null = null;

/**
 * Get the default SmartDev client (auto-configured from environment).
 */
export function getClient(config?: SmartDevConfig): SmartDevClient {
  if (!_defaultClient || config) {
    _defaultClient = new SmartDevClient({
      endpoint: process.env.SMARTDEV_ENDPOINT || config?.endpoint || 'http://localhost:3100',
      apiKey: process.env.SMARTDEV_API_KEY || config?.apiKey,
      workspace: process.env.SMARTDEV_WORKSPACE || config?.workspace,
      ...config,
    });
  }
  return _defaultClient;
}

// ==================== Error Types ====================

export class SmartDevError extends Error {
  constructor(message: string, public statusCode: number) {
    super(message);
    this.name = 'SmartDevError';
  }
}

// ==================== Version ====================

export const VERSION = '5.0.0';
export const SDK_NAME = 'SmartDev MCP TypeScript SDK';
