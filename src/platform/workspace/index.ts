import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../types';

export interface WorkspaceProject {
  id: string;
  name: string;
  path: string;
  type: ProjectType;
  techStack: string[];
  registeredAt: string;
  lastAccessed: string;
  metadata: Record<string, any>;
}

export type ProjectType =
  | 'react-native-expo'
  | 'express-api'
  | 'next-js'
  | 'turborepo-monorepo'
  | 'prisma-database'
  | 'docker-compose'
  | 'unknown';

export class WorkspaceManager {
  private projects = new Map<string, WorkspaceProject>();
  private activeProjectId: string | null = null;
  private storagePath: string;
  private logger: Logger;

  constructor(storagePath: string, logger: Logger) {
    this.storagePath = path.join(storagePath, '.smartdev');
    this.logger = logger;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.storagePath, { recursive: true });
    const registryPath = path.join(this.storagePath, 'workspace.json');
    try {
      const data = await fs.readFile(registryPath, 'utf-8');
      const registry = JSON.parse(data);
      for (const project of registry.projects || []) {
        this.projects.set(project.id, project);
      }
      this.activeProjectId = registry.activeProjectId || null;
      this.logger.info(`Workspace loaded: ${this.projects.size} projects`);
    } catch {
      this.logger.info('No existing workspace found, starting fresh');
    }
  }

  async registerProject(projectPath: string, name?: string): Promise<WorkspaceProject> {
    const type = await this.detectProjectType(projectPath);
    const techStack = await this.detectTechStack(projectPath);
    const id = name || path.basename(projectPath);

    const project: WorkspaceProject = {
      id,
      name: name || id,
      path: projectPath,
      type,
      techStack,
      registeredAt: new Date().toISOString(),
      lastAccessed: new Date().toISOString(),
      metadata: {},
    };

    this.projects.set(id, project);
    await this.persist();
    this.logger.info(`Project registered: ${id} (${type})`, { techStack });
    return project;
  }

  async switchProject(id: string): Promise<WorkspaceProject> {
    const project = this.projects.get(id);
    if (!project) throw new Error(`Project "${id}" not found`);
    this.activeProjectId = id;
    project.lastAccessed = new Date().toISOString();
    await this.persist();
    this.logger.info(`Switched to project: ${id}`);
    return project;
  }

  getActiveProject(): WorkspaceProject | null {
    if (!this.activeProjectId) return null;
    return this.projects.get(this.activeProjectId) || null;
  }

  listProjects(): WorkspaceProject[] {
    return Array.from(this.projects.values());
  }

  async removeProject(id: string): Promise<void> {
    this.projects.delete(id);
    if (this.activeProjectId === id) this.activeProjectId = null;
    await this.persist();
  }

  async detectProjectType(projectPath: string): Promise<ProjectType> {
    const exists = async (f: string) => { try { await fs.access(path.join(projectPath, f)); return true; } catch { return false; } };

    if (await exists('turbo.json')) return 'turborepo-monorepo';
    if (await exists('app.json') && await exists('package.json')) {
      const pkg = JSON.parse(await fs.readFile(path.join(projectPath, 'package.json'), 'utf-8'));
      if (pkg.dependencies?.expo) return 'react-native-expo';
    }
    if (await exists('prisma/schema.prisma')) return 'prisma-database';
    if (await exists('docker-compose.yml')) return 'docker-compose';
    if (await exists('next.config.js') || await exists('next.config.ts')) return 'next-js';
    if (await exists('package.json')) {
      const pkg = JSON.parse(await fs.readFile(path.join(projectPath, 'package.json'), 'utf-8'));
      if (pkg.dependencies?.express) return 'express-api';
    }
    return 'unknown';
  }

  private async detectTechStack(projectPath: string): Promise<string[]> {
    const stack: string[] = [];
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(projectPath, 'package.json'), 'utf-8'));
      const all = { ...pkg.dependencies, ...pkg.devDependencies };
      if (all.expo) stack.push('Expo');
      if (all['react-native']) stack.push('React Native');
      if (all.express) stack.push('Express');
      if (all['@prisma/client'] || all.prisma) stack.push('Prisma');
      if (all['socket.io']) stack.push('Socket.IO');
      if (all['firebase-admin']) stack.push('Firebase');
      if (all.typescript) stack.push('TypeScript');
      if (all.tailwindcss || all.nativewind) stack.push('Tailwind/NativeWind');
      if (all['@reduxjs/toolkit']) stack.push('Redux Toolkit');
      if (all['@tanstack/react-query']) stack.push('React Query');
    } catch { /* no package.json */ }
    return stack;
  }

  private async persist(): Promise<void> {
    const data = { activeProjectId: this.activeProjectId, projects: Array.from(this.projects.values()) };
    await fs.writeFile(path.join(this.storagePath, 'workspace.json'), JSON.stringify(data, null, 2), 'utf-8');
  }
}
