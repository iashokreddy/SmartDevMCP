# SmartDev MCP — Enterprise AI Software Engineering Platform

> **v5.0** · 20 plugins · 174 tools · TypeScript · Node.js 20+

An enterprise-grade [Model Context Protocol](https://modelcontextprotocol.io) server that manages multiple software products across their **complete lifecycle** — from code generation and testing through deployment, security, and business intelligence.

Originally built for the [MerePath](https://github.com/iashokreddy/SmartDevMCP) ride-hailing platform; now a reusable platform where **any project requires only configuration**.

---

## What's New in v5.0

| Capability | Description |
|------------|-------------|
| **Multi-Project Registry** | Unlimited projects, each with dedicated architecture, DB history, team, pipelines, roadmap, tech debt tracker, and history journal |
| **AI Engineering Memory** | Persistent context — architecture decisions, completed work, known bugs, deployment history, never regenerates completed work |
| **Team Collaboration** | Approval workflows, audit logs, engineering notes, Architecture Decision Records (ADRs) |
| **Business Intelligence** | Velocity dashboards, bug trends, revenue metrics, infrastructure cost reports |
| **Plugin Marketplace** | Browse, install, update, and remove plugins from a registry of 12+ integrations |
| **Cloud Platform** | IaC generation for AWS / Azure / GCP / DigitalOcean / Kubernetes / Docker Swarm + Nginx, SSL, GitHub Actions |
| **DevSecOps** | Dependency CVE scan, secret detection, OWASP Top 10, JWT validation, container security, GDPR/PCI-DSS compliance |
| **Enterprise Testing** | Coordinated unit, integration, API, performance, accessibility, and regression tests with quality reports |
| **SmartDev SDK** | TypeScript SDK + Python SDK for integrating SmartDev into any application |
| **SmartDev CLI** | `smartdev init / analyze / generate / deploy / doctor / test / release / monitor / backup / restore` |
| **Self-Improvement** | Analyses execution history and suggests new plugins, refactoring, and architecture improvements |

---

## Architecture

```
SmartDev MCP Enterprise Platform v5.0
├── src/
│   ├── index.ts                   # Entry point — loads all 20 plugins
│   ├── core/
│   │   ├── mcp-server.ts          # MCP SDK integration (STDIO + HTTP/SSE)
│   │   ├── tool-registry.ts       # Tool registration & dispatch
│   │   └── plugin-manager.ts      # Plugin lifecycle (load, init, shutdown)
│   ├── enterprise/                # ✨ NEW v5.0
│   │   ├── project-registry.ts    # Multi-project management
│   │   ├── team-manager.ts        # Approvals, audit, ADRs, notes
│   │   └── bi-engine.ts           # Business intelligence dashboards
│   ├── platform/                  # Core platform services
│   │   ├── workspace/             # Project detection & switching
│   │   ├── memory/                # Persistent AI memory
│   │   ├── knowledge/             # Searchable project knowledge base
│   │   ├── observability/         # Metrics, tracing, execution history
│   │   ├── orchestrator/          # Workflow execution engine
│   │   ├── planner/               # Task planning & sprint generation
│   │   ├── quality-gates/         # Pre-commit TypeScript + test gates
│   │   ├── analyzer/              # Dead code, complexity, security
│   │   └── secrets/               # Environment & secrets validation
│   ├── plugins/                   # 20 plugins
│   │   ├── platform-plugin.ts     # Workspace, memory, observability (v2)
│   │   ├── autonomous-plugin.ts   # Orchestration, planning (v3)
│   │   ├── doctor-plugin.ts       # Health checks, certification (v2)
│   │   ├── production-ops-plugin.ts # Production lifecycle (v2)
│   │   ├── enterprise-plugin.ts   # ✨ Multi-project, team, BI (v5)
│   │   ├── marketplace-plugin.ts  # ✨ Plugin marketplace (v5)
│   │   ├── cloud-platform-plugin.ts # ✨ AWS/Azure/GCP/K8s IaC (v5)
│   │   ├── devsecops-plugin.ts    # ✨ Security scanning (v5)
│   │   ├── enterprise-testing-plugin.ts # ✨ Testing coordination (v5)
│   │   ├── filesystem-plugin.ts   # Read/write/search files
│   │   ├── terminal-plugin.ts     # npm, git, docker, prisma
│   │   ├── github-plugin.ts       # Clone, commit, push, PR
│   │   ├── docker-plugin.ts       # Build, compose, logs
│   │   ├── postgresql-plugin.ts   # Query, schema, backup, Prisma
│   │   ├── playwright-plugin.ts   # E2E tests, screenshots, videos
│   │   ├── project-analysis-plugin.ts  # Architecture detection
│   │   ├── code-generator-plugin.ts    # Screens, components, APIs
│   │   ├── quality-deploy-plugin.ts    # Lint, typecheck, build
│   │   └── merepath-business-plugin.ts # Domain tools (ride, fare, UPI)
│   ├── transport/
│   │   └── http.ts                # HTTP/SSE transport
│   ├── auth/, config/, logging/, types/, utils/
├── enterprise/                    # Enterprise data layer
├── cli/
│   └── smartdev.ts                # ✨ SmartDev CLI (v5)
├── sdk/
│   ├── typescript/index.ts        # ✨ TypeScript SDK (v5)
│   └── python/smartdev.py         # ✨ Python SDK (v5)
├── docs/
│   └── ENTERPRISE_ARCHITECTURE.md # ✨ Full architecture docs (v5)
├── tests/                         # 24 passing tests
├── Dockerfile
└── docker-compose.yml
```

---

## Quick Start

```bash
# Install dependencies
npm install

# Development with auto-reload
npm run dev

# Run in HTTP mode (recommended for multi-tool use)
npm run start:http         # → http://localhost:3100

# Run in STDIO mode (for VS Code / Cursor / Claude Desktop)
npm run start:stdio

# Build for production
npm run build

# Run tests
npm test
```

---

## Transports

### STDIO — IDE / Editor Integration
```bash
node dist/index.js --transport stdio
```

### HTTP + SSE — Remote / Multi-client
```bash
node dist/index.js --transport http --port 3100
```

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check + uptime |
| `GET /sse` | SSE connection for MCP protocol |
| `POST /message` | Send MCP messages |
| `GET /info` | Server info (plugins, tools count) |

---

## VS Code / Cursor Integration

Add to `.vscode/mcp.json` (or `.cursor/mcp.json`):

```json
{
  "servers": {
    "smartdev": {
      "command": "node",
      "args": ["<path-to>/dist/index.js", "--transport", "stdio"],
      "env": {
        "MCP_WORKSPACE_PATH": "<path-to-your-project>"
      }
    }
  }
}
```

Or for HTTP mode:
```json
{
  "servers": {
    "smartdev": {
      "type": "sse",
      "url": "http://localhost:3100/sse"
    }
  }
}
```

---

## SmartDev CLI

```bash
# Install globally
npm install -g .

smartdev init              # Initialize SmartDev in current project
smartdev analyze           # Analyze codebase (files, LOC, tests)
smartdev generate <type>   # Generate code (component/screen/hook/api-module)
smartdev deploy android    # Android release build guide
smartdev deploy docker     # Build Docker images
smartdev deploy production # Production deployment checklist
smartdev doctor            # Run project health checks
smartdev test              # Run all tests
smartdev release <version> # Release management checklist
smartdev monitor           # Check system health (Docker, API, MCP)
smartdev backup            # Database backup commands
smartdev restore <file>    # Database restore commands
```

---

## SDK

### TypeScript SDK
```typescript
import { SmartDevClient } from './sdk/typescript';

const client = new SmartDevClient({ endpoint: 'http://localhost:3100' });

// AI Memory
await client.remember('db-choice', 'PostgreSQL 16 — chosen for JSONB and full-text search', 'architecture');
const mem = await client.recall('db-choice');

// Enterprise project
await client.createEnterpriseProject({
  id: 'my-app', name: 'My App', path: '/path/to/project',
  techStack: ['TypeScript', 'React Native', 'Express']
});

// Security
const report = await client.securityScan();    // npm audit
const owasp  = await client.owaspCheck();      // OWASP Top 10

// BI dashboard
const bi = await client.businessDashboard();

// Doctor
const health = await client.runDoctor();
```

### Python SDK
```python
from sdk.python.smartdev import SmartDevClient

client = SmartDevClient(endpoint="http://localhost:3100")

client.remember("arch", "Turborepo monorepo", "architecture")
print(client.recall("arch"))
print(client.security_scan())
print(client.business_dashboard())
print(client.run_doctor())
```

---

## Tool Catalog (174 tools across 20 plugins)

| Plugin | Version | Tools | Highlights |
|--------|---------|-------|-----------|
| `smartdev-enterprise` | 5.0 | 30 | Multi-project, roadmap, ADRs, approvals, BI, self-improvement |
| `smartdev-production-ops` | 2.0 | 27 | Env management, deploy, DB health, incidents, release notes |
| `smartdev-platform` | 2.0 | 10 | Workspace, AI memory, knowledge base, observability, secrets |
| `devsecops` | 5.0 | 8 | CVE scan, secret scan, OWASP, JWT, container, GDPR/PCI-DSS |
| `enterprise-testing` | 5.0 | 8 | Unit, integration, API, perf, accessibility, regression |
| `quality-deploy` | 1.0 | 8 | TypeScript, ESLint, bundle size, dependency audit |
| `filesystem` | 1.0 | 8 | Read, write, replace, search, rename, mkdir |
| `cloud-platform` | 5.0 | 8 | IaC (AWS/Azure/GCP/K8s), Nginx, GitHub Actions, SSL, cost |
| `github` | 1.0 | 7 | Clone, commit, push, pull, branch, PR, diff |
| `docker` | 1.0 | 7 | Build, run, compose, logs, ps, restart, stop |
| `code-generators` | 1.0 | 7 | Screen, component, hook, slice, API module, Prisma model |
| `smartdev-doctor` | 2.0 | 7 | Full health check, TypeScript, tests, security, DB, certify |
| `merepath-business` | 1.0 | 6 | Ride flow, fare, driver matching, socket events, API overview |
| `postgresql` | 1.0 | 6 | Query, schema, backup, restore, Prisma migrate, seed |
| `autonomous-agent` | 3.0 | 7 | Plan, quality gates, code analyze, diagnose, capabilities |
| `playwright` | 1.0 | 5 | Run E2E, screenshot, accessibility, install, report |
| `terminal` | 1.0 | 4 | Execute, npm, git, prisma |
| `project-analysis` | 1.0 | 4 | Analyze, architecture map, detect deps, find unused files |
| `plugin-marketplace` | 5.0 | 5 | Browse, install, uninstall, update, list installed |
| `hello` | 1.0 | 2 | Hello world example |

---

## Plugin Development

Implement the `MCPPlugin` interface:

```typescript
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';
import { z } from 'zod';

export const myPlugin: MCPPlugin = {
  name: 'my-plugin',
  version: '1.0.0',
  description: 'My custom plugin',
  capabilities: {
    tools: [{
      name: 'my_tool',
      description: 'Does something useful',
      category: 'custom',
      inputSchema: z.object({ path: z.string() }),
      handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
        return { content: [{ type: 'text', text: `Processed: ${input.path}` }] };
      },
    }],
  },
  async initialize(ctx: PluginContext) {
    ctx.logger.info('My plugin initialized');
  },
  async shutdown() {},
};
```

Register in `src/index.ts`:
```typescript
await server.getPluginManager().register(myPlugin);
```

---

## Authentication & Permissions

Roles: `admin` · `developer` · `viewer` · `ci`

| Permission | Grants |
|-----------|--------|
| `filesystem:read` | Read files |
| `filesystem:write` | Write / delete files |
| `terminal:execute` | Run terminal commands |
| `database:read` | Query database |
| `database:write` | Mutate database |
| `docker:manage` | Build / run containers |
| `github:read` | Read repos |
| `github:write` | Push / create PRs |
| `deploy:execute` | Trigger deployments |
| `*` | Admin wildcard |

---

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_PORT` | `3100` | HTTP server port |
| `MCP_TRANSPORT` | `stdio` | Transport: `stdio` or `http` |
| `MCP_LOG_LEVEL` | `info` | Log level |
| `MCP_AUTH_ENABLED` | `false` | Enable token auth |
| `MCP_AUTH_SECRET` | — | Auth bearer token |
| `MCP_WORKSPACE_PATH` | `cwd` | Project workspace root |

---

## Docker

```bash
# Build image
npm run docker:build

# Run container
npm run docker:run

# Or with docker-compose
docker-compose up -d
```

---

## Tests

```bash
npm test          # Build + run 24 tests (5 suites)
npm run test:build  # TypeScript compile only
```

---

## Future Roadmap

| Version | Theme | Highlights |
|---------|-------|-----------|
| **v6.0** | AI-Native | LLM context management, semantic code search, predictive bug detection, auto-remediation |
| **v7.0** | Enterprise Ecosystem | Kubernetes operator, multi-tenant isolation, SSO/SAML, real-time collaboration |
| **v8.0** | Autonomous Organization | Self-healing infra, AI product manager, cross-project dependency graphs, compliance automation |

---

## License

MIT — © SmartDev MCP Contributors

