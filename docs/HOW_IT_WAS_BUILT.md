# SmartDev MCP — How It Was Built, Why It Matters & How to Use It

> Complete developer guide — architecture, build history, selective loading, IDE integration

---

## Table of Contents

1. [The Origin Story](#the-origin-story)
2. [Technology Stack](#technology-stack)
3. [Build Timeline](#build-timeline)
4. [Architecture Deep Dive](#architecture-deep-dive)
5. [Selective Plugin Loading](#selective-plugin-loading)  ← **New in v5.0**
6. [IDE Integration](#ide-integration)
7. [Access & Permissions](#access--permissions)
8. [Why It's Useful](#why-its-useful)
9. [Developer FAQ](#developer-faq)

---

## The Origin Story

SmartDev MCP started as a **development assistant for MerePath** — an Indian ride-hailing platform (Turborepo monorepo with React Native, Express, PostgreSQL, Socket.IO, Firebase).

The challenge: as the codebase grew across 15+ milestones, AI assistants (GitHub Copilot, Claude) kept losing context, regenerating already-completed work, and producing inconsistent code. The solution was a **custom MCP server** that gives the AI structured, persistent access to every layer of the project.

**What it became:** a reusable enterprise platform where MerePath is just one project. Any future application needs only configuration.

### Build Prompts

The platform was built iteratively across production-grade prompts:

| Prompt | What Was Built |
|--------|---------------|
| 4.1 | MCP framework foundation (STDIO + HTTP transports, plugin architecture, auth) |
| 4.2 | Core tools — filesystem, terminal, GitHub, Docker, PostgreSQL, Playwright |
| 4.3 | MerePath-specific tools — code generators, business domain tools |
| 4.4 | Platform evolution — WorkspaceManager, AIMemory, KnowledgeBase, Observability |
| 4.5 | Autonomous agent — TaskPlanner, QualityGates, CodeAnalyzer, Orchestrator |
| 12.5 | Production operations — deployment, incident management, health monitoring |
| 15.5 | **Enterprise Platform v5.0** — multi-project, DevSecOps, Cloud, Team, BI, SDK, CLI |

---

## Technology Stack

### Core Runtime
| Technology | Version | Why Chosen |
|-----------|---------|-----------|
| **Node.js** | 20+ | LTS, excellent async I/O, native `fs/promises`, `child_process` |
| **TypeScript** | 5.5 | Strict typing, interfaces for plugin contracts, zero `any` in public APIs |
| **MCP SDK** (`@modelcontextprotocol/sdk`) | 1.12 | Official Anthropic SDK — STDIO + HTTP/SSE transports out of the box |
| **Zod** | 3.23 | Runtime schema validation for every tool's input — prevents bad AI calls |
| **Winston** | 3.14 | Structured JSON logging with correlation IDs, log levels, production-safe |
| **Express** | 4.21 | Thin HTTP layer for SSE transport (MCP protocol over HTTP) |
| **dotenv** | 16.4 | Environment config with `.env` file support |
| **uuid** | 10 | Request ID generation for tracing |

### Build & Dev Tools
| Tool | Purpose |
|------|---------|
| **tsx** | TypeScript execution without compile step (development hot-reload) |
| **tsc** | Production builds — `dist/` output |
| **Node.js native test runner** | Zero-dependency test runner (`node --test`) |
| **ESLint** | Code quality enforcement |

### What Was Deliberately Not Used
| Avoided | Reason |
|---------|--------|
| Nest.js / Fastify | Overkill — MCP protocol is simple JSON-RPC |
| Jest/Vitest | Node.js native `--test` is sufficient for this scale |
| Prisma/TypeORM in MCP | MCP controls Prisma in the *target project*, not its own DB |
| Heavy ORMs | MCP is stateless per-tool call; state lives in `.smartdev/` JSON files |
| Redis | Would add an external dependency; JSON files are sufficient for project memory |

---

## Build Timeline

```
v1.0 (Prompts 4.1-4.2) — Foundation
  ✅ STDIO + HTTP/SSE transports
  ✅ Plugin architecture (register, initialize, shutdown, dependency order)
  ✅ Tool Registry with category support
  ✅ RBAC auth (admin, developer, viewer, ci roles)
  ✅ 7 core plugins: filesystem, terminal, github, docker, postgresql, playwright, hello
  ✅ Zod input validation on every tool
  ✅ Winston structured logging

v2.0 (Prompts 4.3-4.4) — Platform Intelligence
  ✅ WorkspaceManager — detect project type, auto-register, switch
  ✅ AIMemory — persistent per-project context (architecture, bugs, decisions)
  ✅ KnowledgeBase — searchable code/doc index
  ✅ Observability — execution history, tool stats, error rates
  ✅ SecretsManager — env var validation
  ✅ MerePath domain plugins (code generators, business tools)

v3.0 (Prompt 4.5) — Autonomous Engineering
  ✅ TaskPlanner — break requirements into tasks with dependencies
  ✅ Orchestrator — execute multi-step workflows
  ✅ QualityGates — TypeScript + test gates before marking complete
  ✅ CodeAnalyzer — dead code, complexity, security detection
  ✅ Self-healing — detect failures, attempt fix, re-validate

v4.0 (Prompt 12.5) — Production Operations
  ✅ 27-tool production ops plugin
  ✅ Environment management (dev/staging/prod/DR)
  ✅ Deployment tools (Android, Docker, GitHub Actions)
  ✅ Database health (backup, restore, slow query detection)
  ✅ Incident detection and root cause analysis
  ✅ Business operations dashboard

v5.0 (Prompt 15.5) — Enterprise Platform ← CURRENT
  ✅ 20 plugins, 174 tools
  ✅ Multi-project Enterprise Registry (roadmap, tech debt, ADRs, team, history)
  ✅ Plugin Marketplace (12-plugin registry, install/update/remove)
  ✅ Cloud Platform (AWS/Azure/GCP/DO/K8s/Swarm IaC, Nginx, GitHub Actions)
  ✅ DevSecOps (CVE scan, OWASP Top 10, JWT, container, GDPR/PCI-DSS)
  ✅ Enterprise Testing (unit/integration/API/perf/accessibility/regression)
  ✅ TypeScript SDK + Python SDK
  ✅ SmartDev CLI (10 commands)
  ✅ Selective plugin loading ← NEW
```

---

## Architecture Deep Dive

### Request Flow

```
AI assistant (Claude / Copilot / Cursor)
        │
        │  MCP JSON-RPC call:  tools/call { name, arguments }
        ▼
  Transport Layer
  ├── STDIO (process.stdin/stdout) ← for IDE integration
  └── HTTP/SSE (Express)           ← for remote/multi-client
        │
        ▼
  MCPServer.handleToolCall(name, args)
        │
        ▼
  ToolRegistry.get(name) → ToolDefinition
        │
        ├── Auth check (role + permissions)
        ├── Zod input validation
        │
        ▼
  tool.handler(validatedInput, ExecutionContext)
        │
        ├── Plugin does real work (read file / run command / etc.)
        ├── Observability records execution (duration, errors)
        │
        ▼
  ToolResult { content: [{ type: 'text', text: '...' }] }
        │
        ▼
  AI assistant receives structured result
```

### Persistence Model

SmartDev MCP persists all state in `.smartdev/` JSON files within the workspace — **no external database required**:

```
.smartdev/
├── workspace.json          ← registered projects, active project
├── memory/<project>/       ← per-project AI memory entries
├── enterprise/
│   └── projects.json       ← enterprise project registry (roadmap, debt, team, history)
├── team/
│   ├── approvals.json      ← approval requests & votes
│   ├── audit.json          ← audit log
│   ├── notes.json          ← engineering notes
│   └── adrs.json           ← architecture decision records
└── marketplace/
    └── installed.json      ← installed marketplace plugins
```

This means:
- Zero external dependencies (no Redis, no PostgreSQL for the MCP itself)
- All state survives server restarts
- Easily version-controlled or excluded via `.gitignore`
- Can be shared across team members (commit `.smartdev/` to share memory)

---

## Selective Plugin Loading

**New in v5.0** — you no longer have to load all 174 tools. Choose exactly what you need.

### Method 1: Named Profile (easiest)

```bash
# Built-in profiles
npm run start:http -- --profile minimal      # 3 plugins,  ~15 tools  (filesystem, terminal)
npm run start:http -- --profile developer    # 11 plugins, ~75 tools  (+ github, docker, db, playwright)
npm run start:http -- --profile devops       # 11 plugins, ~80 tools  (+ cloud, devsecops, production-ops)
npm run start:http -- --profile security     # 4 plugins,  ~25 tools  (devsecops, doctor)
npm run start:http -- --profile testing      # 6 plugins,  ~40 tools  (playwright, enterprise-testing)
npm run start:http -- --profile enterprise   # 19 plugins, ~168 tools (everything except merepath domain)
npm run start:http -- --profile merepath     # 18 plugins, ~160 tools (MerePath-specific suite)
npm run start:http -- --profile all          # 20 plugins,  174 tools (default, no filtering)
```

### Method 2: Explicit Plugin List

```bash
# Only load exactly these plugins:
npm run start:http -- --plugins filesystem,terminal,github,devsecops
```

### Method 3: Environment Variables

```bash
# In .env or your deployment environment:
MCP_PROFILE=developer

# Or explicit:
MCP_PLUGINS=filesystem,terminal,github,docker
```

### Method 4: Config File

Create `.smartdev/plugins.json` in your workspace:
```json
{
  "profile": "developer"
}
```
Or with an explicit list:
```json
{
  "enabledPlugins": ["filesystem", "terminal", "github", "devsecops", "smartdev-platform"]
}
```

See `.smartdev/plugins.example.json` for the full reference.

### Priority Order

```
CLI --plugins  >  CLI --profile  >  MCP_PLUGINS env  >  MCP_PROFILE env  >  .smartdev/plugins.json  >  default (all)
```

### Why Does This Matter?

| Scenario | Recommended Profile | Benefit |
|---------|-------------------|---------|
| Security-focused review | `security` | Only OWASP/CVE/JWT tools visible to AI |
| New developer onboarding | `developer` | Clean, simple tool set |
| CI/CD pipeline | `devops` | No mobile/domain tools |
| MerePath active development | `merepath` | Full platform with domain context |
| Pair programming session | `minimal` | Reduce AI tool choice paralysis |
| Production incident response | `devops` | Incident + deployment tools only |

---

## IDE Integration

### VS Code + GitHub Copilot

`.vscode/mcp.json`:
```json
{
  "servers": {
    "smartdev": {
      "command": "node",
      "args": ["d:/MyData/merepath-dev-mcp/dist/index.js", "--transport", "stdio", "--profile", "developer"],
      "env": {
        "MCP_WORKSPACE_PATH": "d:/MyData/merePath"
      }
    }
  }
}
```

### Cursor

`.cursor/mcp.json` — same format as VS Code above.

### Claude Desktop

`~/AppData/Roaming/Claude/claude_desktop_config.json` (Windows):
```json
{
  "mcpServers": {
    "smartdev": {
      "command": "node",
      "args": ["d:/MyData/merepath-dev-mcp/dist/index.js", "--transport", "stdio"],
      "env": {
        "MCP_WORKSPACE_PATH": "d:/MyData/merePath",
        "MCP_PROFILE": "enterprise"
      }
    }
  }
}
```

### HTTP Mode (remote / multi-client)

```bash
npm run start:http -- --port 3100 --profile enterprise
```

Then in any MCP-compatible client:
- **SSE endpoint:** `http://localhost:3100/sse`
- **Health check:** `http://localhost:3100/health`
- **Server info:** `http://localhost:3100/info`

---

## Access & Permissions

### What the MCP server needs to function

| Plugin | Access Required | What It Touches |
|--------|----------------|----------------|
| `filesystem` | Read/write access to workspace | Files in `MCP_WORKSPACE_PATH` |
| `terminal` | Shell execution | `npm`, `git`, `docker`, `prisma`, `tsc` (allow-listed) |
| `github` | `GITHUB_TOKEN` env var | GitHub REST API |
| `docker` | Docker socket (`/var/run/docker.sock`) | Local Docker daemon |
| `postgresql` | `DATABASE_URL` env var | PostgreSQL via `pg` library |
| `playwright` | Chromium browser (auto-installed) | `localhost` web apps |
| `devsecops` | Filesystem read + `npm audit` | Package manifests, source files |
| `cloud-platform` | None (generates code only) | No external access |
| `smartdev-platform` | Filesystem write (`.smartdev/` folder) | Local workspace metadata |
| `enterprise-testing` | Terminal execution | `npm test` in workspace |

### Principle of Least Privilege

Use profiles to limit what the AI can call:
```bash
# Read-only analysis — no terminal, no writes
--plugins filesystem,project-analysis,devsecops,smartdev-platform

# Security audit only
--profile security
```

### Command Allow-list (terminal plugin)

The terminal plugin only allows these commands — no arbitrary shell execution:
```
npm  npx  pnpm  yarn  git  prisma  docker  docker-compose
expo  node  tsc  eslint  jest  vitest
```

Anything else is rejected with a permission error.

---

## Why It's Useful

### Problem: AI assistants forget context

Without SmartDev MCP, every AI conversation starts from zero:
- The AI re-reads the same files repeatedly
- It doesn't know what was built last sprint
- It regenerates completed features
- It makes inconsistent architecture choices

### Solution: Persistent engineering memory

```
AI:  "What database are we using and why?"
MCP: memory_recall("database") →
     "PostgreSQL 16 — chosen for JSONB support, full-text search,
      and managed hosting on DigitalOcean. Decided in sprint 3.
      Prisma 6 is the ORM. 19 models, 14 enums. Last migration: 2026-07-01."
```

### Problem: Context switching between projects

Without SmartDev MCP, managing multiple codebases means:
- Manually re-explaining project structure each time
- No cross-project knowledge
- Duplicate architecture decisions

### Solution: Multi-project enterprise registry

```
AI:  enterprise_project_switch({ id: "my-new-app" })
MCP: "Active project: My New App — React + Node.js + MongoDB
      Roadmap: 4 items | Debt: 2 open | Team: 3 members"
```

### Quantified Value

| Before MCP | After MCP |
|-----------|----------|
| AI re-reads 50+ files per session | Reads `.smartdev/memory/` once |
| Inconsistent naming across features | `memory_recall("coding-standards")` |
| No deployment knowledge | `ops_deploy_checklist` + `cloud_deployment_guide` |
| Manual security review | `security_owasp_check` + `security_dependency_scan` |
| No test coordination | `test_run_all` + `test_quality_report` |
| Manual architecture docs | ADRs auto-stored via `enterprise_adr_create` |
| One project at a time | Unlimited projects, instant switching |

---

## Developer FAQ

**Q: Can I add my own plugin?**

Yes. Implement `MCPPlugin` interface and add to `ALL_PLUGINS` in `src/index.ts`:
```typescript
export const myPlugin: MCPPlugin = {
  name: 'my-plugin',
  version: '1.0.0',
  description: 'My custom plugin',
  capabilities: {
    tools: [{
      name: 'my_tool',
      description: 'Does something',
      category: 'custom',
      inputSchema: z.object({ input: z.string() }),
      handler: async (input, ctx) => ({
        content: [{ type: 'text', text: `Done: ${input.input}` }]
      }),
    }],
  },
  async initialize(ctx) { ctx.logger.info('My plugin ready'); },
};
```

**Q: Can I run multiple profiles simultaneously?**

Not with a single server instance — each process loads one profile. But you can run two instances on different ports:
```bash
# Terminal 1: MerePath development
node dist/index.js --transport http --port 3100 --profile merepath

# Terminal 2: Security-only for audit
node dist/index.js --transport http --port 3101 --profile security
```

**Q: How do I persist AI memory across sessions?**

Memory is automatically persisted in `.smartdev/memory/<project>/` as JSON files. It survives server restarts. Commit the `.smartdev/` directory to Git to share memory with your team (but add `.smartdev/*.env` to `.gitignore`).

**Q: Is the MCP server itself secure?**

- All terminal commands are allow-listed (no arbitrary shell)
- File operations are sandboxed to `MCP_WORKSPACE_PATH`
- Secrets are read from env, never logged
- Auth can be enabled via `MCP_AUTH_ENABLED=true` + `MCP_AUTH_SECRET`
- Run with `--profile minimal` if you want maximum restriction

**Q: How do I update an existing plugin?**

Plugin versions are in the plugin file itself. Increment `version:` and rebuild. The plugin manager will log the new version on startup.

**Q: Can I use this without MerePath?**

Yes — MerePath is just the first registered project. Point `MCP_WORKSPACE_PATH` to any project, register it with `workspace_register`, and use any profile except `merepath` (which includes MerePath-specific domain tools).

---

*SmartDev MCP Enterprise Platform v5.0 — built with ❤️ for the MerePath ecosystem*
