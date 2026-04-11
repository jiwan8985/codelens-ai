import { StackInfo } from './stackDetector';

export interface CostBreakdown {
  service: string;
  minUsd: number;
  maxUsd: number;
  note: string;
  icon: string;
}

export interface CostEstimate {
  minUsd: number;
  maxUsd: number;
  currency: 'USD';
  provider: 'AWS';
  breakdown: CostBreakdown[];
}

// ── Cost tables (AWS 기준 월간 추정) ─────────────────────────────────────────

const COMPUTE_COST: CostBreakdown = {
  service: '컴퓨팅',
  minUsd: 10,
  maxUsd: 30,
  note: 'EC2 t3.small / Fargate',
  icon: '🖥️',
};

const DB_COSTS: Record<string, Omit<CostBreakdown, 'service'>> = {
  PostgreSQL:  { minUsd: 25, maxUsd: 100, note: 'RDS PostgreSQL db.t3.micro',     icon: '🐘' },
  MySQL:       { minUsd: 25, maxUsd: 100, note: 'RDS MySQL db.t3.micro',          icon: '🐬' },
  MongoDB:     { minUsd: 57, maxUsd: 200, note: 'DocumentDB / Atlas M10+',        icon: '🍃' },
  Redis:       { minUsd: 15, maxUsd: 60,  note: 'ElastiCache cache.t3.micro',     icon: '⚡' },
  SQLite:      { minUsd: 1,  maxUsd: 5,   note: 'EBS gp3 스토리지',               icon: '💾' },
  TypeORM:     { minUsd: 0,  maxUsd: 0,   note: 'ORM (별도 비용 없음)',           icon: '⚙️' },
  Prisma:      { minUsd: 0,  maxUsd: 0,   note: 'ORM (별도 비용 없음)',           icon: '⚙️' },
  Sequelize:   { minUsd: 0,  maxUsd: 0,   note: 'ORM (별도 비용 없음)',           icon: '⚙️' },
  Knex:        { minUsd: 0,  maxUsd: 0,   note: 'Query Builder (별도 비용 없음)', icon: '⚙️' },
  SQLAlchemy:  { minUsd: 0,  maxUsd: 0,   note: 'ORM (별도 비용 없음)',           icon: '⚙️' },
  'Tortoise ORM':   { minUsd: 0,  maxUsd: 0,   note: 'ORM (별도 비용 없음)',     icon: '⚙️' },
  'SQL Server':     { minUsd: 30, maxUsd: 150, note: 'RDS SQL Server / Azure SQL', icon: '🔷' },
  'Dapper':         { minUsd: 0,  maxUsd: 0,   note: 'Micro ORM (별도 비용 없음)', icon: '⚙️' },
  'Elasticsearch':  { minUsd: 25, maxUsd: 100, note: 'Amazon OpenSearch t3.small', icon: '🔍' },
  'Cloud SQL':      { minUsd: 25, maxUsd: 100, note: 'GCP Cloud SQL',              icon: '☁️' },
  'Cosmos DB':      { minUsd: 25, maxUsd: 120, note: 'Azure Cosmos DB serverless', icon: '🌌' },
  'Azure SQL':      { minUsd: 30, maxUsd: 150, note: 'Azure SQL Database',         icon: '🔷' },
  'DynamoDB':       { minUsd: 1,  maxUsd: 50,  note: 'DynamoDB on-demand',         icon: '⚡' },
  'Hive':           { minUsd: 0,  maxUsd: 0,   note: 'Mobile 로컬 DB (Flutter)',   icon: '🐝' },
};

