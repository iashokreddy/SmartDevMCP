import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../types';

export interface EnterpriseProject {
  id: string;
  name: string;
  description: string;
  path: string;
  type: string;
  techStack: string[];
  status: 'active' | 'paused' | 'archived';
  // Per-project configuration
  codingStandards: Record<string, any>;
  deploymentPipelines: DeploymentPipeline[];
  roadmap: RoadmapItem[];
  technicalDebt: TechDebtItem[];
  history: ProjectHistoryEntry[];
  // Team
  team: TeamMember[];
  // Metadata
  createdAt: string;
  updatedAt: string;
  lastAccessed: string;
  metadata: Record<string, any>;
}

export interface DeploymentPipeline {
  id: string;
  name: string;
  environment: 'development' | 'staging' | 'production' | 'disaster-recovery';
  steps: string[];
  config: Record<string, any>;
}

export interface RoadmapItem {
  id: string;
  title: string;
  description: string;
  status: 'planned' | 'in-progress' | 'completed' | 'blocked';
  priority: 'low' | 'medium' | 'high' | 'critical';
  estimatedDays: number;
  dueDate?: string;
  completedAt?: string;
  tags: string[];
}

export interface TechDebtItem {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  area: string;
  createdAt: string;
  resolvedAt?: string;
  status: 'open' | 'in-progress' | 'resolved';
}

export interface ProjectHistoryEntry {
  id: string;
  timestamp: string;
  type: 'milestone' | 'deployment' | 'incident' | 'decision' | 'release';
  title: string;
  description: string;
  author?: string;
  metadata?: Record<string, any>;
}

export interface TeamMember {
  id: string;
  name: string;
  role: 'admin' | 'developer' | 'reviewer' | 'viewer';
  email?: string;
  joinedAt: string;
}

export class ProjectRegistry {
  private projects = new Map<string, EnterpriseProject>();
  private activeProjectId: string | null = null;
  private storagePath: string;
  private logger: Logger;

  constructor(storagePath: string, logger: Logger) {
    this.storagePath = path.join(storagePath, '.smartdev', 'enterprise');
    this.logger = logger;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.storagePath, { recursive: true });
    const registryPath = path.join(this.storagePath, 'projects.json');
    try {
      const data = await fs.readFile(registryPath, 'utf-8');
      const registry = JSON.parse(data);
      for (const project of registry.projects || []) {
        this.projects.set(project.id, project);
      }
      this.activeProjectId = registry.activeProjectId || null;
      this.logger.info(`Enterprise registry loaded: ${this.projects.size} projects`);
    } catch {
      this.logger.info('New enterprise registry, starting fresh');
    }
  }

  async createProject(input: {
    id: string;
    name: string;
    description?: string;
    path: string;
    type?: string;
    techStack?: string[];
  }): Promise<EnterpriseProject> {
    const project: EnterpriseProject = {
      id: input.id,
      name: input.name,
      description: input.description || '',
      path: input.path,
      type: input.type || 'unknown',
      techStack: input.techStack || [],
      status: 'active',
      codingStandards: {},
      deploymentPipelines: [],
      roadmap: [],
      technicalDebt: [],
      history: [],
      team: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastAccessed: new Date().toISOString(),
      metadata: {},
    };
    this.projects.set(project.id, project);
    if (!this.activeProjectId) this.activeProjectId = project.id;
    await this.persist();
    this.logger.info(`Enterprise project created: ${project.name}`);
    return project;
  }

  async switchProject(id: string): Promise<EnterpriseProject> {
    const project = this.projects.get(id);
    if (!project) throw new Error(`Project "${id}" not found`);
    this.activeProjectId = id;
    project.lastAccessed = new Date().toISOString();
    await this.persist();
    return project;
  }

  getActiveProject(): EnterpriseProject | null {
    if (!this.activeProjectId) return null;
    return this.projects.get(this.activeProjectId) || null;
  }

  listProjects(): EnterpriseProject[] {
    return Array.from(this.projects.values());
  }

  getProject(id: string): EnterpriseProject | undefined {
    return this.projects.get(id);
  }

  async updateProject(id: string, updates: Partial<EnterpriseProject>): Promise<EnterpriseProject> {
    const project = this.projects.get(id);
    if (!project) throw new Error(`Project "${id}" not found`);
    Object.assign(project, updates, { updatedAt: new Date().toISOString() });
    await this.persist();
    return project;
  }

  async addRoadmapItem(projectId: string, item: Omit<RoadmapItem, 'id'>): Promise<RoadmapItem> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    const roadmapItem: RoadmapItem = { ...item, id: `rm-${Date.now()}` };
    project.roadmap.push(roadmapItem);
    project.updatedAt = new Date().toISOString();
    await this.persist();
    return roadmapItem;
  }

  async addTechDebt(projectId: string, item: Omit<TechDebtItem, 'id' | 'createdAt'>): Promise<TechDebtItem> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    const debtItem: TechDebtItem = { ...item, id: `td-${Date.now()}`, createdAt: new Date().toISOString() };
    project.technicalDebt.push(debtItem);
    project.updatedAt = new Date().toISOString();
    await this.persist();
    return debtItem;
  }

  async addHistoryEntry(projectId: string, entry: Omit<ProjectHistoryEntry, 'id' | 'timestamp'>): Promise<void> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    project.history.unshift({ ...entry, id: `h-${Date.now()}`, timestamp: new Date().toISOString() });
    if (project.history.length > 200) project.history = project.history.slice(0, 200);
    project.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async addTeamMember(projectId: string, member: Omit<TeamMember, 'joinedAt'>): Promise<TeamMember> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    const tm: TeamMember = { ...member, joinedAt: new Date().toISOString() };
    project.team.push(tm);
    await this.persist();
    return tm;
  }

  async setCodingStandards(projectId: string, standards: Record<string, any>): Promise<void> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    project.codingStandards = standards;
    project.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async addDeploymentPipeline(projectId: string, pipeline: Omit<DeploymentPipeline, 'id'>): Promise<DeploymentPipeline> {
    const project = this.projects.get(projectId);
    if (!project) throw new Error(`Project "${projectId}" not found`);
    const p: DeploymentPipeline = { ...pipeline, id: `pipe-${Date.now()}` };
    project.deploymentPipelines.push(p);
    project.updatedAt = new Date().toISOString();
    await this.persist();
    return p;
  }

  private async persist(): Promise<void> {
    const registryPath = path.join(this.storagePath, 'projects.json');
    await fs.writeFile(registryPath, JSON.stringify({
      activeProjectId: this.activeProjectId,
      projects: Array.from(this.projects.values()),
      updatedAt: new Date().toISOString(),
    }, null, 2));
  }
}
