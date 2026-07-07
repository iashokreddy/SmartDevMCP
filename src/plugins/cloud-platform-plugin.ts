import { z } from 'zod';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

export const cloudPlatformPlugin: MCPPlugin = {
  name: 'cloud-platform',
  version: '5.0.0',
  description: 'SmartDev Cloud Platform: deploy to AWS, Azure, GCP, DigitalOcean, Render, Railway, Fly.io, Kubernetes, Docker Swarm. Generate IaC.',

  capabilities: {
    tools: [
      {
        name: 'cloud_generate_iac',
        description: 'Generate Infrastructure as Code (IaC) for the chosen cloud provider.',
        category: 'cloud',
        inputSchema: z.object({
          provider: z.enum(['aws', 'azure', 'gcp', 'digitalocean', 'kubernetes', 'docker-swarm']),
          format: z.enum(['terraform', 'bicep', 'cloudformation', 'pulumi', 'helm', 'docker-compose']).optional(),
          components: z.array(z.enum(['api', 'realtime', 'database', 'redis', 'nginx', 'ssl'])).optional(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          const components = input.components || ['api', 'realtime', 'database', 'redis'];
          const templates: Record<string, string> = {
            aws: generateAWSTerraform(components),
            azure: generateAzureBicep(components),
            gcp: generateGCPCloudRun(components),
            digitalocean: generateDigitalOcean(components),
            kubernetes: generateKubernetes(components),
            'docker-swarm': generateDockerSwarm(components),
          };
          return { content: [{ type: 'text', text: templates[input.provider] || 'Provider not supported' }] };
        },
      },
      {
        name: 'cloud_deployment_guide',
        description: 'Get a step-by-step deployment guide for a specific cloud provider.',
        category: 'cloud',
        inputSchema: z.object({
          provider: z.enum(['aws', 'azure', 'gcp', 'digitalocean', 'render', 'railway', 'flyio', 'kubernetes', 'self-hosted']),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: getDeploymentGuide(input.provider) }] };
        },
      },
      {
        name: 'cloud_cost_estimate',
        description: 'Estimate monthly cloud costs for MerePath on a specific provider.',
        category: 'cloud',
        inputSchema: z.object({
          provider: z.enum(['aws', 'azure', 'gcp', 'digitalocean', 'render', 'railway', 'flyio']),
          scale: z.enum(['startup', 'growth', 'enterprise']).optional().default('startup'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: getCostEstimate(input.provider, input.scale ?? 'startup') }] };
        },
      },
      {
        name: 'cloud_checklist',
        description: 'Get a pre-deployment checklist for a cloud provider.',
        category: 'cloud',
        inputSchema: z.object({
          provider: z.enum(['aws', 'azure', 'gcp', 'digitalocean', 'render', 'railway', 'flyio', 'kubernetes']),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: getDeploymentChecklist(input.provider) }] };
        },
      },
      {
        name: 'cloud_compare',
        description: 'Compare multiple cloud providers for MerePath deployment.',
        category: 'cloud',
        inputSchema: z.object({
          providers: z.array(z.string()).optional(),
        }),
        handler: async (_input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: getProviderComparison() }] };
        },
      },
      {
        name: 'cloud_nginx_config',
        description: 'Generate Nginx reverse proxy configuration for MerePath.',
        category: 'cloud',
        inputSchema: z.object({
          domain: z.string().describe('Your domain name (e.g. merepath.in)'),
          apiPort: z.number().optional().default(4000),
          realtimePort: z.number().optional().default(4001),
          adminPort: z.number().optional().default(5173),
          ssl: z.boolean().optional().default(true),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: generateNginxConfig(input.domain, input.apiPort ?? 4000, input.realtimePort ?? 4001, input.adminPort ?? 5173, input.ssl ?? true) }] };
        },
      },
      {
        name: 'cloud_github_actions',
        description: 'Generate GitHub Actions CI/CD workflow for a cloud provider.',
        category: 'cloud',
        inputSchema: z.object({
          provider: z.enum(['aws', 'azure', 'gcp', 'digitalocean', 'render', 'railway', 'flyio']),
          registry: z.enum(['ghcr', 'dockerhub', 'ecr', 'acr', 'gcr']).optional().default('ghcr'),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return { content: [{ type: 'text', text: generateGitHubActions(input.provider, input.registry ?? 'ghcr') }] };
        },
      },
      {
        name: 'cloud_ssl_setup',
        description: 'Generate SSL/TLS setup instructions (Let\'s Encrypt via Certbot).',
        category: 'cloud',
        inputSchema: z.object({
          domain: z.string(),
          email: z.string(),
        }),
        handler: async (input, _ctx: ExecutionContext): Promise<ToolResult> => {
          return {
            content: [{
              type: 'text',
              text: [
                `# SSL Setup for ${input.domain}`,
                '',
                '## Install Certbot',
                '```bash',
                'sudo apt update',
                'sudo apt install certbot python3-certbot-nginx -y',
                '```',
                '',
                '## Obtain Certificate',
                '```bash',
                `sudo certbot --nginx -d ${input.domain} -d api.${input.domain} -d realtime.${input.domain} --email ${input.email} --agree-tos --no-eff-email`,
                '```',
                '',
                '## Auto-Renew',
                '```bash',
                'sudo systemctl enable certbot.timer',
                'sudo systemctl start certbot.timer',
                '# Verify',
                'sudo certbot renew --dry-run',
                '```',
                '',
                '## Verify SSL Grade',
                `Visit: https://www.ssllabs.com/ssltest/analyze.html?d=${input.domain}`,
                'Target: A+ rating',
              ].join('\n'),
            }],
          };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext): Promise<void> {
    ctx.logger.info('Cloud Platform Plugin v5.0 initialized');
  },

  async shutdown(): Promise<void> {},
};

function getProviderComparison(): string {
  return [
    '# Cloud Provider Comparison — MerePath',
    '',
    '| Feature | AWS | Azure | GCP | DigitalOcean | Render | Railway | Fly.io |',
    '|---------|-----|-------|-----|-------------|--------|---------|--------|',
    '| India Region | ap-south-1 | centralindia | asia-south1 | BLR1 | ❌ | ❌ | BOM |',
    '| Managed PostgreSQL | RDS | Flexible | Cloud SQL | ✅ | ✅ | ✅ | ✅ |',
    '| Managed Redis | ElastiCache | Azure Cache | Memorystore | ✅ | ✅ | ✅ | ✅ |',
    '| Container Support | ECS/EKS | ACI/AKS | Cloud Run/GKE | App Platform | ✅ | ✅ | ✅ |',
    '| Auto-scaling | ✅ | ✅ | ✅ | Limited | ✅ | Limited | ✅ |',
    '| Free Tier | Limited | $200 credit | $300 credit | $200 credit | Free plan | $5 credit | Free plan |',
    '| Startup Cost (India) | ~$120/mo | ~$110/mo | ~$100/mo | ~$65/mo | ~$35/mo | ~$25/mo | ~$30/mo |',
    '| Complexity | High | High | Medium | Low | Very Low | Very Low | Low |',
    '| India Latency | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐⭐ |',
    '| IaC Support | Terraform/CDK | Bicep/ARM | Terraform/Deployment Manager | Terraform | ❌ | ❌ | fly.toml |',
    '',
    '## Recommendation for MerePath',
    '- **Startup/MVP**: DigitalOcean (BLR1 region, lowest cost, easy setup)',
    '- **Growth**: AWS ap-south-1 (best India coverage, full managed services)',
    '- **Enterprise**: AWS/Azure (compliance, SLA, support)',
    '- **Quick Deploy**: Render or Railway (git push to deploy)',
  ].join('\n');
}

// ==================== IaC Generators ====================

function generateAWSTerraform(components: string[]): string {
  return `# MerePath AWS Deployment — Terraform
# Provider: AWS | Format: Terraform HCL

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
  backend "s3" {
    bucket = "merepath-terraform-state"
    key    = "production/terraform.tfstate"
    region = "ap-south-1"
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" { default = "ap-south-1" }
variable "environment" { default = "production" }

# VPC
resource "aws_vpc" "merepath" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  tags = { Name = "merepath-vpc", Environment = var.environment }
}

# ECS Cluster
resource "aws_ecs_cluster" "merepath" {
  name = "merepath-\${var.environment}"
  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

${components.includes('api') ? `
# ECS Task — API
resource "aws_ecs_task_definition" "api" {
  family                   = "merepath-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  container_definitions = jsonencode([{
    name  = "api"
    image = "\${aws_ecr_repository.api.repository_url}:latest"
    portMappings = [{ containerPort = 4000, protocol = "tcp" }]
    environment = [
      { name = "NODE_ENV", value = "production" },
      { name = "PORT", value = "4000" }
    ]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"  = "/ecs/merepath-api"
        "awslogs-region" = var.aws_region
        "awslogs-stream-prefix" = "api"
      }
    }
  }])
}` : ''}

${components.includes('database') ? `
# RDS PostgreSQL
resource "aws_db_instance" "postgres" {
  identifier        = "merepath-db"
  engine            = "postgres"
  engine_version    = "16.2"
  instance_class    = "db.t3.medium"
  allocated_storage = 20
  storage_encrypted = true
  multi_az          = true
  db_name           = "merepath_prod"
  username          = "merepath_admin"
  password          = var.db_password
  skip_final_snapshot = false
  final_snapshot_identifier = "merepath-final-snapshot"
  tags = { Name = "merepath-postgres", Environment = var.environment }
}` : ''}

${components.includes('redis') ? `
# ElastiCache Redis
resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "merepath-redis"
  description          = "MerePath Redis Cache"
  node_type            = "cache.t3.small"
  num_cache_clusters   = 2
  at_rest_encryption_enabled  = true
  transit_encryption_enabled  = true
  automatic_failover_enabled  = true
  tags = { Name = "merepath-redis", Environment = var.environment }
}` : ''}

# ECR Repositories
resource "aws_ecr_repository" "api" {
  name                 = "merepath/api"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

# Outputs
output "api_ecr_url" { value = aws_ecr_repository.api.repository_url }
`;
}

