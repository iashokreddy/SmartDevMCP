# SmartDev MCP — Complete Capabilities Reference

> **Version:** 5.0.0 · **Plugins:** 20 · **Tools:** 174  
> **Server:** `http://localhost:3100` (HTTP/SSE) or `stdio` (IDE)

---

## Table of Contents

1. [What It Is](#what-it-is)
2. [How to Start & Connect](#how-to-start--connect)
3. [Selective Plugin Loading](#selective-plugin-loading) ← **Choose your capabilities**
4. [Access & Permissions Required](#access--permissions-required)
5. [Plugin Capabilities — All 174 Tools](#plugin-capabilities)
6. [Prompts (9 total)](#prompts)
7. [Resources (3 total)](#resources)
8. [Configuration Reference](#configuration-reference)
9. [Quick Reference](#quick-reference--most-used-tools)

---

## What It Is

SmartDev MCP is an **Enterprise AI Software Engineering Platform** built on the [Model Context Protocol](https://modelcontextprotocol.io). It gives AI assistants (Claude, GitHub Copilot, Cursor) direct, structured access to your development environment — file system, terminal, Git, Docker, PostgreSQL, deployment, security scanning, and more.

Built for the MerePath ride-hailing platform but fully reusable — future projects need only configuration.

See [docs/HOW_IT_WAS_BUILT.md](docs/HOW_IT_WAS_BUILT.md) for full development history, technology decisions, and architecture deep-dive.

---

## How to Start & Connect


### Start the server

```bash
cd d:/MyData/merepath-dev-mcp

npm run dev              # Development (auto-reload)
npm run start:http       # HTTP mode → http://localhost:3100
npm run start:stdio      # STDIO mode (for IDE/editor)
```

### VS Code / Cursor — `.vscode/mcp.json`

```json
{
  "servers": {
    "smartdev": {
      "command": "node",
      "args": ["d:/MyData/merepath-dev-mcp/dist/index.js", "--transport", "stdio"],
      "env": { "MCP_WORKSPACE_PATH": "d:/MyData/merePath" }
    }
  }
}
```

### Claude Desktop — `claude_desktop_config.json`

```json
{
  "mcpServers": {
    "smartdev": {
      "command": "node",
      "args": ["d:/MyData/merepath-dev-mcp/dist/index.js", "--transport", "stdio"],
      "env": { "MCP_WORKSPACE_PATH": "d:/MyData/merePath" }
    }
  }
}
```

### HTTP Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check + uptime |
| `/info` | GET | Plugin/tool counts |
| `/sse` | GET | SSE stream (MCP protocol) |
| `/message` | POST | Send MCP JSON-RPC messages |

---

## Selective Plugin Loading

You don't have to load all 174 tools. Choose exactly what the AI can access.

### Built-in Profiles

| Profile | Plugins | ~Tools | Best For |
|---------|---------|--------|---------|
| `minimal` | 3 | ~15 | Read-only pair programming, low overhead |
| `developer` | 11 | ~75 | Day-to-day feature development |
| `devops` | 11 | ~80 | CI/CD, deployment, cloud operations |
| `security` | 4 | ~25 | Security audit, OWASP review only |
| `testing` | 6 | ~40 | QA sessions, accessibility review |
| `enterprise` | 19 | ~168 | Full platform minus domain tools |
| `merepath` | 18 | ~160 | MerePath full-stack development |
| `all` | 20 | 174 | Everything — **default** |

### How to Set a Profile

**CLI flag:**
```bash
node dist/index.js --transport http --profile developer
node dist/index.js --transport stdio --profile security
```

**Environment variable:**
```bash
MCP_PROFILE=devops npm run start:http
```

**Config file** (`.smartdev/plugins.json` in your workspace):
```json
{ "profile": "developer" }
```

### Explicit Plugin List

Load only specific plugins by name:
```bash
# CLI
node dist/index.js --plugins filesystem,terminal,github,devsecops

# .env
MCP_PLUGINS=filesystem,terminal,github,devsecops

# .smartdev/plugins.json
{ "enabledPlugins": ["filesystem", "terminal", "github", "devsecops"] }
```

### Available Plugin Names

| Plugin Name | Description |
|-------------|-------------|
| `smartdev-platform` | Workspace, AI memory, observability, secrets |
| `autonomous-agent` | Task planning, quality gates, code analysis |
| `smartdev-doctor` | Health checks, project certification |
| `smartdev-production-ops` | Deployment, incidents, release management |
| `smartdev-enterprise` | Multi-project, roadmap, BI, team, ADRs |
| `plugin-marketplace` | Browse and install plugins |
| `cloud-platform` | AWS/Azure/GCP/K8s IaC generation |
| `devsecops` | CVE scan, OWASP, secrets, compliance |
| `enterprise-testing` | Test coordination and quality reports |
| `hello` | Example/test plugin |
| `filesystem` | Read/write/search files |
| `terminal` | npm, git, docker commands |
| `github` | Clone, commit, push, PR |
| `docker` | Build, compose, logs |
| `postgresql` | Query, schema, Prisma |
| `playwright` | E2E tests, screenshots |
| `project-analysis` | Architecture detection |
| `code-generators` | Screens, components, APIs |
| `quality-deploy` | Lint, typecheck, bundle |
| `merepath-business` | Ride, fare, UPI domain tools |

### Priority Order

```
CLI --plugins  >  CLI --profile  >  MCP_PLUGINS env  >  MCP_PROFILE env  >  .smartdev/plugins.json  >  all (default)
```

---

## Access & Permissions Required

### Roles

| Role | Access Level |
|------|-------------|
| `admin` | Full access to all tools (`*`) |
| `developer` | Code, terminal, git, docker, DB read |
| `reviewer` | Filesystem read + analysis only |
| `viewer` | Filesystem read only |
| `ci` | Terminal, tests, docker build |

### Permission Scopes

| Permission | What It Allows | Tools That Require It |
|-----------|---------------|----------------------|
| `filesystem:read` | Read any file in workspace | `fs_read_file`, `fs_list_directory`, all analysis tools |
| `filesystem:write` | Create / modify / delete files | `fs_write_file`, `fs_replace_text`, `fs_delete`, all code generators |
| `terminal:execute` | Run shell commands (allow-list enforced) | `terminal_execute`, all build/test/lint tools |
| `database:read` | Run SELECT queries | `pg_query`, `pg_schema` |
| `database:write` | Migrations, mutations, seed, backup | `pg_prisma_migrate`, `pg_prisma_seed`, `pg_backup` |
| `docker:manage` | Build images, run/stop containers | `docker_build`, `docker_run`, `docker_compose` |
| `github:read` | Clone, diff, status | `github_clone`, `github_status`, `github_diff` |
| `github:write` | Commit, push, create branches/PRs | `github_commit`, `github_push`, `github_create_branch` |
| `deploy:execute` | Trigger deployments, run checklists | `deploy_android_build`, `deploy_docker_build` |
| `*` | Admin wildcard | `doctor_certify`, `ops_readiness_score` |

### Required Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MCP_WORKSPACE_PATH` | **Yes** | `cwd` | Path to the project root |
| `MCP_TRANSPORT` | No | `stdio` | `stdio` or `http` |
| `MCP_PORT` | No | `3100` | HTTP server port |
| `MCP_LOG_LEVEL` | No | `info` | `debug / info / warn / error` |
| `MCP_AUTH_ENABLED` | No | `false` | Enable bearer token auth |
| `MCP_AUTH_SECRET` | If auth enabled | — | Bearer token value |

---

## Plugin Capabilities

---

### 1. smartdev-platform v2.0 — 10 tools

Core platform: multi-project workspace, persistent AI memory, knowledge base, observability, secrets validation.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `workspace_register` | Register a project; auto-detects type (turborepo, expo, express) and tech stack | `filesystem:read` | `{ "path": "d:/MyData/merePath", "name": "merepath" }` |
| `workspace_switch` | Switch active project context | — | `{ "id": "merepath" }` |
| `workspace_list` | List all projects with type, path, active indicator | — | `{}` |
| `memory_remember` | Store a persistent engineering note (survives restarts) | — | `{ "key": "db-choice", "content": "PostgreSQL 16 for JSONB support", "category": "architecture" }` |
| `memory_recall` | Retrieve memory by exact key or fuzzy search | — | `{ "query": "database" }` |
| `memory_summary` | Summary of all memories grouped by category | — | `{}` |
| `observability_stats` | Tool usage stats — call counts, avg duration, error rates | — | `{}` |
| `observability_history` | Recent tool execution log with timestamps | — | `{ "limit": 20 }` |
| `secrets_validate` | Verify required env vars are set (values hidden) | — | `{ "keys": ["DATABASE_URL", "JWT_SECRET"] }` |
| `secrets_list` | List stored secret key names (values never shown) | — | `{}` |

**Memory categories:** `architecture` · `database` · `api-contracts` · `coding-standards` · `milestones` · `issues` · `technical-debt` · `decisions` · `roadmap` · `general`

---

### 2. autonomous-agent v3.0 — 7 tools

Orchestration, task planning, quality gates, code analysis, self-diagnosis.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `agent_plan` | Create an execution plan for common workflows | — | `{ "type": "generate-feature", "params": { "name": "ride-history" } }` |
| `agent_plan_custom` | Create a custom plan with tasks, complexity, and dependencies | — | `{ "title": "Add UPI", "tasks": [{ "title": "Create model", "complexity": "moderate" }] }` |
| `agent_plan_status` | Check progress of any plan (per-task status) | — | `{ "planId": "plan-123" }` |
| `agent_quality_check` | Run TypeScript compile + tests + Docker — all quality gates | `terminal:execute` | `{ "gate": "typescript:api" }` |
| `agent_analyze_code` | Dead code, large files, complexity, duplicate patterns, missing tests | `filesystem:read` | `{ "path": "packages/api/src" }` |
| `agent_diagnose` | Diagnose a described problem — checks logs, errors, tests, suggests fixes | `filesystem:read`, `terminal:execute` | `{ "problem": "API 500 on /rides" }` |
| `agent_capabilities` | List all 174 tools grouped by plugin | — | `{}` |

**Workflow types for `agent_plan`:** `generate-feature` · `generate-api` · `generate-screen` · `fix-and-verify` · `full-validate` · `deploy-prepare`

---

### 3. smartdev-doctor v2.0 — 7 tools

Project health certification. Run before every release or major milestone.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `doctor_run_full` | ALL checks: TypeScript, tests, security, DB, Docker — scores per category (0–100) | `terminal:execute`, `filesystem:read` | `{}` |
| `doctor_typescript` | TypeScript compilation for a specific package | `terminal:execute` | `{ "package": "api" }` — options: `api / app / realtime / admin / mcp` |
| `doctor_tests` | Run all test suites, report pass/fail counts | `terminal:execute` | `{}` |
| `doctor_security` | JWT config, hardcoded secrets, missing Helmet.js / rate-limit | `filesystem:read` | `{}` |
| `doctor_database` | Prisma schema validity, migration status, DB connectivity | `terminal:execute` | `{}` |
| `doctor_repair` | Auto-fix safe issues: missing tsconfig.json, malformed JSON, bad .gitignore | `filesystem:write` | `{}` |
| `doctor_certify` | Full certification — passes only if zero critical issues | `terminal:execute`, `filesystem:read`, `*` | `{}` |

---

### 4. smartdev-production-ops v2.0 — 27 tools

Full production lifecycle: environments, deployments, DB, health monitoring, logs, incidents, releases, BI.

| Category | Tool | What It Does |
|----------|------|-------------|
| **Environment** | `ops_env_validate` | Check all required env vars for development / staging / production |
| | `ops_env_compare` | Diff env vars between two environments |
| **Deployment** | `ops_deploy_checklist` | Pre-deployment checklist for target environment |
| | `ops_deploy_android_build` | Android AAB release build instructions (EAS + signing) |
| | `ops_deploy_docker_build` | Build + tag Docker images |
| | `ops_deploy_version` | Bump version in package.json and app.json |
| **Database** | `ops_db_backup` | Generate `pg_dump` backup command |
| | `ops_db_restore` | Generate restore command from backup file |
| | `ops_db_health` | DB connectivity, table counts, slow query log |
| | `ops_db_migration_validate` | Confirm all Prisma migrations are applied |
| **Health** | `ops_health_check` | API server, realtime server, Redis, PostgreSQL health |
| **Logs** | `ops_logs_view` | Recent application logs from running containers |
| | `ops_logs_errors` | Filter logs for ERROR-level entries only |
| **Security** | `ops_security_scan` | Comprehensive security scan (secrets, JWT, headers) |
| | `ops_security_dependency_audit` | npm audit — CVEs by severity |
| **Performance** | `ops_perf_bundle_size` | JavaScript bundle size analysis |
| **Playwright** | `ops_playwright_smoke` | Smoke E2E tests against a running app |
| | `ops_playwright_screenshot` | Screenshots of key app screens |
| **Incidents** | `ops_incident_detect` | Detect active incidents (API down, DB issues) |
| | `ops_incident_diagnose` | Root cause analysis for a detected incident |
| **Release** | `ops_release_notes` | Generate release notes from git log |
| | `ops_release_checklist` | Pre-release gate (code freeze → smoke tests) |
| **Business** | `ops_business_dashboard` | DAU, rides, revenue, payment success rates |
| **Observability** | `ops_observability_status` | Metrics, tracing, alerting summary |
| **Backup** | `ops_backup_schedule` | Configure automated backup schedule |
| **Automation** | `ops_automation_report` | Daily / weekly / monthly reports |
| **Readiness** | `ops_readiness_score` | Score across 6 dimensions: Production, Operations, Security, Performance, Deployment, Maintainability |

---

### 5. smartdev-enterprise v5.0 — 30 tools

Enterprise lifecycle: unlimited projects with architecture, team, roadmap, debt, approvals, ADRs, BI dashboards.

#### Multi-Project Management

| Tool | What It Does | Example |
|------|-------------|---------|
| `enterprise_project_create` | Create project with full lifecycle tracking | `{ "id": "myapp", "name": "My App", "path": "/path" }` |
| `enterprise_project_list` | List all projects — status, roadmap progress, debt, team size | `{ "status": "active" }` |
| `enterprise_project_switch` | Switch active project | `{ "id": "myapp" }` |
| `enterprise_project_info` | Full detail — roadmap, tech debt, team, pipelines, history | `{}` |
| `enterprise_coding_standards` | Set / view project coding standards | `{ "action": "set", "standards": { "maxLine": 120 } }` |

#### Roadmap & Debt

| Tool | What It Does |
|------|-------------|
| `enterprise_roadmap_add` | Add roadmap item with priority, estimated days, due date |
| `enterprise_roadmap_view` | View roadmap filtered by status / priority |
| `enterprise_debt_add` | Track tech debt with severity (`low/medium/high/critical`), area, status |
| `enterprise_debt_view` | View open debt items (color-coded by severity) |

#### Project History

| Tool | What It Does |
|------|-------------|
| `enterprise_history_add` | Record journal entry — type: `milestone / deployment / incident / decision / release` |
| `enterprise_history_view` | View chronological project journal |

#### Team & Approvals

| Tool | What It Does | Example |
|------|-------------|---------|
| `enterprise_team_add` | Add team member with role (`admin/developer/reviewer/viewer`) | `{ "id": "ashok", "name": "Ashok", "role": "admin" }` |
| `enterprise_pipeline_add` | Register a deployment pipeline (steps, environment) | `{ "name": "Prod Deploy", "environment": "production", "steps": ["build", "test", "deploy"] }` |
| `enterprise_approval_create` | Create approval request for sensitive ops (deployment, deletion, schema-change, release, pr-merge) | `{ "type": "deployment", "title": "Deploy v2.0", "requestedBy": "ashok", "reviewers": ["reviewer1"] }` |
| `enterprise_approval_vote` | Vote approve / reject on a pending approval | `{ "approvalId": "apr-123", "reviewer": "reviewer1", "vote": "approve" }` |
| `enterprise_approvals_list` | List approvals by project or status | `{ "status": "pending" }` |

#### Audit, Notes, ADRs

| Tool | What It Does |
|------|-------------|
| `enterprise_audit_log` | Record audit entry (who did what, success/failure) |
| `enterprise_audit_list` | View audit history |
| `enterprise_note_create` | Create engineering note with author and tags |
| `enterprise_notes_list` | List notes for a project |
| `enterprise_adr_create` | Create Architecture Decision Record — context, decision, consequences |
| `enterprise_adrs_list` | List ADRs with status (`proposed/accepted/deprecated/superseded`) |

#### Business Intelligence

| Tool | What It Does |
|------|-------------|
| `enterprise_bi_velocity` | Dev velocity — features delivered, bugs, deployments, lead time, sprint metrics |
| `enterprise_bi_business` | Business metrics — DAU, rides, revenue, UPI/QR success rates, ratings |
| `enterprise_bi_performance` | API P50/P95/P99, DB query time, realtime latency, cache rates |
| `enterprise_bi_cost` | Monthly infrastructure cost and scaling projections |
| `enterprise_bi_record` | Record daily business metrics |

#### Reports

| Tool | What It Does |
|------|-------------|
| `enterprise_self_improve` | Analyse usage patterns → suggest new plugins, refactoring, architecture improvements |
| `enterprise_readiness_report` | Full enterprise readiness report — all plugins, SDK, CLI, security |
| `enterprise_capability_matrix` | Versioned capability matrix (v1.0 → v5.0) |

---

### 6. plugin-marketplace v5.0 — 5 tools

Install and manage integrations from a registry of 12 pre-built plugins.

#### Plugin Registry

| ID | Category | Description |
|----|----------|-------------|
| `smartdev-stripe` | payments | Stripe subscriptions, webhooks, invoices |
| `smartdev-slack` | notifications | Deployment alerts to Slack |
| `smartdev-jira` | project-management | Sync roadmap with Jira |
| `smartdev-sentry` | monitoring | Auto-create debt from Sentry errors |
| `smartdev-datadog` | observability | APM metrics and dashboards |
| `smartdev-aws` | cloud | AWS ECS/RDS Terraform IaC |
| `smartdev-azure` | cloud | Azure Container Apps Bicep IaC |
| `smartdev-k8s` | orchestration | Helm charts + K8s management |
| `smartdev-openai` | ai | AI-powered code review |
| `smartdev-firebase-admin` | mobile | Firebase user management + FCM |
| `smartdev-graphql` | api | GraphQL schema from Prisma |
| `smartdev-react-native-ui` | mobile-ui | Animated RN components + charts |

| Tool | What It Does | Example |
|------|-------------|---------|
| `marketplace_browse` | Browse by category or search | `{ "category": "cloud" }` |
| `marketplace_install` | Install a plugin (server restart required to activate) | `{ "id": "smartdev-slack" }` |
| `marketplace_uninstall` | Remove an installed plugin | `{ "id": "smartdev-slack" }` |
| `marketplace_update` | Update one or all plugins | `{ "id": "smartdev-aws" }` or `{}` for all |
| `marketplace_installed` | List currently installed plugins | `{}` |

---

### 7. cloud-platform v5.0 — 8 tools

Generate IaC and deployment docs for every major cloud provider.

**Supported:** AWS · Azure · GCP · DigitalOcean · Render · Railway · Fly.io · Kubernetes · Docker Swarm · Self-hosted

| Tool | What It Does | Example |
|------|-------------|---------|
| `cloud_generate_iac` | Generate Terraform (AWS), Bicep (Azure), gcloud (GCP), doctl (DO), K8s YAML, Swarm Compose | `{ "provider": "aws", "components": ["api", "database", "redis"] }` |
| `cloud_deployment_guide` | Step-by-step deployment guide for a provider | `{ "provider": "digitalocean" }` |
| `cloud_cost_estimate` | Monthly cost for startup / growth / enterprise | `{ "provider": "digitalocean", "scale": "startup" }` |
| `cloud_checklist` | Pre-deployment checklist (env, Docker, DB, SSL, monitoring) | `{ "provider": "render" }` |
| `cloud_compare` | Side-by-side provider comparison (region, cost, features) | `{}` |
| `cloud_nginx_config` | Nginx reverse proxy config for API + Realtime + Admin + SSL | `{ "domain": "merepath.in", "ssl": true }` |
| `cloud_github_actions` | Full GitHub Actions CI/CD workflow for provider + registry | `{ "provider": "digitalocean", "registry": "ghcr" }` |
| `cloud_ssl_setup` | Let's Encrypt + Certbot SSL setup guide | `{ "domain": "merepath.in", "email": "admin@merepath.in" }` |

---

### 8. devsecops v5.0 — 8 tools

Security integrated into every workflow.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `security_dependency_scan` | `npm audit` — CVEs by severity (critical/high/moderate/low) | `terminal:execute` | `{ "fix": false }` |
| `security_secret_scan` | Scan TS/JS/JSON/env files for hardcoded API keys, passwords, Firebase config, JWT secrets, AWS keys | `filesystem:read` | `{}` |
| `security_owasp_check` | OWASP Top 10 (A01–A10) assessment of the codebase | `filesystem:read` | `{}` |
| `security_jwt_check` | Validate JWT_SECRET strength, expiry, NODE_ENV from .env | — | `{ "envPath": ".env" }` |
| `security_container_scan` | Dockerfile checks: non-root user, multi-stage build, minimal base, no hardcoded secrets, HEALTHCHECK | `filesystem:read` | `{}` |
| `security_permission_check` | Validate Express route auth — unprotected mutations, RBAC, rate limiting | `filesystem:read` | `{}` |
| `security_compliance_report` | OWASP Mobile Top 10 · GDPR · PCI-DSS compliance reports | — | `{ "standard": "all" }` |
| `security_api_scan` | Scan route files for `eval()`, SQL concat, unprotected DELETE/PUT/POST | `filesystem:read` | `{ "apiDir": "packages/api/src" }` |

---

### 9. enterprise-testing v5.0 — 8 tools

Coordinate all test types and generate quality reports.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `test_run_all` | Full test suite (`npm test`) — parse pass/fail counts | `terminal:execute` | `{ "verbose": false }` |
| `test_unit` | Unit tests for a package | `terminal:execute` | `{ "package": "api" }` |
| `test_integration` | Integration tests, optionally filtered to a suite | `terminal:execute` | `{ "suite": "auth" }` |
| `test_api_validation` | Validate all API endpoints vs expected HTTP status codes | — | `{}` |
| `test_performance` | Generate k6 load test plan + script (smoke/load/stress/soak/spike) | — | `{ "target": "http://localhost:4000", "vusers": 50 }` |
| `test_accessibility` | WCAG 2.1 AA checklist + TalkBack / VoiceOver test guide | — | `{ "app": "passenger" }` |
| `test_regression` | Full regression gate — blocks release on any failure | `terminal:execute` | `{}` |
| `test_quality_report` | Quality + coverage report — test counts per suite, TS strict, ESLint, docs | — | `{}` |

---

### 10. filesystem v1.0 — 8 tools

All file and directory operations within the workspace.

| Tool | What It Does | Permissions |
|------|-------------|-------------|
| `fs_read_file` | Read file contents | `filesystem:read` |
| `fs_write_file` | Create or overwrite a file | `filesystem:write` |
| `fs_replace_text` | Replace a specific string in a file (safe targeted edit) | `filesystem:write` |
| `fs_search_files` | Search files by content pattern (supports regex) | `filesystem:read` |
| `fs_list_directory` | List files and subdirectories | `filesystem:read` |
| `fs_create_directory` | Create directory (including parents) | `filesystem:write` |
| `fs_delete` | Delete file or directory | `filesystem:write` |
| `fs_rename` | Rename or move a file | `filesystem:write` |

**Security:** Path traversal (`../`) is blocked — all paths must be within the workspace.

---

### 11. terminal v1.0 — 4 tools

Run shell commands. Only explicitly allowed commands can execute.

**Allowed:** `npm` · `npx` · `pnpm` · `yarn` · `git` · `prisma` · `docker` · `docker-compose` · `expo` · `node` · `tsc` · `eslint` · `jest` · `vitest`

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `terminal_execute` | Run any allowed command | `terminal:execute` | `{ "command": "npm run build", "cwd": "packages/api" }` |
| `terminal_npm` | Run npm scripts | `terminal:execute` | `{ "args": "run build", "cwd": "packages/api" }` |
| `terminal_git` | Run git commands | `terminal:execute` | `{ "args": "log --oneline -10" }` |
| `terminal_prisma` | Run Prisma commands | `terminal:execute`, `database:write` | `{ "args": "migrate dev --name add-rating" }` |

---

### 12. github v1.0 — 7 tools

Git repository operations.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `github_clone` | Clone a repository | `github:read`, `filesystem:write` | `{ "url": "https://github.com/org/repo.git" }` |
| `github_status` | Show working tree status | `github:read` | `{}` |
| `github_commit` | Stage all + commit | `github:write` | `{ "message": "feat: add ride history" }` |
| `github_push` | Push to remote | `github:write` | `{ "branch": "main" }` |
| `github_pull` | Pull latest | `github:write` | `{}` |
| `github_create_branch` | Create + checkout branch | `github:write` | `{ "branch": "feature/ride-history" }` |
| `github_diff` | Show uncommitted changes | `github:read` | `{ "staged": false }` |

---

### 13. docker v1.0 — 7 tools

Container lifecycle management.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `docker_build` | Build a Docker image | `docker:manage` | `{ "tag": "merepath/api:latest", "dockerfile": "packages/api/Dockerfile" }` |
| `docker_run` | Run a container | `docker:manage` | `{ "image": "merepath/api:latest", "port": "4000:4000" }` |
| `docker_compose` | Run `docker-compose up/down/restart` | `docker:manage` | `{ "action": "up", "file": "docker-compose.yml" }` |
| `docker_ps` | List running containers | — | `{}` |
| `docker_logs` | View container logs | — | `{ "container": "merepath_api", "tail": 100 }` |
| `docker_restart` | Restart a container | `docker:manage` | `{ "container": "merepath_api" }` |
| `docker_stop` | Stop a container | `docker:manage` | `{ "container": "merepath_api" }` |

---

### 14. postgresql v1.0 — 6 tools

PostgreSQL and Prisma database operations.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `pg_query` | Execute SQL and return results | `database:read` | `{ "sql": "SELECT COUNT(*) FROM users" }` |
| `pg_schema` | Inspect tables, columns, indexes, foreign keys | `database:read` | `{ "table": "rides" }` |
| `pg_backup` | Generate `pg_dump` backup command | `database:write` | `{ "outputFile": "backup-2026-07-07.sql" }` |
| `pg_restore` | Generate restore command | `database:write` | `{ "backupFile": "backup-2026-07-07.sql" }` |
| `pg_prisma_migrate` | Run Prisma migrations | `database:write`, `terminal:execute` | `{ "name": "add-vehicle", "mode": "dev" }` |
| `pg_prisma_seed` | Run the Prisma seed file | `database:write`, `terminal:execute` | `{}` |

---

### 15. playwright v1.0 — 5 tools

End-to-end testing and browser automation.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `playwright_install` | Install browsers (chromium/firefox/webkit) | `terminal:execute` | `{ "browser": "chromium" }` |
| `playwright_run_tests` | Run Playwright test files | `terminal:execute` | `{ "testFile": "tests/ride-booking.spec.ts" }` |
| `playwright_screenshot` | Capture screenshot of a URL | `terminal:execute` | `{ "url": "http://localhost:5173", "output": "admin.png" }` |
| `playwright_accessibility` | Run Axe accessibility scan on a page | `terminal:execute` | `{ "url": "http://localhost:5173" }` |
| `playwright_test_report` | Open last HTML test report | `terminal:execute` | `{}` |

---

### 16. project-analysis v1.0 — 4 tools

Understand project structure without reading every file.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `project_analyze` | Auto-detect type, tech stack, key files, test setup, dependency summary | `filesystem:read` | `{ "path": "d:/MyData/merePath" }` |
| `project_architecture_map` | Text-based architecture diagram from folder structure | `filesystem:read` | `{}` |
| `project_detect_dependencies` | Parse all `package.json` files to map dependencies + versions | `filesystem:read` | `{}` |
| `project_find_unused_files` | Find TS/JS files that are never imported | `filesystem:read` | `{ "path": "packages/api/src" }` |

---

### 17. code-generators v1.0 — 7 tools

Scaffold production-ready code following MerePath conventions.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `generate_screen` | Full Expo screen with layout, theming, navigation | `filesystem:write` | `{ "name": "RideHistory", "app": "passenger" }` |
| `generate_component` | Reusable React Native component with theming | `filesystem:write` | `{ "name": "RatingCard" }` |
| `generate_hook` | Custom React hook with loading/error state | `filesystem:write` | `{ "name": "useRideHistory" }` |
| `generate_redux_slice` | Redux Toolkit slice with actions and reducers | `filesystem:write` | `{ "name": "rideHistory" }` |
| `generate_react_query_hook` | React Query hook for an API endpoint | `filesystem:write` | `{ "name": "useRides", "endpoint": "/api/v1/rides" }` |
| `generate_api_module` | Full Express module — router, controller, service, validator, tests | `filesystem:write` | `{ "name": "notifications" }` |
| `generate_prisma_model` | Prisma schema model with common fields | `filesystem:write` | `{ "name": "Notification" }` |

---

### 18. quality-deploy v1.0 — 8 tools

Code quality and deployment preparation.

| Tool | What It Does | Permissions | Example |
|------|-------------|-------------|---------|
| `quality_typecheck` | `tsc --noEmit` on a package | `terminal:execute` | `{ "package": "api" }` |
| `quality_lint` | ESLint on a directory | `terminal:execute` | `{ "path": "packages/api/src" }` |
| `quality_bundle_size` | JS bundle size — flag large dependencies | `terminal:execute` | `{}` |
| `quality_dependency_audit` | Outdated packages + CVEs | `terminal:execute` | `{}` |
| `deploy_environment_validate` | Validate all env vars for a target | `filesystem:read` | `{ "environment": "production" }` |
| `deploy_android_build` | Android AAB build instructions via EAS | — | `{ "profile": "production" }` |
| `deploy_docker_build` | Build Docker images for all services | `docker:manage`, `terminal:execute` | `{ "tag": "v1.2.0" }` |
| `deploy_production_checklist` | Comprehensive pre-production checklist | — | `{}` |

---

### 19. merepath-business v1.0 — 6 tools

MerePath domain-specific intelligence tools.

| Tool | What It Does | Example |
|------|-------------|---------|
| `merepath_ride_flow` | Diagram the complete ride lifecycle (request → match → accept → navigate → complete → pay) | `{}` |
| `merepath_fare_calculate` | Fare estimate for a route — distance, vehicle type, surge | `{ "distanceKm": 12.5, "vehicleType": "auto", "surgeFactor": 1.2 }` |
| `merepath_driver_matching` | Explain multi-factor driver assignment algorithm | `{}` |
| `merepath_socket_events` | All Socket.IO events for passenger, driver, and admin | `{}` |
| `merepath_api_overview` | Full API endpoint reference grouped by module | `{}` |
| `merepath_generate_test_data` | Seed data for rides, users, drivers, payments | `{ "rides": 50, "users": 20 }` |

---

### 20. hello v1.0 — 2 tools

Example/test plugin to verify MCP connection is working.

| Tool | What It Does | Example |
|------|-------------|---------|
| `hello_world` | Returns greeting + server version | `{ "name": "World" }` |
| `server_info` | Server name, version, plugin count, tool count, uptime | `{}` |

---

## Prompts

AI instruction templates — call by name to get a structured workflow.

| Prompt | Plugin | Arguments | Purpose |
|--------|--------|-----------|---------|
| `enterprise_sprint_plan` | enterprise | `requirements`, `duration_days` | Generate sprint plan with tasks, estimates, critical path |
| `enterprise_release_plan` | enterprise | `version`, `features` | Release plan with milestones, deployment sequence, rollback |
| `enterprise_test_strategy` | enterprise-testing | `feature` | Full test strategy (unit → E2E → performance → security) |
| `doctor_before_milestone` | doctor | — | Baseline health check before a milestone |
| `doctor_after_milestone` | doctor | — | Certify all changes are sound after a milestone |
| `ops_production_runbook` | production-ops | — | Generate production runbook |
| `ops_incident_response` | production-ops | — | Incident response playbook |
| `ops_operations_manual` | production-ops | — | Full operations manual |
| `hello_greeting` | hello | `name` | Simple greeting example |

---

## Resources

Read-only data the AI can reference at any time without a tool call.

| URI | Plugin | Description |
|-----|--------|-------------|
| `smartdev://memory/summary` | platform | All AI engineering memories for the current project |
| `smartdev://workspace/info` | platform | Active project and workspace metadata |
| `smartdev://hello/info` | hello | Server version and status |

---

## Configuration Reference

### `.env` (copy from `.env.example`)

```bash
MCP_PORT=3100
MCP_TRANSPORT=http           # stdio | http
MCP_LOG_LEVEL=info           # debug | info | warn | error
MCP_AUTH_ENABLED=false       # true for production
MCP_AUTH_SECRET=             # bearer token (only if auth enabled)
MCP_WORKSPACE_PATH=d:/MyData/merePath
```

### Timeouts

| Scenario | Timeout |
|----------|---------|
| Default tool calls | 30 seconds |
| Tests, builds, Docker | 120 seconds |
| Docker build | System default (no cap) |

---

## Quick Reference — Most Used Tools

```
# Project health
doctor_run_full

# Codebase analysis
agent_analyze_code  /  project_analyze

# Generate code
generate_screen  /  generate_component  /  generate_api_module

# Tests
test_run_all  /  doctor_tests  /  test_regression

# Security
security_dependency_scan  /  security_secret_scan  /  security_owasp_check

# Deploy
deploy_production_checklist  /  ops_readiness_score  /  doctor_certify

# AI Memory
memory_remember  /  enterprise_adr_create  /  enterprise_history_add

# Business Intelligence
enterprise_bi_business  /  enterprise_bi_velocity  /  enterprise_bi_cost

# Cloud IaC
cloud_generate_iac  /  cloud_deployment_guide  /  cloud_github_actions

# Planning
agent_plan  /  agent_plan_custom  /  enterprise_sprint_plan
```

---

*SmartDev MCP Enterprise Platform v5.0 · 20 plugins · 174 tools*  
*Repo: https://github.com/iashokreddy/SmartDevMCP*
