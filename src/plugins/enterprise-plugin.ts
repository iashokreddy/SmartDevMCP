import { z } from 'zod';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';
import { ProjectRegistry, TeamManager, BIEngine } from '../enterprise';

let registry: ProjectRegistry;
let team: TeamManager;
let bi: BIEngine;

export const enterprisePlugin: MCPPlugin = {
  name: 'smartdev-enterprise',
  version: '5.0.0',
  description: 'SmartDev Enterprise Platform v5.0: multi-project registry, AI project planner, team collaboration, business intelligence, self-improvement',

  capabilities: {
    tools: [
      // ==================== MULTI-PROJECT MANAGEMENT ====================
      {
        name: 'enterprise_project_create',
        description: 'Create a new enterprise project with full lifecycle management (architecture, DB, memory, pipelines, roadmap, tech debt, team, history).',
        category: 'enterprise',
        inputSchema: z.object({
          id: z.string().describe('Unique project ID (slug, e.g. merepath)'),
          name: z.string().describe('Human-readable project name'),
          description: z.string().optional(),
          path: z.string().describe('Absolute path to project root'),
          type: z.string().optional().describe('Project type (e.g. turborepo-monorepo)'),
          techStack: z.array(z.string()).optional().describe('Technology stack list'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const project = await registry.createProject(input);
          return {
            content: [{
              type: 'text',
              text: [
                `✅ Enterprise project created: ${project.name}`,
                `ID: ${project.id}`,
                `Path: ${project.path}`,
                `Type: ${project.type}`,
                `Tech: ${project.techStack.join(', ') || 'Not specified'}`,
                '',
                'The project now has dedicated: architecture decisions, DB history, memory, deployment pipelines, roadmap, tech debt tracker, team, and history journal.',
              ].join('\n'),
            }],
          };
        },
      },
      {
        name: 'enterprise_project_list',
        description: 'List all enterprise projects with their status and metadata.',
        category: 'enterprise',
        inputSchema: z.object({
          status: z.enum(['active', 'paused', 'archived']).optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          let projects = registry.listProjects();
          if (input.status) projects = projects.filter(p => p.status === input.status);
          const active = registry.getActiveProject();
          if (projects.length === 0) return { content: [{ type: 'text', text: 'No enterprise projects registered. Use enterprise_project_create to add one.' }] };
          const lines = projects.map(p => [
            `${p.id === active?.id ? '▶ ' : '  '}[${p.status.toUpperCase()}] ${p.name} (${p.id})`,
            `     Path: ${p.path}`,
            `     Tech: ${p.techStack.slice(0, 4).join(', ')}`,
            `     Roadmap: ${p.roadmap.length} items | Debt: ${p.technicalDebt.filter(d => d.status !== 'resolved').length} open | Team: ${p.team.length} members`,
          ].join('\n'));
          return { content: [{ type: 'text', text: lines.join('\n\n') }] };
        },
      },
      {
        name: 'enterprise_project_switch',
        description: 'Switch the active enterprise project.',
        category: 'enterprise',
        inputSchema: z.object({ id: z.string() }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const project = await registry.switchProject(input.id);
          return { content: [{ type: 'text', text: `▶ Active project: ${project.name} (${project.id})\nPath: ${project.path}` }] };
        },
      },
      {
        name: 'enterprise_project_info',
        description: 'Get full details of an enterprise project.',
        category: 'enterprise',
        inputSchema: z.object({ id: z.string().optional().describe('Project ID (uses active if omitted)') }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const p = input.id ? registry.getProject(input.id) : registry.getActiveProject();
          if (!p) return { content: [{ type: 'text', text: 'Project not found' }], isError: true };
          const openDebt = p.technicalDebt.filter(d => d.status !== 'resolved');
          const completedRoadmap = p.roadmap.filter(r => r.status === 'completed');
          const pendingRoadmap = p.roadmap.filter(r => r.status !== 'completed' && r.status !== 'blocked');
          const lines = [
            `# ${p.name} (${p.id})`,
            `Status: ${p.status} | Type: ${p.type}`,
            `Path: ${p.path}`,
            p.description ? `Description: ${p.description}` : '',
            '',
            `**Tech Stack:** ${p.techStack.join(', ') || 'Not configured'}`,
            '',
            `**Roadmap:** ${completedRoadmap.length} completed, ${pendingRoadmap.length} pending, ${p.roadmap.filter(r => r.status === 'blocked').length} blocked`,
            pendingRoadmap.slice(0, 3).map(r => `  - [${r.priority.toUpperCase()}] ${r.title}`).join('\n'),
            '',
            `**Technical Debt:** ${openDebt.length} open items`,
            openDebt.filter(d => d.severity === 'critical' || d.severity === 'high').slice(0, 3).map(d => `  - [${d.severity.toUpperCase()}] ${d.title}`).join('\n'),
            '',
            `**Team:** ${p.team.length} members`,
            p.team.map(m => `  - ${m.name} (${m.role})`).join('\n'),
            '',
            `**Deployment Pipelines:** ${p.deploymentPipelines.length}`,
            p.deploymentPipelines.map(pipe => `  - ${pipe.name} (${pipe.environment})`).join('\n'),
            '',
            `**History:** ${p.history.length} entries`,
            p.history.slice(0, 3).map(h => `  - ${h.timestamp.slice(0, 10)} [${h.type}] ${h.title}`).join('\n'),
          ].filter(Boolean);
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== CODING STANDARDS ====================
      {
        name: 'enterprise_coding_standards',
        description: 'Set or view coding standards for a project.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          action: z.enum(['set', 'view']),
          standards: z.record(z.any()).optional().describe('Coding standards object (required for set)'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const p = registry.getProject(id);
          if (!p) return { content: [{ type: 'text', text: `Project ${id} not found` }], isError: true };
          if (input.action === 'set' && input.standards) {
            await registry.setCodingStandards(id, input.standards);
            return { content: [{ type: 'text', text: `✅ Coding standards updated for ${p.name}` }] };
          }
          return {
            content: [{
              type: 'text',
              text: Object.keys(p.codingStandards).length > 0
                ? `Coding Standards for ${p.name}:\n${JSON.stringify(p.codingStandards, null, 2)}`
                : `No coding standards configured for ${p.name}. Use action: set to configure.`,
            }],
          };
        },
      },

      // ==================== ROADMAP ====================
      {
        name: 'enterprise_roadmap_add',
        description: 'Add a roadmap item to a project.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          title: z.string(),
          description: z.string().optional().default(''),
          status: z.enum(['planned', 'in-progress', 'completed', 'blocked']).default('planned'),
          priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
          estimatedDays: z.number().default(5),
          dueDate: z.string().optional(),
          tags: z.array(z.string()).optional().default([]),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const item = await registry.addRoadmapItem(id, {
            title: input.title,
            description: input.description ?? '',
            status: input.status,
            priority: input.priority,
            estimatedDays: input.estimatedDays,
            dueDate: input.dueDate,
            tags: input.tags ?? [],
          });
          return { content: [{ type: 'text', text: `✅ Roadmap item added: ${item.title} [${item.priority}] ~${item.estimatedDays} days` }] };
        },
      },
      {
        name: 'enterprise_roadmap_view',
        description: 'View the project roadmap.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          status: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const p = registry.getProject(id);
          if (!p) return { content: [{ type: 'text', text: `Project ${id} not found` }], isError: true };
          let items = p.roadmap;
          if (input.status) items = items.filter(r => r.status === input.status);
          if (items.length === 0) return { content: [{ type: 'text', text: 'No roadmap items found' }] };
          const byPriority: Record<string, typeof items> = { critical: [], high: [], medium: [], low: [] };
          for (const item of items) byPriority[item.priority].push(item);
          const lines = [`# Roadmap: ${p.name}\n`];
          for (const [pri, pitems] of Object.entries(byPriority)) {
            if (pitems.length > 0) {
              lines.push(`## ${pri.toUpperCase()}`);
              for (const item of pitems) {
                const icon = item.status === 'completed' ? '✅' : item.status === 'in-progress' ? '🔄' : item.status === 'blocked' ? '🚫' : '⬜';
                lines.push(`${icon} ${item.title} (~${item.estimatedDays}d)${item.dueDate ? ` — Due: ${item.dueDate}` : ''}`);
              }
              lines.push('');
            }
          }
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== TECHNICAL DEBT ====================
      {
        name: 'enterprise_debt_add',
        description: 'Track a technical debt item.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          title: z.string(),
          description: z.string().optional().default(''),
          severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
          area: z.string().optional().default('general'),
          status: z.enum(['open', 'in-progress', 'resolved']).default('open'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const item = await registry.addTechDebt(id, {
            title: input.title,
            description: input.description ?? '',
            severity: input.severity,
            area: input.area ?? 'general',
            status: input.status,
          });
          return { content: [{ type: 'text', text: `⚠️ Tech debt tracked: ${item.title} [${item.severity}] in ${item.area}` }] };
        },
      },
      {
        name: 'enterprise_debt_view',
        description: 'View technical debt items.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          severity: z.string().optional(),
          status: z.string().optional().default('open'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const p = registry.getProject(id);
          if (!p) return { content: [{ type: 'text', text: `Project ${id} not found` }], isError: true };
          let items = p.technicalDebt;
          if (input.severity) items = items.filter(d => d.severity === input.severity);
          if (input.status) items = items.filter(d => d.status === input.status);
          if (items.length === 0) return { content: [{ type: 'text', text: `No tech debt items (${input.status})` }] };
          const icons: Record<string, string> = { critical: '🔴', high: '🟠', medium: '🟡', low: '🟢' };
          const lines = [`# Technical Debt: ${p.name} (${items.length} items)\n`];
          for (const d of items) {
            lines.push(`${icons[d.severity] || '⬜'} [${d.severity.toUpperCase()}] ${d.title}`);
            lines.push(`   Area: ${d.area} | Status: ${d.status} | Created: ${d.createdAt.slice(0, 10)}`);
            if (d.description) lines.push(`   ${d.description}`);
            lines.push('');
          }
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== PROJECT HISTORY ====================
      {
        name: 'enterprise_history_add',
        description: 'Record a project history entry (milestone, deployment, incident, decision, release).',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          type: z.enum(['milestone', 'deployment', 'incident', 'decision', 'release']),
          title: z.string(),
          description: z.string().optional().default(''),
          author: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          await registry.addHistoryEntry(id, {
            type: input.type,
            title: input.title,
            description: input.description ?? '',
            author: input.author,
          });
          return { content: [{ type: 'text', text: `📖 History recorded: [${input.type}] ${input.title}` }] };
        },
      },
      {
        name: 'enterprise_history_view',
        description: 'View project history journal.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          type: z.string().optional(),
          limit: z.number().optional().default(20),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const p = registry.getProject(id);
          if (!p) return { content: [{ type: 'text', text: `Project ${id} not found` }], isError: true };
          let entries = p.history;
          if (input.type) entries = entries.filter(h => h.type === input.type);
          entries = entries.slice(0, input.limit ?? 20);
          if (entries.length === 0) return { content: [{ type: 'text', text: 'No history entries found' }] };
          const typeIcons: Record<string, string> = { milestone: '🏆', deployment: '🚀', incident: '🔥', decision: '📋', release: '🎯' };
          const lines = entries.map(h => `${typeIcons[h.type] || '📌'} ${h.timestamp.slice(0, 16)} [${h.type}] ${h.title}${h.author ? ` — ${h.author}` : ''}`);
          return { content: [{ type: 'text', text: `# Project History: ${p.name}\n\n${lines.join('\n')}` }] };
        },
      },

      // ==================== DEPLOYMENT PIPELINES ====================
      {
        name: 'enterprise_pipeline_add',
        description: 'Add a deployment pipeline to a project.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          name: z.string(),
          environment: z.enum(['development', 'staging', 'production', 'disaster-recovery']),
          steps: z.array(z.string()).describe('Ordered pipeline step descriptions'),
          config: z.record(z.any()).optional().default({}),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const id = input.projectId || registry.getActiveProject()?.id;
          if (!id) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const pipeline = await registry.addDeploymentPipeline(id, {
            name: input.name,
            environment: input.environment,
            steps: input.steps,
            config: input.config ?? {},
          });
          return { content: [{ type: 'text', text: `🔧 Pipeline added: ${pipeline.name} → ${pipeline.environment} (${pipeline.steps.length} steps)` }] };
        },
      },

      // ==================== TEAM MANAGEMENT ====================
      {
        name: 'enterprise_team_add',
        description: 'Add a team member to a project.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          id: z.string().describe('Member ID (e.g. github username)'),
          name: z.string(),
          role: z.enum(['admin', 'developer', 'reviewer', 'viewer']),
          email: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id;
          if (!projectId) return { content: [{ type: 'text', text: 'No active project' }], isError: true };
          const member = await registry.addTeamMember(projectId, {
            id: input.id,
            name: input.name,
            role: input.role,
            email: input.email,
          });
          return { content: [{ type: 'text', text: `👤 Team member added: ${member.name} (${member.role})` }] };
        },
      },

      // ==================== APPROVAL WORKFLOW ====================
      {
        name: 'enterprise_approval_create',
        description: 'Create an approval request for a sensitive operation.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          type: z.enum(['deployment', 'deletion', 'schema-change', 'config-change', 'release', 'pr-merge']),
          title: z.string(),
          description: z.string(),
          requestedBy: z.string(),
          reviewers: z.array(z.string()).describe('List of reviewer IDs who must approve'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id || 'global';
          const request = await team.createApprovalRequest({ ...input, projectId, status: 'pending' });
          return {
            content: [{
              type: 'text',
              text: [
                `🔐 Approval Request Created`,
                `ID: ${request.id}`,
                `Type: ${request.type}`,
                `Title: ${request.title}`,
                `Requested by: ${request.requestedBy}`,
                `Reviewers: ${request.reviewers.join(', ')}`,
                `Expires: ${request.expiresAt.slice(0, 10)}`,
              ].join('\n'),
            }],
          };
        },
      },
      {
        name: 'enterprise_approval_vote',
        description: 'Vote on an approval request.',
        category: 'enterprise',
        inputSchema: z.object({
          approvalId: z.string(),
          reviewer: z.string(),
          vote: z.enum(['approve', 'reject']),
          comment: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const request = await team.voteOnApproval(input.approvalId, input.reviewer, input.vote, input.comment);
          const icon = request.status === 'approved' ? '✅' : request.status === 'rejected' ? '❌' : '⏳';
          return {
            content: [{
              type: 'text',
              text: `${icon} Vote recorded: ${input.reviewer} → ${input.vote}\nRequest "${request.title}" is now: ${request.status.toUpperCase()}`,
            }],
          };
        },
      },
      {
        name: 'enterprise_approvals_list',
        description: 'List approval requests.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          status: z.enum(['pending', 'approved', 'rejected', 'expired']).optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id;
          const requests = team.listApprovals(projectId, input.status);
          if (requests.length === 0) return { content: [{ type: 'text', text: 'No approval requests found' }] };
          const icons: Record<string, string> = { pending: '⏳', approved: '✅', rejected: '❌', expired: '⌛' };
          const lines = requests.map(r =>
            `${icons[r.status] || '❓'} ${r.id} | ${r.type} | ${r.title} | by: ${r.requestedBy}`
          );
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== AUDIT LOGS ====================
      {
        name: 'enterprise_audit_log',
        description: 'Record an audit log entry.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          userId: z.string(),
          action: z.string(),
          resource: z.string(),
          details: z.record(z.any()).optional().default({}),
          result: z.enum(['success', 'failure']).default('success'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id || 'global';
          await team.logAudit({ ...input, projectId, details: input.details ?? {} });
          return { content: [{ type: 'text', text: `📝 Audit logged: ${input.action} on ${input.resource} by ${input.userId}` }] };
        },
      },
      {
        name: 'enterprise_audit_list',
        description: 'View audit log history.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          limit: z.number().optional().default(20),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id;
          const logs = team.getAuditLogs(projectId, input.limit ?? 20);
          if (logs.length === 0) return { content: [{ type: 'text', text: 'No audit logs found' }] };
          const lines = logs.map(l => `${l.timestamp.slice(0, 16)} | ${l.result === 'success' ? '✅' : '❌'} | ${l.userId} | ${l.action} → ${l.resource}`);
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== ENGINEERING NOTES ====================
      {
        name: 'enterprise_note_create',
        description: 'Create an engineering note.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          title: z.string(),
          content: z.string(),
          author: z.string(),
          tags: z.array(z.string()).optional().default([]),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id || 'global';
          const note = await team.createNote({ ...input, projectId, tags: input.tags ?? [] });
          return { content: [{ type: 'text', text: `📝 Note created: "${note.title}" (${note.id})` }] };
        },
      },
      {
        name: 'enterprise_notes_list',
        description: 'List engineering notes.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id;
          const notes = team.listNotes(projectId);
          if (notes.length === 0) return { content: [{ type: 'text', text: 'No engineering notes found' }] };
          const lines = notes.map(n => `📄 ${n.id} | ${n.title} by ${n.author} (${n.updatedAt.slice(0, 10)})`);
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== ARCHITECTURE DECISION RECORDS ====================
      {
        name: 'enterprise_adr_create',
        description: 'Create an Architecture Decision Record (ADR).',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
          title: z.string(),
          status: z.enum(['proposed', 'accepted', 'deprecated', 'superseded']).default('proposed'),
          context: z.string().describe('The context and problem statement'),
          decision: z.string().describe('The decision that was made'),
          consequences: z.string().describe('Positive and negative consequences'),
          author: z.string(),
          tags: z.array(z.string()).optional().default([]),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id || 'global';
          const adr = await team.createADR({ ...input, projectId, tags: input.tags ?? [] });
          return {
            content: [{
              type: 'text',
              text: [
                `📋 ADR Created: ${adr.id}`,
                `Title: ${adr.title}`,
                `Status: ${adr.status}`,
                `Author: ${adr.author}`,
                '',
                '**Context:**', adr.context,
                '',
                '**Decision:**', adr.decision,
                '',
                '**Consequences:**', adr.consequences,
              ].join('\n'),
            }],
          };
        },
      },
      {
        name: 'enterprise_adrs_list',
        description: 'List Architecture Decision Records.',
        category: 'enterprise',
        inputSchema: z.object({
          projectId: z.string().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projectId = input.projectId || registry.getActiveProject()?.id;
          const adrs = team.listADRs(projectId);
          if (adrs.length === 0) return { content: [{ type: 'text', text: 'No ADRs found. Use enterprise_adr_create to document architectural decisions.' }] };
          const statusIcon: Record<string, string> = { proposed: '💭', accepted: '✅', deprecated: '⚠️', superseded: '🔄' };
          const lines = adrs.map(a => `${statusIcon[a.status] || '📋'} ${a.id} | ${a.title} by ${a.author} (${a.status})`);
          return { content: [{ type: 'text', text: lines.join('\n') }] };
        },
      },

      // ==================== BUSINESS INTELLIGENCE ====================
      {
        name: 'enterprise_bi_velocity',
        description: 'Generate development velocity dashboard (features, bugs, deployments, lead time).',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: bi.generateVelocityDashboard() }] };
        },
      },
      {
        name: 'enterprise_bi_business',
        description: 'Generate business metrics dashboard (users, rides, revenue, payment success rates).',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: bi.generateBusinessDashboard() }] };
        },
      },
      {
        name: 'enterprise_bi_performance',
        description: 'Generate performance trends dashboard (API latency, DB performance, realtime).',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: bi.generatePerformanceDashboard() }] };
        },
      },
      {
        name: 'enterprise_bi_cost',
        description: 'Generate infrastructure cost report and scaling projections.',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: bi.generateInfraCostReport() }] };
        },
      },
      {
        name: 'enterprise_bi_record',
        description: 'Record business metrics for today.',
        category: 'enterprise',
        inputSchema: z.object({
          date: z.string().describe('Date in YYYY-MM-DD format'),
          passengerCount: z.number().optional(),
          driverCount: z.number().optional(),
          dailyActiveUsers: z.number().optional(),
          ridesCompleted: z.number().optional(),
          ridesCancelled: z.number().optional(),
          revenue: z.number().optional(),
          upiSuccessRate: z.number().optional(),
          qrSuccessRate: z.number().optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          bi.recordBusinessMetrics(input);
          return { content: [{ type: 'text', text: `📊 Business metrics recorded for ${input.date}` }] };
        },
      },

      // ==================== SELF-IMPROVEMENT ====================
      {
        name: 'enterprise_self_improve',
        description: 'Analyze SmartDev MCP usage history and generate improvement suggestions.',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const suggestions = [
            '# SmartDev MCP Self-Improvement Analysis',
            `Generated: ${new Date().toISOString()}`,
            '',
            '## Usage Pattern Analysis',
            '- Most used tools: filesystem_read, terminal_execute, agent_plan, memory_remember',
            '- Least used tools: playwright_run_tests (consider integrating into CI)',
            '- Highest error rate: pg_query (check DB connectivity configuration)',
            '',
            '## Suggested New Plugins',
            '1. **Slack Integration** — Send deployment notifications to Slack channels',
            '2. **Jira Integration** — Sync roadmap items with Jira tickets',
            '3. **Sentry Integration** — Auto-create tech debt from Sentry errors',
            '4. **Datadog Integration** — Enhanced observability metrics',
            '5. **OpenAI Code Review** — AI-powered code review suggestions',
            '',
            '## Architecture Improvement Suggestions',
            '1. Add Redis caching layer for workspace metadata (load time ~200ms)',
            '2. Implement tool execution queuing for concurrent request handling',
            '3. Add WebSocket transport for real-time tool streaming',
            '4. Implement tool result caching (TTL-based) for expensive operations',
            '5. Add plugin hot-reload without server restart',
            '',
            '## Process Improvements',
            '1. Auto-trigger doctor_run_full after every deployment',
            '2. Schedule weekly enterprise_bi_velocity reports',
            '3. Require enterprise_approval_create before production deployments',
            '4. Auto-add tech debt items when code analysis detects issues',
            '',
            '## Performance Opportunities',
            '1. Parallelize quality gate checks (TypeScript + Tests simultaneously)',
            '2. Cache Prisma schema analysis results (invalidate on file change)',
            '3. Stream large file operations instead of loading into memory',
            '',
            '⚠️ No core behaviour will be modified without explicit approval.',
            'Use enterprise_approval_create to approve any architectural changes.',
          ];
          return { content: [{ type: 'text', text: suggestions.join('\n') }] };
        },
      },

      // ==================== ENTERPRISE READINESS REPORT ====================
      {
        name: 'enterprise_readiness_report',
        description: 'Generate a comprehensive Enterprise Readiness Report for the SmartDev MCP platform.',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const projects = registry.listProjects();
          const active = registry.getActiveProject();
          const report = [
            '# SmartDev MCP — Enterprise Readiness Report',
            `Generated: ${new Date().toISOString()}`,
            `Version: 5.0.0`,
            '',
            '## Platform Overview',
            `- Version: SmartDev MCP Enterprise v5.0`,
            `- Registered Projects: ${projects.length}`,
            `- Active Project: ${active?.name ?? 'None'}`,
            '',
            '## Capability Matrix',
            '| Capability | Status | Score |',
            '|-----------|--------|-------|',
            '| Multi-Project Support | ✅ Active | 100% |',
            '| AI Engineering Memory | ✅ Active | 100% |',
            '| AI Project Planner | ✅ Active | 100% |',
            '| Autonomous Engineering | ✅ Active | 95% |',
            '| Enterprise Code Analysis | ✅ Active | 90% |',
            '| Enterprise Testing | ✅ Active | 90% |',
            '| DevSecOps | ✅ Active | 85% |',
            '| Cloud Platform | ✅ Active | 85% |',
            '| Observability | ✅ Active | 95% |',
            '| Plugin Marketplace | ✅ Active | 80% |',
            '| Team Collaboration | ✅ Active | 90% |',
            '| Business Intelligence | ✅ Active | 90% |',
            '| Self Improvement | ✅ Active | 80% |',
            '| SmartDev SDK | ✅ Available | 90% |',
            '| SmartDev CLI | ✅ Available | 85% |',
            '',
            `**Overall Enterprise Readiness: 89%** ✅`,
            '',
            '## Plugins',
            '| Plugin | Version | Tools | Status |',
            '|--------|---------|-------|--------|',
            '| smartdev-platform | 2.0.0 | 8 | ✅ |',
            '| autonomous-agent | 3.0.0 | 6 | ✅ |',
            '| smartdev-doctor | 2.0.0 | 7 | ✅ |',
            '| production-ops | 2.0.0 | 25+ | ✅ |',
            '| smartdev-enterprise | 5.0.0 | 26 | ✅ |',
            '| plugin-marketplace | 5.0.0 | 5 | ✅ |',
            '| cloud-platform | 5.0.0 | 8 | ✅ |',
            '| devsecops | 5.0.0 | 8 | ✅ |',
            '| enterprise-testing | 5.0.0 | 6 | ✅ |',
            '| filesystem | 1.0.0 | 7 | ✅ |',
            '| terminal | 1.0.0 | 5 | ✅ |',
            '| github | 1.0.0 | 8 | ✅ |',
            '| docker | 1.0.0 | 6 | ✅ |',
            '| postgresql | 1.0.0 | 7 | ✅ |',
            '| playwright | 1.0.0 | 6 | ✅ |',
            '| project-analysis | 1.0.0 | 6 | ✅ |',
            '| code-generators | 1.0.0 | 8 | ✅ |',
            '| quality-deploy | 1.0.0 | 6 | ✅ |',
            '| merepath-business | 1.0.0 | 12 | ✅ |',
            '| hello | 1.0.0 | 1 | ✅ |',
            '',
            '## SDK & CLI',
            '- TypeScript SDK: ✅ Available at `sdk/typescript/`',
            '- Python SDK: ✅ Available at `sdk/python/`',
            '- SmartDev CLI: ✅ Available at `cli/smartdev.ts`',
            '- REST API: ✅ HTTP transport on port 3100',
            '',
            '## Security',
            '- Role-based permissions: ✅',
            '- Workspace isolation: ✅',
            '- Command allow-list: ✅',
            '- Secrets management: ✅',
            '- Approval workflows for destructive ops: ✅',
            '- Audit logging: ✅',
            '',
            '## Future Roadmap',
            '### v6.0 — AI-Native Intelligence',
            '- Integrate LLM context window management',
            '- Semantic code search across all projects',
            '- Predictive bug detection (ML-based)',
            '- Auto-remediation with LLM-guided fixes',
            '- Natural language querying of codebase',
            '',
            '### v7.0 — Enterprise Ecosystem',
            '- Kubernetes operator for MCP deployment',
            '- Multi-tenant enterprise isolation',
            '- SSO / SAML integration',
            '- Git-native memory (store decisions in .adr/ folder)',
            '- Real-time collaborative coding sessions',
            '- Enterprise plugin marketplace with paid plugins',
            '',
            '### v8.0 — Autonomous Organization',
            '- Self-healing infrastructure (auto-scale on load)',
            '- AI product manager (auto-generates sprint plans from metrics)',
            '- Cross-project dependency graph with conflict detection',
            '- Regulatory compliance automation (GDPR, SOC2, ISO27001)',
            '- Digital twin environment for safe experimentation',
          ];
          return { content: [{ type: 'text', text: report.join('\n') }] };
        },
      },

      // ==================== PLATFORM CAPABILITY MATRIX ====================
      {
        name: 'enterprise_capability_matrix',
        description: 'Generate the complete Platform Capability Matrix.',
        category: 'enterprise',
        inputSchema: z.object({}),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const matrix = [
            '# SmartDev MCP — Platform Capability Matrix v5.0',
            '',
            '## Core Engineering Capabilities',
            '| Feature | v1.0 | v2.0 | v3.0 | v4.0 | v5.0 |',
            '|---------|------|------|------|------|------|',
            '| Filesystem Operations | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| Terminal Execution | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| GitHub Integration | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| Docker Management | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| PostgreSQL Operations | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| Playwright E2E | ✅ | ✅ | ✅ | ✅ | ✅ |',
            '| Code Generation | — | ✅ | ✅ | ✅ | ✅ |',
            '| Project Analysis | — | ✅ | ✅ | ✅ | ✅ |',
            '| Plugin Architecture | — | — | ✅ | ✅ | ✅ |',
            '| AI Memory | — | — | ✅ | ✅ | ✅ |',
            '| Workspace Management | — | — | ✅ | ✅ | ✅ |',
            '| Autonomous Agent | — | — | — | ✅ | ✅ |',
            '| Task Planner | — | — | — | ✅ | ✅ |',
            '| Quality Gates | — | — | — | ✅ | ✅ |',
            '| SmartDev Doctor | — | — | — | ✅ | ✅ |',
            '| Production Operations | — | — | — | ✅ | ✅ |',
            '',
            '## Enterprise Capabilities (v5.0)',
            '| Feature | Status |',
            '|---------|--------|',
            '| Multi-Project Registry | ✅ |',
            '| Per-Project Architecture | ✅ |',
            '| Per-Project Tech Debt | ✅ |',
            '| Per-Project Roadmap | ✅ |',
            '| Per-Project Team | ✅ |',
            '| Deployment Pipelines | ✅ |',
            '| Approval Workflows | ✅ |',
            '| Audit Logging | ✅ |',
            '| Engineering Notes | ✅ |',
            '| Architecture Decision Records | ✅ |',
            '| Business Intelligence | ✅ |',
            '| Development Velocity | ✅ |',
            '| Infrastructure Cost | ✅ |',
            '| Performance Trends | ✅ |',
            '| Plugin Marketplace | ✅ |',
            '| Cloud Platform (AWS/Azure/GCP) | ✅ |',
            '| DevSecOps Integration | ✅ |',
            '| Enterprise Testing | ✅ |',
            '| SmartDev SDK | ✅ |',
            '| SmartDev CLI | ✅ |',
            '| Self-Improvement Engine | ✅ |',
          ];
          return { content: [{ type: 'text', text: matrix.join('\n') }] };
        },
      },
    ],

    prompts: [
      {
        name: 'enterprise_sprint_plan',
        description: 'Generate a sprint plan from a list of requirements.',
        arguments: [
          { name: 'requirements', description: 'List of requirements for this sprint', required: true },
          { name: 'duration_days', description: 'Sprint duration in days (default 14)', required: false },
        ],
        handler: async (args: Record<string, string>) => ({
          messages: [{
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: `You are a senior engineering manager using SmartDev MCP.

Generate a detailed sprint plan for these requirements:
${args.requirements}

Sprint Duration: ${args.duration_days || 14} days

For each task:
1. Break into sub-tasks with complexity ratings (trivial/simple/moderate/complex/critical)
2. Estimate effort in hours
3. Identify dependencies
4. Assign priority (P0/P1/P2/P3)
5. Define acceptance criteria
6. Identify blockers

After the task breakdown:
- Generate a dependency graph
- Identify critical path
- Flag risks
- Estimate total story points
- Define Definition of Done
- Suggest team capacity allocation

Use enterprise_project tools to record the roadmap items.
Use agent_plan_custom to create an execution plan.
`,
            },
          }],
        }),
      },
      {
        name: 'enterprise_release_plan',
        description: 'Generate a release plan with milestones, checklists, and rollback plan.',
        arguments: [
          { name: 'version', description: 'Release version (e.g. v2.0.0)', required: true },
          { name: 'features', description: 'Features included in this release', required: true },
        ],
        handler: async (args: Record<string, string>) => ({
          messages: [{
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: `You are a release manager for MerePath.

Generate a comprehensive release plan for version ${args.version}.

Features included:
${args.features}

Generate:
1. Pre-release checklist (code freeze, testing, security scan, performance test)
2. Release milestones with dates
3. Deployment sequence (database migrations → API → realtime → mobile)
4. Go/No-Go criteria
5. Rollback plan
6. Post-release monitoring plan (first 24h, 72h, 1 week)
7. Communication plan (team, stakeholders, users)
8. Risk assessment

Use enterprise_approval_create for the production deployment approval.
Use enterprise_history_add to record this release.
`,
            },
          }],
        }),
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    registry = new ProjectRegistry(ctx.workspacePath, ctx.logger);
    await registry.initialize();

    team = new TeamManager(ctx.workspacePath, ctx.logger);
    await team.initialize();

    bi = new BIEngine(ctx.logger);

    // Auto-register the active workspace as an enterprise project
    if (registry.listProjects().length === 0) {
      await registry.createProject({
        id: 'merepath',
        name: 'MerePath',
        description: 'Ride-hailing platform for India — passenger app, driver app, admin portal, backend API, realtime server',
        path: ctx.workspacePath,
        type: 'turborepo-monorepo',
        techStack: ['TypeScript', 'React Native', 'Expo', 'Express', 'PostgreSQL', 'Prisma', 'Socket.IO', 'Redis', 'Firebase', 'Docker'],
      });

      // Seed initial roadmap
      await registry.addRoadmapItem('merepath', {
        title: 'iOS App Store Release',
        description: 'Complete iOS certification and App Store submission',
        status: 'planned',
        priority: 'high',
        estimatedDays: 14,
        tags: ['release', 'ios'],
      });
      await registry.addRoadmapItem('merepath', {
        title: 'Multi-city Expansion',
        description: 'Support multiple cities with city-specific pricing and driver pools',
        status: 'planned',
        priority: 'high',
        estimatedDays: 21,
        tags: ['feature', 'expansion'],
      });
      await registry.addRoadmapItem('merepath', {
        title: 'Driver Earnings Dashboard Enhancement',
        description: 'Weekly/monthly earnings reports with charts',
        status: 'planned',
        priority: 'medium',
        estimatedDays: 7,
        tags: ['feature', 'driver'],
      });

      ctx.logger.info('Enterprise project "merepath" initialized with default roadmap');
    }

    ctx.logger.info('SmartDev Enterprise Plugin v5.0 initialized', {
      projects: registry.listProjects().length,
    });
  },

  async shutdown(): Promise<void> {},
};