function generateAzureBicep(components: string[]): string {
  return `// MerePath Azure Deployment — Bicep
// Target: Azure Container Apps + Azure Database for PostgreSQL

param location string = 'centralindia'
param environment string = 'production'
param appName string = 'merepath'

resource containerAppEnv 'Microsoft.App/managedEnvironments@2023-05-01' = {
  name: '\${appName}-\${environment}'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
    }
  }
}

${components.includes('api') ? `
resource apiContainerApp 'Microsoft.App/containerApps@2023-05-01' = {
  name: '\${appName}-api'
  location: location
  properties: {
    managedEnvironmentId: containerAppEnv.id
    configuration: {
      ingress: {
        external: true
        targetPort: 4000
        transport: 'http'
      }
    }
    template: {
      containers: [{
        name: 'api'
        image: 'ghcr.io/\${appName}/api:latest'
        resources: { cpu: json('0.5'), memory: '1Gi' }
        env: [
          { name: 'NODE_ENV', value: 'production' }
          { name: 'PORT', value: '4000' }
        ]
      }]
      scale: {
        minReplicas: 2
        maxReplicas: 10
        rules: [{
          name: 'http-scaling'
          http: { metadata: { concurrentRequests: '50' } }
        }]
      }
    }
  }
}` : ''}

${components.includes('database') ? `
resource postgresServer 'Microsoft.DBforPostgreSQL/flexibleServers@2023-06-01-preview' = {
  name: '\${appName}-postgres'
  location: location
  sku: { name: 'Standard_D2s_v3', tier: 'GeneralPurpose' }
  properties: {
    version: '16'
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Enabled' }
    highAvailability: { mode: 'ZoneRedundant' }
  }
}` : ''}

${components.includes('redis') ? `
resource redisCache 'Microsoft.Cache/redis@2023-08-01' = {
  name: '\${appName}-redis'
  location: location
  properties: {
    sku: { name: 'Standard', family: 'C', capacity: 1 }
    enableNonSslPort: false
    minimumTlsVersion: '1.2'
    redisConfiguration: { 'maxmemory-policy': 'allkeys-lru' }
  }
}` : ''}

output apiUrl string = apiContainerApp.properties.configuration.ingress.fqdn
`;
}