const FRAMEWORK_COSTS: Record<string, Omit<CostBreakdown, 'service'>> = {
  // JS/TS
  'Next.js':        { minUsd: 0,  maxUsd: 20,  note: 'Vercel / CloudFront+S3',    icon: '▲' },
  'Nuxt':           { minUsd: 0,  maxUsd: 20,  note: 'Netlify / S3',              icon: '🌿' },
  'React':          { minUsd: 0,  maxUsd: 5,   note: 'CloudFront + S3',           icon: '⚛️' },
  'Vue':            { minUsd: 0,  maxUsd: 5,   note: 'CloudFront + S3',           icon: '💚' },
  'Angular':        { minUsd: 0,  maxUsd: 5,   note: 'CloudFront + S3',           icon: '🔴' },
  // Ruby
  'Rails':          { minUsd: 15, maxUsd: 50,  note: 'EC2 t3.small / Railway',    icon: '💎' },
  'Sinatra':        { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '💎' },
  // PHP
  'Laravel':        { minUsd: 10, maxUsd: 40,  note: 'EC2 / Forge',              icon: '🐘' },
  'Symfony':        { minUsd: 10, maxUsd: 40,  note: 'EC2 / Platform.sh',        icon: '🎵' },
  // .NET
  'ASP.NET Core':   { minUsd: 15, maxUsd: 60,  note: 'Azure App Service / EC2',  icon: '🟣' },
  'ASP.NET Core MVC':{ minUsd: 15, maxUsd: 60, note: 'Azure App Service',        icon: '🟣' },
  // Java
  'Spring Boot':    { minUsd: 15, maxUsd: 60,  note: 'EC2 t3.small (JVM 무거움)', icon: '🍃' },
  'Quarkus':        { minUsd: 10, maxUsd: 40,  note: 'EC2 t3.micro (GraalVM)',    icon: '⚡' },
  'Ktor':           { minUsd: 10, maxUsd: 40,  note: 'EC2 t3.micro',             icon: '🌀' },
  // Go
  'Gin':            { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro (경량)',       icon: '🐹' },
  'Echo':           { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '🐹' },
  'Fiber':          { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '🐹' },
  // Rust
  'Actix Web':      { minUsd: 5,  maxUsd: 15,  note: 'EC2 t3.micro (초경량)',    icon: '🦀' },
  'Axum':           { minUsd: 5,  maxUsd: 15,  note: 'EC2 t3.micro',             icon: '🦀' },
  // Python
  'FastAPI':        { minUsd: 5,  maxUsd: 25,  note: 'EC2 t3.micro / Lambda',    icon: '⚡' },
  'Django':         { minUsd: 10, maxUsd: 40,  note: 'EC2 t3.small',             icon: '🎸' },
  'Flask':          { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '🍶' },
  // Elixir
  'Phoenix':        { minUsd: 10, maxUsd: 35,  note: 'EC2 t3.micro (고효율)',    icon: '🔥' },
  // Mobile / Other
  'Flutter':        { minUsd: 0,  maxUsd: 5,   note: '앱 배포 비용만 (App Store 등)', icon: '🦋' },
  // Infra
  'Kubernetes':     { minUsd: 70, maxUsd: 200, note: 'EKS / GKE / AKS 클러스터', icon: '☸️' },
  'Terraform':      { minUsd: 0,  maxUsd: 0,   note: 'IaC 도구 (별도 비용 없음)', icon: '🏗️' },
  'Pulumi':         { minUsd: 0,  maxUsd: 0,   note: 'IaC 도구 (별도 비용 없음)', icon: '🏗️' },
  'Ansible':        { minUsd: 0,  maxUsd: 0,   note: '구성 관리 도구',            icon: '🤖' },
  'Docker':         { minUsd: 0,  maxUsd: 10,  note: 'ECR / Docker Hub',         icon: '🐳' },
  'Node.js':        { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro / Lambda',    icon: '🟢' },
  'Python':         { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro / Lambda',    icon: '🐍' },
  'Go':             { minUsd: 5,  maxUsd: 15,  note: 'EC2 t3.micro (경량)',       icon: '🐹' },
  'Rust':           { minUsd: 5,  maxUsd: 15,  note: 'EC2 t3.micro (초경량)',    icon: '🦀' },
  'Java':           { minUsd: 15, maxUsd: 60,  note: 'EC2 t3.small (JVM)',       icon: '☕' },
  'PHP':            { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '🐘' },
  'Elixir':         { minUsd: 5,  maxUsd: 20,  note: 'EC2 t3.micro',             icon: '💜' },
  'Swift':          { minUsd: 0,  maxUsd: 10,  note: '앱 배포 비용만',            icon: '🦅' },
  'Nginx':          { minUsd: 0,  maxUsd: 5,   note: 'ALB / 리버스 프록시',       icon: '⚙️' },
  'Fly.io':         { minUsd: 5,  maxUsd: 30,  note: 'Fly.io 앱 플랜',           icon: '🪁' },
  'Vercel':         { minUsd: 0,  maxUsd: 20,  note: 'Vercel Pro 플랜',          icon: '▲' },
  'Railway':        { minUsd: 5,  maxUsd: 20,  note: 'Railway 사용량 기반',       icon: '🚂' },
  'Heroku':         { minUsd: 5,  maxUsd: 25,  note: 'Eco / Basic Dyno',        icon: '🟣' },
};

const API_COSTS: Record<string, Omit<CostBreakdown, 'service'>> = {
  AWS:       { minUsd: 10, maxUsd: 50,  note: 'S3 / DynamoDB 등',       icon: '☁️' },
  Firebase:  { minUsd: 0,  maxUsd: 25,  note: 'Spark → Blaze',           icon: '🔥' },
  Stripe:    { minUsd: 0,  maxUsd: 0,   note: '거래당 수수료 (월정액 없음)', icon: '💳' },
  Twilio:    { minUsd: 1,  maxUsd: 20,  note: 'SMS/음성 사용량 기준',    icon: '📱' },
  SendGrid:  { minUsd: 0,  maxUsd: 15,  note: '100 emails/day 무료',     icon: '📧' },
  OpenAI:    { minUsd: 5,  maxUsd: 50,  note: 'API 호출량 기준',         icon: '🤖' },
  Anthropic: { minUsd: 5,  maxUsd: 50,  note: 'API 호출량 기준',         icon: '🤖' },
  'Google Cloud': { minUsd: 5,  maxUsd: 30,  note: 'GCS / Cloud Run 등',  icon: '☁️' },
  'Azure':        { minUsd: 10, maxUsd: 60,  note: 'Azure App Service 등',  icon: '🔷' },
  'RabbitMQ':     { minUsd: 10, maxUsd: 40,  note: 'Amazon MQ / CloudAMQP', icon: '🐰' },
  'Kafka':        { minUsd: 20, maxUsd: 100, note: 'MSK / Confluent Cloud',  icon: '📨' },
};

// ── Public API ────────────────────────────────────────────────────────────────

export function estimateCost(stackInfo: StackInfo): CostEstimate {
  const breakdown: CostBreakdown[] = [COMPUTE_COST];

  for (const db of stackInfo.databases) {
    const cost = DB_COSTS[db];
    if (cost) breakdown.push({ service: db, ...cost });
  }

  for (const fw of stackInfo.frameworks) {
    const cost = FRAMEWORK_COSTS[fw];
    if (cost && cost.maxUsd > 0) breakdown.push({ service: fw, ...cost });
  }

  for (const api of stackInfo.externalAPIs) {
    const cost = API_COSTS[api];
    if (cost && cost.maxUsd > 0) breakdown.push({ service: api, ...cost });
  }

  const minUsd = breakdown.reduce((s, b) => s + b.minUsd, 0);
  const maxUsd = breakdown.reduce((s, b) => s + b.maxUsd, 0);

  return { minUsd, maxUsd, currency: 'USD', provider: 'AWS', breakdown };
}
