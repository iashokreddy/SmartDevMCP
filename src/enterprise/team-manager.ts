import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../types';

export interface ApprovalRequest {
  id: string;
  projectId: string;
  type: 'deployment' | 'deletion' | 'schema-change' | 'config-change' | 'release' | 'pr-merge';
  title: string;
  description: string;
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  reviewers: string[];
  approvals: ApprovalVote[];
  expiresAt: string;
  metadata?: Record<string, any>;
}

export interface ApprovalVote {
  reviewer: string;
  vote: 'approve' | 'reject';
  comment?: string;
  votedAt: string;
}

export interface AuditLog {
  id: string;
  projectId: string;
  timestamp: string;
  userId: string;
  action: string;
  resource: string;
  details: Record<string, any>;
  result: 'success' | 'failure';
  ipAddress?: string;
}

export interface EngineeringNote {
  id: string;
  projectId: string;
  title: string;
  content: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface ADR {
  id: string;
  projectId: string;
  title: string;
  status: 'proposed' | 'accepted' | 'deprecated' | 'superseded';
  context: string;
  decision: string;
  consequences: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export class TeamManager {
  private approvals = new Map<string, ApprovalRequest>();
  private auditLogs: AuditLog[] = [];
  private notes = new Map<string, EngineeringNote>();
  private adrs = new Map<string, ADR>();
  private storagePath: string;
  private logger: Logger;

  constructor(storagePath: string, logger: Logger) {
    this.storagePath = path.join(storagePath, '.smartdev', 'team');
    this.logger = logger;
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.storagePath, { recursive: true });
    await this.loadData();
  }

  private async loadData(): Promise<void> {
    try {
      const approvalData = await fs.readFile(path.join(this.storagePath, 'approvals.json'), 'utf-8');
      const parsed = JSON.parse(approvalData);
      for (const a of parsed) this.approvals.set(a.id, a);
    } catch { /* fresh */ }
    try {
      const auditData = await fs.readFile(path.join(this.storagePath, 'audit.json'), 'utf-8');
      this.auditLogs = JSON.parse(auditData);
    } catch { /* fresh */ }
    try {
      const notesData = await fs.readFile(path.join(this.storagePath, 'notes.json'), 'utf-8');
      const parsed = JSON.parse(notesData);
      for (const n of parsed) this.notes.set(n.id, n);
    } catch { /* fresh */ }
    try {
      const adrsData = await fs.readFile(path.join(this.storagePath, 'adrs.json'), 'utf-8');
      const parsed = JSON.parse(adrsData);
      for (const a of parsed) this.adrs.set(a.id, a);
    } catch { /* fresh */ }
  }

  async createApprovalRequest(input: Omit<ApprovalRequest, 'id' | 'requestedAt' | 'approvals' | 'expiresAt'>): Promise<ApprovalRequest> {
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    const request: ApprovalRequest = {
      ...input,
      id: `apr-${Date.now()}`,
      requestedAt: new Date().toISOString(),
      approvals: [],
      expiresAt: expires.toISOString(),
    };
    this.approvals.set(request.id, request);
    await this.persistApprovals();
    this.logger.info(`Approval request created: ${request.title}`);
    return request;
  }

  async voteOnApproval(approvalId: string, reviewer: string, vote: 'approve' | 'reject', comment?: string): Promise<ApprovalRequest> {
    const request = this.approvals.get(approvalId);
    if (!request) throw new Error(`Approval "${approvalId}" not found`);
    if (request.status !== 'pending') throw new Error(`Approval is ${request.status}`);
    request.approvals.push({ reviewer, vote, comment, votedAt: new Date().toISOString() });
    // Auto-approve if all reviewers voted approve
    const allApproved = request.reviewers.every(r => request.approvals.find(a => a.reviewer === r && a.vote === 'approve'));
    const anyRejected = request.approvals.some(a => a.vote === 'reject');
    if (anyRejected) request.status = 'rejected';
    else if (allApproved) request.status = 'approved';
    await this.persistApprovals();
    return request;
  }

  listApprovals(projectId?: string, status?: string): ApprovalRequest[] {
    let list = Array.from(this.approvals.values());
    if (projectId) list = list.filter(a => a.projectId === projectId);
    if (status) list = list.filter(a => a.status === status);
    return list.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  }

  async logAudit(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const log: AuditLog = { ...entry, id: `audit-${Date.now()}-${Math.random().toString(36).slice(2)}`, timestamp: new Date().toISOString() };
    this.auditLogs.unshift(log);
    if (this.auditLogs.length > 10000) this.auditLogs = this.auditLogs.slice(0, 10000);
    await this.persistAudit();
  }

  getAuditLogs(projectId?: string, limit = 50): AuditLog[] {
    let logs = this.auditLogs;
    if (projectId) logs = logs.filter(l => l.projectId === projectId);
    return logs.slice(0, limit);
  }

  async createNote(note: Omit<EngineeringNote, 'id' | 'createdAt' | 'updatedAt'>): Promise<EngineeringNote> {
    const n: EngineeringNote = {
      ...note,
      id: `note-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.notes.set(n.id, n);
    await this.persistNotes();
    return n;
  }

  listNotes(projectId?: string): EngineeringNote[] {
    let notes = Array.from(this.notes.values());
    if (projectId) notes = notes.filter(n => n.projectId === projectId);
    return notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createADR(adr: Omit<ADR, 'id' | 'createdAt' | 'updatedAt'>): Promise<ADR> {
    const a: ADR = {
      ...adr,
      id: `adr-${String(this.adrs.size + 1).padStart(4, '0')}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.adrs.set(a.id, a);
    await this.persistADRs();
    return a;
  }

  listADRs(projectId?: string): ADR[] {
    let adrs = Array.from(this.adrs.values());
    if (projectId) adrs = adrs.filter(a => a.projectId === projectId);
    return adrs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async persistApprovals(): Promise<void> {
    await fs.writeFile(path.join(this.storagePath, 'approvals.json'), JSON.stringify(Array.from(this.approvals.values()), null, 2));
  }
  private async persistAudit(): Promise<void> {
    await fs.writeFile(path.join(this.storagePath, 'audit.json'), JSON.stringify(this.auditLogs, null, 2));
  }
  private async persistNotes(): Promise<void> {
    await fs.writeFile(path.join(this.storagePath, 'notes.json'), JSON.stringify(Array.from(this.notes.values()), null, 2));
  }
  private async persistADRs(): Promise<void> {
    await fs.writeFile(path.join(this.storagePath, 'adrs.json'), JSON.stringify(Array.from(this.adrs.values()), null, 2));
  }
}