function generateGCPCloudRun(components: string[]): string {
  return `# MerePath GCP Deployment — Cloud Run
# Format: gcloud CLI commands + Cloud Run YAML

# Set project
gcloud config set project merepath-prod
gcloud config set run/region asia-south1

# Enable APIs
gcloud services enable run.googleapis.com cloudbuild.googleapis.com sql-admin.googleapis.com redis.googleapis.com

${components.includes('api') ? `
# Deploy API to Cloud Run
gcloud run deploy merepath-api \\
  --image gcr.io/merepath-prod/api:latest \\
  --platform managed \\
  --region asia-south1 \\
  --min-instances 1 \\
  --max-instances 20 \\
  --memory 512Mi \\
  --cpu 1 \\
  --port 4000 \\
  --allow-unauthenticated \\
  --set-env-vars NODE_ENV=production,PORT=4000` : ''}

${components.includes('database') ? `
# Cloud SQL PostgreSQL 16
gcloud sql instances create merepath-postgres \\
  --database-version=POSTGRES_16 \\
  --tier=db-custom-2-7680 \\
  --region=asia-south1 \\
  --availability-type=REGIONAL \\
  --backup-start-time=02:00 \\
  --enable-point-in-time-recovery \\
  --storage-size=20GB \\
  --storage-auto-increase` : ''}

${components.includes('redis') ? `
# Memorystore Redis
gcloud redis instances create merepath-redis \\
  --size=1 \\
  --region=asia-south1 \\
  --redis-version=redis_7_0 \\
  --tier=STANDARD_HA` : ''}

# Set up Cloud Armor WAF
gcloud compute security-policies create merepath-waf \\
  --description "MerePath WAF policy"
`;
}

function generateDigitalOcean(components: string[]): string {
  return `# MerePath DigitalOcean Deployment
# Recommended: App Platform + Managed DB + Managed Redis

# Install doctl
# brew install doctl  (macOS)
# snap install doctl  (Ubuntu)

doctl auth init

${components.includes('database') ? `
# Create Managed PostgreSQL
doctl databases create merepath-postgres \\
  --engine pg \\
  --version 16 \\
  --region blr1 \\
  --size db-s-2vcpu-4gb \\
  --num-nodes 2` : ''}

${components.includes('redis') ? `
# Create Managed Redis
doctl databases create merepath-redis \\
  --engine redis \\
  --version 7 \\
  --region blr1 \\
  --size db-s-1vcpu-1gb \\
  --num-nodes 1` : ''}

${components.includes('api') ? `
# Create Droplet for API (Docker)
doctl compute droplet create merepath-api \\
  --image docker-20-04 \\
  --size s-2vcpu-4gb \\
  --region blr1 \\
  --ssh-keys $(doctl compute ssh-key list --format ID --no-header)

# Or use App Platform (simpler):
# Create .do/app.yaml and deploy
cat > .do/app.yaml << 'EOF'
name: merepath
region: blr
services:
  - name: api
    dockerfile_path: packages/api/Dockerfile
    source_dir: /
    http_port: 4000
    instance_count: 2
    instance_size_slug: professional-xs
    envs:
      - key: NODE_ENV
        value: production
  - name: realtime
    dockerfile_path: packages/realtime/Dockerfile
    source_dir: /
    http_port: 4001
    instance_count: 1
    instance_size_slug: professional-xs
EOF

doctl apps create --spec .do/app.yaml` : ''}

# Load Balancer
doctl compute load-balancer create \\
  --name merepath-lb \\
  --region blr1 \\
  --forwarding-rules "entry_protocol:https,entry_port:443,target_protocol:http,target_port:4000"
`;
}

function generateKubernetes(components: string[]): string {
  return `# MerePath Kubernetes Deployment
# Includes: Deployments, Services, HPA, Ingress

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: merepath-api
  namespace: merepath
spec:
  replicas: 2
  selector:
    matchLabels:
      app: merepath-api
  template:
    metadata:
      labels:
        app: merepath-api
    spec:
      containers:
      - name: api
        image: ghcr.io/merepath/api:latest
        ports:
        - containerPort: 4000
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
        env:
        - name: NODE_ENV
          value: production
        - name: PORT
          value: "4000"
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: merepath-secrets
              key: DATABASE_URL
        livenessProbe:
          httpGet:
            path: /health
            port: 4000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 4000
          initialDelaySeconds: 5
          periodSeconds: 5

---
apiVersion: v1
kind: Service
metadata:
  name: merepath-api-svc
  namespace: merepath
spec:
  selector:
    app: merepath-api
  ports:
  - port: 80
    targetPort: 4000
  type: ClusterIP

---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: merepath-api-hpa
  namespace: merepath
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: merepath-api
  minReplicas: 2
  maxReplicas: 20
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70

---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: merepath-ingress
  namespace: merepath
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  tls:
  - hosts:
    - api.merepath.in
    secretName: merepath-tls
  rules:
  - host: api.merepath.in
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: merepath-api-svc
            port:
              number: 80
`;
}

function generateDockerSwarm(components: string[]): string {
  return `# MerePath Docker Swarm Deployment

version: "3.9"
services:
${components.includes('api') ? `
  api:
    image: ghcr.io/merepath/api:latest
    ports:
      - "4000:4000"
    environment:
      - NODE_ENV=production
      - PORT=4000
    secrets:
      - database_url
      - redis_url
      - jwt_secret
    deploy:
      replicas: 2
      update_config:
        parallelism: 1
        delay: 10s
        failure_action: rollback
      restart_policy:
        condition: on-failure
        max_attempts: 3
      resources:
        limits:
          cpus: "0.5"
          memory: 512M
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:4000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
` : ''}
${components.includes('realtime') ? `
  realtime:
    image: ghcr.io/merepath/realtime:latest
    ports:
      - "4001:4001"
    deploy:
      replicas: 2
      update_config:
        parallelism: 1
        delay: 10s
` : ''}
${components.includes('nginx') ? `
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx:/etc/nginx/conf.d:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    deploy:
      replicas: 1
      placement:
        constraints:
          - node.role == manager
` : ''}

secrets:
  database_url:
    external: true
  redis_url:
    external: true
  jwt_secret:
    external: true

# Init swarm:
# docker swarm init
# docker secret create database_url <(echo "postgresql://...")
# docker stack deploy -c docker-compose.swarm.yml merepath
`;
}

function getDeploymentGuide(provider: string): string {
  const guides: Record<string, string> = {
    'digitalocean': `# MerePath DigitalOcean Deployment Guide

## Prerequisites
- DigitalOcean account
- doctl CLI installed
- Docker images built and pushed

## Step 1: Infrastructure Setup
1. Create Managed PostgreSQL (BLR1 region)
2. Create Managed Redis (BLR1 region)
3. Note connection strings

## Step 2: Create Droplets
\`\`\`bash
doctl compute droplet create merepath-api \\
  --image docker-20-04 --size s-2vcpu-4gb --region blr1
\`\`\`

## Step 3: Configure Environment
- SSH to droplet
- Create .env.production with all secrets
- Never commit secrets to Git

## Step 4: Deploy with Docker Compose
\`\`\`bash
docker-compose -f docker-compose.prod.yml up -d
\`\`\`

## Step 5: Configure Nginx + SSL
- Install Nginx, Certbot
- Use cloud_nginx_config tool to generate config
- Run certbot for SSL

## Step 6: Set Up Monitoring
- Install Datadog agent or use DO monitoring
- Set up alerts for CPU > 80%, Memory > 85%

## Step 7: Configure Backups
- Enable automated DB backups (daily)
- Test restore procedure`,

    'render': `# MerePath Render Deployment Guide

## Step 1: Connect GitHub Repository
- Sign in at render.com
- Connect your GitHub repo

## Step 2: Create Web Services
- New → Web Service → Select repo
- API: Root=packages/api, Build=npm run build, Start=node dist/server.js
- Realtime: Root=packages/realtime, Build=npm run build

## Step 3: Create Managed PostgreSQL
- New → PostgreSQL → Select plan
- Note Internal Database URL

## Step 4: Create Redis
- New → Redis → Select plan

## Step 5: Set Environment Variables
- Add DATABASE_URL, REDIS_URL, JWT_SECRET, FIREBASE_*, GOOGLE_MAPS_KEY etc.

## Step 6: Deploy
- Auto-deploys on push to main
- Monitor Health Checks: /health endpoint

## Pricing (Starter)
- Web Service: $7/month
- PostgreSQL: $7/month
- Redis: $7/month
- Total: ~$21/month`,

    'railway': `# MerePath Railway Deployment Guide

## Step 1: Install Railway CLI
\`\`\`bash
npm install -g @railway/cli
railway login
\`\`\`

## Step 2: Initialize Project
\`\`\`bash
railway init
\`\`\`

## Step 3: Add Services
- railway add (PostgreSQL)
- railway add (Redis)

## Step 4: Deploy API
\`\`\`bash
cd packages/api
railway up
\`\`\`

## Step 5: Set Environment Variables
\`\`\`bash
railway variables set NODE_ENV=production
railway variables set JWT_SECRET=your-secret
\`\`\`

## Notes
- Railway auto-detects Node.js Dockerfile
- Free tier: $5 credit/month
- Starter: $20/month`,

    'flyio': `# MerePath Fly.io Deployment Guide

## Step 1: Install flyctl
\`\`\`bash
curl -L https://fly.io/install.sh | sh
fly auth login
\`\`\`

## Step 2: Create App
\`\`\`bash
cd packages/api
fly launch --no-deploy
\`\`\`

## Step 3: Create Volumes & Databases
\`\`\`bash
fly postgres create --name merepath-db --region bom
fly redis create --name merepath-redis
\`\`\`

## Step 4: Set Secrets
\`\`\`bash
fly secrets set DATABASE_URL="postgresql://..."
fly secrets set JWT_SECRET="your-secret"
\`\`\`

## Step 5: Deploy
\`\`\`bash
fly deploy
fly scale count 2  # 2 instances
\`\`\`

## Notes
- BOM (Mumbai) region for India
- Free tier: 3 VMs shared
- Paid: $0.0000225/vCPU-second`,

    'kubernetes': `# MerePath Kubernetes Deployment Guide

## Step 1: Create Cluster
\`\`\`bash
# GKE
gcloud container clusters create merepath-prod --region asia-south1 --num-nodes 3

# EKS
eksctl create cluster --name merepath-prod --region ap-south-1 --nodes 3

# DigitalOcean
doctl kubernetes cluster create merepath-prod --region blr1 --count 3
\`\`\`

## Step 2: Install Prerequisites
\`\`\`bash
# Nginx Ingress Controller
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/cloud/deploy.yaml

# Cert-Manager
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
\`\`\`

## Step 3: Create Namespace and Secrets
\`\`\`bash
kubectl create namespace merepath
kubectl create secret generic merepath-secrets -n merepath \\
  --from-literal=DATABASE_URL="postgresql://..." \\
  --from-literal=JWT_SECRET="your-secret"
\`\`\`

## Step 4: Apply Manifests
\`\`\`bash
# Use cloud_generate_iac tool to generate manifests
kubectl apply -f k8s/ -n merepath
\`\`\`

## Step 5: Configure HPA
\`\`\`bash
kubectl autoscale deployment merepath-api -n merepath --min=2 --max=10 --cpu-percent=70
\`\`\``,

    'self-hosted': `# MerePath Self-Hosted Deployment Guide

## Server Requirements
- Ubuntu 22.04 LTS
- 4 vCPU, 8GB RAM minimum
- 50GB SSD
- Static IP

## Step 1: Initial Setup
\`\`\`bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Install Nginx
sudo apt install nginx certbot python3-certbot-nginx -y
\`\`\`

## Step 2: Clone and Configure
\`\`\`bash
git clone https://github.com/your-org/merepath.git
cd merepath
cp .env.production.example .env.production
# Edit .env.production with production values
\`\`\`

## Step 3: Deploy
\`\`\`bash
docker-compose -f docker-compose.prod.yml up -d
\`\`\`

## Step 4: Nginx + SSL
\`\`\`bash
# Use cloud_nginx_config tool to generate nginx config
# Copy to /etc/nginx/sites-available/merepath
sudo ln -s /etc/nginx/sites-available/merepath /etc/nginx/sites-enabled/
sudo certbot --nginx -d yourdomain.com
\`\`\`

## Step 5: Systemd Service
\`\`\`bash
sudo systemctl enable docker
# Set up auto-start on reboot
\`\`\`

## Step 6: Monitoring
- Install netdata: bash <(curl -Ss https://my-netdata.io/kickstart.sh)
- Configure email alerts`,
  };
  return guides[provider] || `Deployment guide for ${provider} - use cloud_generate_iac to generate IaC templates`;
}

function getCostEstimate(provider: string, scale: string): string {
  const scales: Record<string, Record<string, string>> = {
    startup: {
      aws: '~$120/month (t3.small ECS + RDS db.t3.micro + ElastiCache cache.t3.micro)',
      azure: '~$110/month (Container Apps Consumption + Flexible PostgreSQL Burstable + Redis C0)',
      gcp: '~$100/month (Cloud Run min 1 + Cloud SQL db-f1-micro + Memorystore 1GB)',
      digitalocean: '~$65/month (2x s-1vcpu-2gb + managed PG + managed Redis)',
      render: '~$35/month (Starter Web x2 + PostgreSQL + Redis)',
      railway: '~$25/month (Starter plan)',
      flyio: '~$30/month (shared-cpu-1x x2 + Postgres + Redis)',
    },
    growth: {
      aws: '~$380/month (t3.medium ECS x3 + db.t3.medium + cache.t3.medium)',
      azure: '~$320/month (Container Apps Standard + General Purpose D2s + Redis C1)',
      gcp: '~$290/month (Cloud Run + db-custom-2 + Memorystore 5GB)',
      digitalocean: '~$180/month (3x s-2vcpu-4gb + managed PG + managed Redis)',
      render: '~$85/month (Standard Web x3 + PostgreSQL Standard + Redis)',
      railway: '~$60/month (Pro plan)',
      flyio: '~$80/month (performance-1x x3 + Postgres + Redis)',
    },
    enterprise: {
      aws: '~$1200/month (c5.xlarge ECS x5 + db.r5.large Multi-AZ + cache.r5.large)',
      azure: '~$950/month (Container Apps + Business Critical DB + Redis P1)',
      gcp: '~$900/month (Cloud Run + db-custom-8 + Memorystore 16GB)',
      digitalocean: '~$500/month (10x s-4vcpu-8gb + Premium PG + Redis)',
      render: '~$250/month (Standard Web x10 + Business PostgreSQL)',
      railway: '~$150/month (Team plan)',
      flyio: '~$200/month (dedicated-cpu-2x x5 + Postgres + Redis)',
    },
  };
  return `# ${provider.toUpperCase()} Cost Estimate (${scale})\n\n${scales[scale]?.[provider] || 'Estimate not available'}\n\nNote: Prices are approximate and vary by region, usage, and negotiated contracts.\nIncludes: API server, realtime server, PostgreSQL, Redis\nExcludes: Firebase, Google Maps API, Razorpay (variable), CDN`;
}

function getDeploymentChecklist(provider: string): string {
  return `# Pre-Deployment Checklist — ${provider.toUpperCase()}

## Environment Validation
- [ ] All environment variables configured
- [ ] Database connection tested
- [ ] Redis connection tested
- [ ] Firebase project configured
- [ ] Google Maps API key active
- [ ] Razorpay keys configured (live mode)
- [ ] JWT_SECRET is strong (64+ chars)
- [ ] CORS origins configured correctly

## Code Quality
- [ ] TypeScript compiles without errors
- [ ] All tests passing (213+)
- [ ] ESLint passes with zero errors
- [ ] No hardcoded secrets in code
- [ ] No debug console.log in production

## Docker
- [ ] Docker images build successfully
- [ ] docker-compose.prod.yml tested locally
- [ ] Images pushed to registry
- [ ] Health checks working

## Database
- [ ] Prisma migrations applied
- [ ] Database backup taken
- [ ] Indexes optimized
- [ ] Connection pooling configured

## Security
- [ ] SSL/TLS certificates valid
- [ ] HTTP → HTTPS redirect enabled
- [ ] Rate limiting configured
- [ ] Helmet.js security headers
- [ ] Input sanitization middleware active

## Monitoring
- [ ] Health check endpoint responding
- [ ] Logs configured (Winston production)
- [ ] Alerting configured
- [ ] Uptime monitoring set up

## Post-Deployment
- [ ] Health check passes
- [ ] Login flow tested
- [ ] Ride booking tested
- [ ] Payment flow tested
- [ ] Admin portal accessible
- [ ] Realtime socket connects
`;
}

function generateNginxConfig(domain: string, apiPort: number, realtimePort: number, adminPort: number, ssl: boolean): string {
  return `# Nginx Configuration for ${domain}
# Generated by SmartDev MCP Cloud Platform Plugin

# API Server
server {
    listen ${ssl ? '443 ssl http2' : '80'};
    server_name api.${domain};

    ${ssl ? `ssl_certificate /etc/letsencrypt/live/api.${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.${domain}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    add_header Strict-Transport-Security "max-age=63072000" always;` : ''}

    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";
    add_header Referrer-Policy "strict-origin-when-cross-origin";

    location / {
        proxy_pass http://127.0.0.1:${apiPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
    }
}

# Realtime (Socket.IO) Server
server {
    listen ${ssl ? '443 ssl http2' : '80'};
    server_name realtime.${domain};

    ${ssl ? `ssl_certificate /etc/letsencrypt/live/realtime.${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/realtime.${domain}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;` : ''}

    location / {
        proxy_pass http://127.0.0.1:${realtimePort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}

# Admin Portal
server {
    listen ${ssl ? '443 ssl http2' : '80'};
    server_name admin.${domain};

    ${ssl ? `ssl_certificate /etc/letsencrypt/live/admin.${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/admin.${domain}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;` : ''}

    root /var/www/admin/dist;
    index index.html;
    try_files $uri $uri/ /index.html;

    location ~* \.(js|css|png|jpg|svg|ico|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}

${ssl ? `
# HTTP → HTTPS redirect
server {
    listen 80;
    server_name api.${domain} realtime.${domain} admin.${domain};
    return 301 https://$host$request_uri;
}` : ''}
`;
}

function generateGitHubActions(provider: string, registry: string): string {
  const registryConfig: Record<string, { registry: string; loginStep: string; imagePrefix: string }> = {
    ghcr: {
      registry: 'ghcr.io',
      loginStep: `      - name: Log in to GHCR
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}`,
      imagePrefix: 'ghcr.io/${{ github.repository }}',
    },
    dockerhub: {
      registry: 'docker.io',
      loginStep: `      - name: Log in to Docker Hub
        uses: docker/login-action@v3
        with:
          username: \${{ secrets.DOCKER_USERNAME }}
          password: \${{ secrets.DOCKER_PASSWORD }}`,
      imagePrefix: '${{ secrets.DOCKER_USERNAME }}/merepath',
    },
    ecr: {
      registry: '${{ secrets.AWS_ACCOUNT_ID }}.dkr.ecr.${{ secrets.AWS_REGION }}.amazonaws.com',
      loginStep: `      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: \${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: \${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: \${{ secrets.AWS_REGION }}
      - name: Log in to Amazon ECR
        uses: aws-actions/amazon-ecr-login@v2`,
      imagePrefix: '${{ secrets.AWS_ACCOUNT_ID }}.dkr.ecr.${{ secrets.AWS_REGION }}.amazonaws.com/merepath',
    },
    gcr: {
      registry: 'gcr.io',
      loginStep: `      - name: Authenticate to Google Cloud
        uses: google-github-actions/auth@v2
        with:
          credentials_json: \${{ secrets.GCP_SA_KEY }}
      - name: Log in to GCR
        uses: docker/login-action@v3
        with:
          registry: gcr.io
          username: _json_key
          password: \${{ secrets.GCP_SA_KEY }}`,
      imagePrefix: 'gcr.io/${{ secrets.GCP_PROJECT_ID }}/merepath',
    },
    acr: {
      registry: '${{ secrets.ACR_LOGIN_SERVER }}',
      loginStep: `      - name: Log in to Azure Container Registry
        uses: docker/login-action@v3
        with:
          registry: \${{ secrets.ACR_LOGIN_SERVER }}
          username: \${{ secrets.ACR_USERNAME }}
          password: \${{ secrets.ACR_PASSWORD }}`,
      imagePrefix: '${{ secrets.ACR_LOGIN_SERVER }}/merepath',
    },
  };

  const rc = registryConfig[registry] || registryConfig.ghcr;

  return `# MerePath CI/CD — GitHub Actions
# Target: ${provider.toUpperCase()} | Registry: ${registry.toUpperCase()}
# Generated by SmartDev MCP Cloud Platform Plugin

name: CI/CD Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

env:
  NODE_VERSION: '20'

jobs:
  test:
    name: Test & Lint
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: merepath_test
          POSTGRES_PASSWORD: test_password
          POSTGRES_DB: merepath_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      redis:
        image: redis:7-alpine
        ports:
          - 6379:6379
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ env.NODE_VERSION }}
          cache: npm
      - run: npm ci
      - run: npm run db:generate
        env:
          DATABASE_URL: postgresql://merepath_test:test_password@localhost:5432/merepath_test
      - run: npm run db:push
        env:
          DATABASE_URL: postgresql://merepath_test:test_password@localhost:5432/merepath_test
      - run: npm test
        env:
          DATABASE_URL: postgresql://merepath_test:test_password@localhost:5432/merepath_test
          REDIS_URL: redis://localhost:6379
          JWT_SECRET: test-secret-min-32-chars-long-test
          NODE_ENV: test

  build-and-push:
    name: Build & Push Docker Images
    runs-on: ubuntu-latest
    needs: test
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
${rc.loginStep}
      - name: Build & Push API
        uses: docker/build-push-action@v5
        with:
          context: .
          file: packages/api/Dockerfile
          push: true
          tags: |
            ${rc.imagePrefix}/api:latest
            ${rc.imagePrefix}/api:\${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Build & Push Realtime
        uses: docker/build-push-action@v5
        with:
          context: .
          file: packages/realtime/Dockerfile
          push: true
          tags: |
            ${rc.imagePrefix}/realtime:latest
            ${rc.imagePrefix}/realtime:\${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

  deploy:
    name: Deploy to ${provider.toUpperCase()}
    runs-on: ubuntu-latest
    needs: build-and-push
    environment: production
    steps:
      - uses: actions/checkout@v4
      - name: Deploy
        run: |
          echo "Deploying to ${provider}..."
          # Add your ${provider}-specific deployment commands here
          # Use cloud_deployment_guide tool for detailed steps
`;
}
