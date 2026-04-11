import * as path from 'path';
import { readFile } from 'fs/promises';
import { Project, SyntaxKind } from 'ts-morph';
import { glob } from 'glob';

export interface StackInfo {
  databases: string[];
  httpClients: string[];
  frameworks: string[];
  externalAPIs: string[];
}

type LibMap = Record<string, string>;

// ── Node/JS/TS library maps ──────────────────────────────────────────────────

const DB_LIBS: LibMap = {
  'pg': 'PostgreSQL',
  'pg-pool': 'PostgreSQL',
  'postgres': 'PostgreSQL',
  'mysql': 'MySQL',
  'mysql2': 'MySQL',
  'mongoose': 'MongoDB',
  'mongodb': 'MongoDB',
  'redis': 'Redis',
  'ioredis': 'Redis',
  'typeorm': 'TypeORM',
  '@prisma/client': 'Prisma',
  'prisma': 'Prisma',
  'sequelize': 'Sequelize',
  'better-sqlite3': 'SQLite',
  'sqlite3': 'SQLite',
  'knex': 'Knex',
};

const HTTP_LIBS: LibMap = {
  'axios': 'Axios',
  'node-fetch': 'node-fetch',
  'got': 'got',
  'superagent': 'SuperAgent',
  'undici': 'undici',
  'cross-fetch': 'cross-fetch',
  'isomorphic-fetch': 'isomorphic-fetch',
};

const FRAMEWORK_LIBS: LibMap = {
  'express': 'Express',
  'koa': 'Koa',
  'fastify': 'Fastify',
  '@nestjs/core': 'NestJS',
  'next': 'Next.js',
  'nuxt': 'Nuxt',
  'react': 'React',
  'vue': 'Vue',
  '@angular/core': 'Angular',
  'hapi': 'Hapi',
  '@hapi/hapi': 'Hapi',
};

const EXTERNAL_API_LIBS: LibMap = {
  'stripe': 'Stripe',
  '@stripe/stripe-js': 'Stripe',
  'twilio': 'Twilio',
  '@sendgrid/mail': 'SendGrid',
  'aws-sdk': 'AWS',
  '@aws-sdk/client-s3': 'AWS',
  '@aws-sdk/client-dynamodb': 'AWS',
  '@aws-sdk/client-ses': 'AWS',
  '@aws-sdk/client-lambda': 'AWS',
  'firebase': 'Firebase',
  'firebase-admin': 'Firebase',
  'openai': 'OpenAI',
  '@anthropic-ai/sdk': 'Anthropic',
  '@google-cloud/storage': 'Google Cloud',
  '@google-cloud/bigquery': 'Google Cloud',
  '@google-generativeai/sdk': 'Google Gemini',
  '@google/generative-ai': 'Google Gemini',
  'amqplib': 'RabbitMQ',
  'kafkajs': 'Kafka',
  '@confluentinc/kafka-javascript': 'Kafka',
  'socket.io': 'Socket.IO',
  'socket.io-client': 'Socket.IO',
  'ws': 'WebSocket',
  'pusher': 'Pusher',
  'pusher-js': 'Pusher',
  '@upstash/redis': 'Redis',
  '@neon-tech/serverless': 'PostgreSQL',
  '@vercel/postgres': 'PostgreSQL',
  'supabase': 'Supabase',
  '@supabase/supabase-js': 'Supabase',
  'pinecone-client': 'Pinecone',
  '@pinecone-database/pinecone': 'Pinecone',
  'langchain': 'LangChain',
  '@langchain/core': 'LangChain',
};

// ── Python library maps ──────────────────────────────────────────────────────

const PY_DB_LIBS: LibMap = {
  'psycopg2': 'PostgreSQL',
  'asyncpg': 'PostgreSQL',
  'pymysql': 'MySQL',
  'aiomysql': 'MySQL',
  'pymongo': 'MongoDB',
  'motor': 'MongoDB',
  'redis': 'Redis',
  'aioredis': 'Redis',
  'sqlalchemy': 'SQLAlchemy',
  'tortoise': 'Tortoise ORM',
  'peewee': 'Peewee',
};

const PY_HTTP_LIBS: LibMap = {
  'requests': 'requests',
  'httpx': 'httpx',
  'aiohttp': 'aiohttp',
  'urllib3': 'urllib3',
};

const PY_FRAMEWORK_LIBS: LibMap = {
  'fastapi': 'FastAPI',
  'flask': 'Flask',
  'django': 'Django',
  'starlette': 'Starlette',
  'tornado': 'Tornado',
  'sanic': 'Sanic',
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function matchLibs(imports: Set<string>, libMap: LibMap): string[] {
  const matched = new Set<string>();
  for (const imp of imports) {
    if (libMap[imp]) {
      matched.add(libMap[imp]);
      continue;
    }
    // prefix match for scoped packages (e.g. @aws-sdk/*)
    for (const [key, value] of Object.entries(libMap)) {
      if (imp.startsWith(key + '/') || imp === key) {
        matched.add(value);
        break;
      }
    }
  }
  return Array.from(matched);
}

function extractTsJsImports(files: string[]): Set<string> {
  const imports = new Set<string>();
  if (files.length === 0) return imports;

  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { skipLibCheck: true },
  });
  project.addSourceFilesAtPaths(files);

  for (const sourceFile of project.getSourceFiles()) {
    for (const decl of sourceFile.getImportDeclarations()) {
      const specifier = decl.getModuleSpecifierValue();
      // skip relative and absolute local imports
      if (specifier.startsWith('.') || specifier.startsWith('/')) continue;

      const pkgName = specifier.startsWith('@')
        ? specifier.split('/').slice(0, 2).join('/')
        : specifier.split('/')[0];
      imports.add(pkgName);
    }
    // also pick up require() calls
    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      if (call.getExpression().getText() !== 'require') continue;
      const args = call.getArguments();
      if (args.length === 0) continue;
      const specifier = args[0].getText().replace(/['"]/g, '');
      if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
        const pkgName = specifier.startsWith('@')
          ? specifier.split('/').slice(0, 2).join('/')
          : specifier.split('/')[0];
        imports.add(pkgName);
      }
    }
  }

  return imports;
}

async function extractPythonImports(files: string[]): Promise<Set<string>> {
  const imports = new Set<string>();
  for (const file of files) {
    try {
      const content = await readFile(file, 'utf8');
      const matches = content.matchAll(
        /^(?:import\s+([\w.]+)|from\s+([\w.]+)\s+import)/gm
      );
      for (const m of matches) {
        const mod = (m[1] || m[2] || '').split('.')[0];
        if (mod) imports.add(mod);
      }
    } catch {
      // skip unreadable files
    }
  }
  return imports;
}

async function parsePackageJson(root: string): Promise<Set<string>> {
  const deps = new Set<string>();
  // Scan ALL package.json files in the project (monorepo support)
  const files = await glob(
    `${root.replace(/\\/g, '/')}/**/package.json`,
    {
      ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**', '**/.next/**'],
      absolute: true,
    }
  ).catch(() => [] as string[]);

  for (const file of files) {
    try {
      const raw = await readFile(file, 'utf8');
      const pkg = JSON.parse(raw) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      for (const dep of Object.keys({
        ...pkg.dependencies,
        ...pkg.devDependencies,
        ...pkg.peerDependencies,
      })) {
        deps.add(dep);
      }
    } catch { /* skip */ }
  }
  return deps;
}

async function parseRequirementsTxt(root: string): Promise<Set<string>> {
  const deps = new Set<string>();
  for (const filename of ['requirements.txt', 'requirements-dev.txt', 'requirements/base.txt']) {
    try {
      const raw = await readFile(path.join(root, filename), 'utf8');
      for (const line of raw.split('\n')) {
        const m = line.trim().match(/^([a-zA-Z0-9_-]+)/);
        if (m) deps.add(m[1].toLowerCase());
      }
    } catch {
      // file not found — skip
    }
  }
  return deps;
}

async function parsePomXml(root: string): Promise<string[]> {
  const frameworks: string[] = [];
  const extraDB: string[] = [];
  try {
    const raw = await readFile(path.join(root, 'pom.xml'), 'utf8');
    const artifactIds: string[] = [];
    for (const m of raw.matchAll(/<artifactId>([^<]+)<\/artifactId>/g)) {
      artifactIds.push(m[1].toLowerCase());
    }
    if (artifactIds.some(a => a.includes('spring'))) frameworks.push('Spring');
    if (artifactIds.some(a => a.includes('mysql'))) extraDB.push('MySQL');
    if (artifactIds.some(a => a.includes('postgresql') || a.includes('postgres'))) extraDB.push('PostgreSQL');
    if (artifactIds.some(a => a.includes('redis'))) extraDB.push('Redis');
  } catch {
    // no pom.xml
  }
  return [...frameworks, ...extraDB];
}

// ── Go (go.mod) ──────────────────────────────────────────────────────────────

const GO_DB_LIBS: LibMap = {
  'github.com/lib/pq':                'PostgreSQL',
  'github.com/jackc/pgx':             'PostgreSQL',
  'gorm.io/driver/postgres':          'PostgreSQL',
  'github.com/go-sql-driver/mysql':   'MySQL',
  'gorm.io/driver/mysql':             'MySQL',
  'go.mongodb.org/mongo-driver':      'MongoDB',
  'github.com/go-redis/redis':        'Redis',
  'github.com/redis/go-redis':        'Redis',
  'gorm.io/gorm':                     'GORM',
};

const GO_FRAMEWORK_LIBS: LibMap = {
  'github.com/gin-gonic/gin':     'Gin',
  'github.com/labstack/echo':     'Echo',
  'github.com/gorilla/mux':       'Gorilla Mux',
  'github.com/gofiber/fiber':     'Fiber',
  'github.com/go-chi/chi':        'Chi',
};

const GO_HTTP_LIBS: LibMap = {
  'github.com/valyala/fasthttp': 'fasthttp',
};

// ── Rust (Cargo.toml) ─────────────────────────────────────────────────────────

const RUST_DB_LIBS: LibMap = {
  'diesel':              'Diesel ORM',
  'sqlx':                'SQLx',
  'sea-orm':             'SeaORM',
  'sea-query':           'SeaORM',
  'mongodb':             'MongoDB',
  'redis':               'Redis',
  'deadpool-redis':      'Redis',
  'fred':                'Redis',
  'tokio-postgres':      'PostgreSQL',
  'postgres':            'PostgreSQL',
  'deadpool-postgres':   'PostgreSQL',
  'tokio-mysql':         'MySQL',
  'mysql_async':         'MySQL',
  'rusqlite':            'SQLite',
  'libsqlite3-sys':      'SQLite',
};

const RUST_FRAMEWORK_LIBS: LibMap = {
  'actix-web':  'Actix Web',
  'actix':      'Actix Web',
  'rocket':     'Rocket',
  'axum':       'Axum',
  'warp':       'Warp',
  'poem':       'Poem',
  'salvo':      'Salvo',
  'tonic':      'Tonic (gRPC)',
  'tokio':      'Tokio',
  'tauri':      'Tauri',
};

const RUST_HTTP_LIBS: LibMap = {
  'reqwest':    'reqwest',
  'hyper':      'Hyper',
  'ureq':       'ureq',
  'isahc':      'isahc',
};

const RUST_API_LIBS: LibMap = {
  'async-openai':     'OpenAI',
  'openai':           'OpenAI',
  'anthropic':        'Anthropic',
  'aws-sdk-s3':       'AWS',
  'aws-config':       'AWS',
  'google-cloud':     'Google Cloud',
  'stripe':           'Stripe',
  'twilio':           'Twilio',
  'lapin':            'RabbitMQ',
  'rdkafka':          'Kafka',
  'amqprs':           'RabbitMQ',
};

async function parseGoMod(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'go.mod'), 'utf8');
    const imports = new Set<string>();
    for (const m of raw.matchAll(/^\s+([a-zA-Z0-9._/-]+)\s+v/gm)) {
      // prefix-match: e.g. github.com/gin-gonic/gin → gin key
      imports.add(m[1]);
    }
    const matchGoLibs = (libMap: LibMap): string[] => {
      const out = new Set<string>();
      for (const imp of imports) {
        for (const [key, value] of Object.entries(libMap)) {
          if (imp === key || imp.startsWith(key + '/') || imp.startsWith(key + '/v')) {
            out.add(value);
          }
        }
      }
      return Array.from(out);
    };
    return {
      databases:    matchGoLibs(GO_DB_LIBS),
      httpClients:  matchGoLibs(GO_HTTP_LIBS),
      frameworks:   matchGoLibs(GO_FRAMEWORK_LIBS),
      externalAPIs: [],
    };
  } catch {
    return empty();
  }
}

async function parseCargoToml(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    // Scan ALL Cargo.toml files (workspace root + all workspace members)
    const cargoFiles = await glob(
      `${root.replace(/\\/g, '/')}/**/Cargo.toml`,
      { ignore: ['**/node_modules/**', '**/.git/**', '**/target/**'], absolute: true }
    ).catch(() => [] as string[]);

    if (cargoFiles.length === 0) return empty();

    const imports = new Set<string>();
    for (const file of cargoFiles) {
      try {
        const raw = await readFile(file, 'utf8');
        // Match [dependencies], [dev-dependencies], [build-dependencies] entries
        // Handles: pkg = "1.0", pkg = { version = "1.0", features = [...] }, pkg.version = "1.0"
        for (const m of raw.matchAll(/^([a-zA-Z0-9_-]+)\s*[=.]/gm)) {
          imports.add(m[1]);
        }
      } catch { /* skip unreadable */ }
    }

    const matchRustLibs = (libMap: LibMap): string[] => {
      const out = new Set<string>();
      for (const imp of imports) {
        if (libMap[imp]) out.add(libMap[imp]);
      }
      return Array.from(out);
    };

    return {
      databases:    matchRustLibs(RUST_DB_LIBS),
      httpClients:  matchRustLibs(RUST_HTTP_LIBS),
      frameworks:   matchRustLibs(RUST_FRAMEWORK_LIBS),
      externalAPIs: matchRustLibs(RUST_API_LIBS),
    };
  } catch {
    return empty();
  }
}

// ── docker-compose.yml ────────────────────────────────────────────────────────

const DOCKER_IMAGE_MAP: Record<string, { category: keyof StackInfo; name: string }> = {
  postgres:   { category: 'databases',  name: 'PostgreSQL' },
  mysql:      { category: 'databases',  name: 'MySQL' },
  mariadb:    { category: 'databases',  name: 'MySQL' },
  mongo:      { category: 'databases',  name: 'MongoDB' },
  redis:      { category: 'databases',  name: 'Redis' },
  elasticsearch: { category: 'databases', name: 'Elasticsearch' },
  rabbitmq:   { category: 'externalAPIs', name: 'RabbitMQ' },
  kafka:      { category: 'externalAPIs', name: 'Kafka' },
  nginx:      { category: 'httpClients',  name: 'Nginx' },
  traefik:    { category: 'httpClients',  name: 'Traefik' },
};

async function parseDockerCompose(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  const files = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];
  for (const file of files) {
    try {
      const raw = await readFile(path.join(root, file), 'utf8');
      // image: postgres:14  /  image: "redis:7-alpine"
      for (const m of raw.matchAll(/image:\s*["']?([a-zA-Z0-9._/-]+)/g)) {
        const imageName = m[1].split('/').pop()?.split(':')[0]?.toLowerCase() ?? '';
        const mapped = DOCKER_IMAGE_MAP[imageName];
        if (mapped) {
          const arr = result[mapped.category] as string[];
          if (!arr.includes(mapped.name)) arr.push(mapped.name);
        }
      }
      // DATABASE_URL / REDIS_URL in environment
      if (/DATABASE_URL\s*[=:]\s*postgres/i.test(raw) && !result.databases.includes('PostgreSQL'))
        result.databases.push('PostgreSQL');
      if (/DATABASE_URL\s*[=:]\s*mysql/i.test(raw) && !result.databases.includes('MySQL'))
        result.databases.push('MySQL');
      if (/REDIS_URL\s*[=:]/i.test(raw) && !result.databases.includes('Redis'))
        result.databases.push('Redis');
      if (/MONGO.*URI\s*[=:]/i.test(raw) && !result.databases.includes('MongoDB'))
        result.databases.push('MongoDB');
    } catch {
      // file not found — skip
    }
  }
  return result;
}

// ── .env files ────────────────────────────────────────────────────────────────

const ENV_PATTERNS: Array<{ pattern: RegExp; category: keyof StackInfo; name: string }> = [
  { pattern: /DATABASE_URL\s*=\s*postgres/i,  category: 'databases',    name: 'PostgreSQL' },
  { pattern: /DATABASE_URL\s*=\s*mysql/i,     category: 'databases',    name: 'MySQL' },
  { pattern: /MONGODB_URI\s*=/i,              category: 'databases',    name: 'MongoDB' },
  { pattern: /MONGO_URL\s*=/i,                category: 'databases',    name: 'MongoDB' },
  { pattern: /REDIS_URL\s*=/i,                category: 'databases',    name: 'Redis' },
  { pattern: /REDIS_HOST\s*=/i,               category: 'databases',    name: 'Redis' },
  { pattern: /STRIPE_.*KEY\s*=/i,             category: 'externalAPIs', name: 'Stripe' },
  { pattern: /SENDGRID_API_KEY\s*=/i,         category: 'externalAPIs', name: 'SendGrid' },
  { pattern: /TWILIO_.*SID\s*=/i,             category: 'externalAPIs', name: 'Twilio' },
  { pattern: /AWS_(ACCESS|SECRET|REGION)\s*=/i, category: 'externalAPIs', name: 'AWS' },
  { pattern: /OPENAI_API_KEY\s*=/i,           category: 'externalAPIs', name: 'OpenAI' },
  { pattern: /ANTHROPIC_API_KEY\s*=/i,        category: 'externalAPIs', name: 'Anthropic' },
  { pattern: /FIREBASE_.*KEY\s*=/i,           category: 'externalAPIs', name: 'Firebase' },
  { pattern: /SUPABASE_.*(?:URL|KEY)\s*=/i,  category: 'externalAPIs', name: 'Supabase' },
  { pattern: /PINECONE_API_KEY\s*=/i,         category: 'externalAPIs', name: 'Pinecone' },
  { pattern: /GOOGLE_API_KEY\s*=/i,           category: 'externalAPIs', name: 'Google Cloud' },
  { pattern: /GEMINI_API_KEY\s*=/i,           category: 'externalAPIs', name: 'Google Gemini' },
  { pattern: /PUSHER_APP\s*=/i,               category: 'externalAPIs', name: 'Pusher' },
  { pattern: /KAFKA_BROKER\s*=/i,             category: 'externalAPIs', name: 'Kafka' },
  { pattern: /AMQP_URL\s*=/i,                 category: 'externalAPIs', name: 'RabbitMQ' },
  { pattern: /RABBITMQ_URL\s*=/i,             category: 'externalAPIs', name: 'RabbitMQ' },
  { pattern: /NEON_DATABASE_URL\s*=/i,        category: 'databases',    name: 'PostgreSQL' },
  { pattern: /TURSO_DATABASE_URL\s*=/i,       category: 'databases',    name: 'SQLite' },
];

async function parseEnvFiles(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  for (const file of ['.env', '.env.local', '.env.example', '.env.development']) {
    try {
      const raw = await readFile(path.join(root, file), 'utf8');
      for (const { pattern, category, name } of ENV_PATTERNS) {
        if (pattern.test(raw)) {
          const arr = result[category] as string[];
          if (!arr.includes(name)) arr.push(name);
        }
      }
    } catch {
      // skip
    }
  }
  return result;
}

// ── Merge helper ──────────────────────────────────────────────────────────────

function mergeStackInfo(...infos: StackInfo[]): StackInfo {
  const merged: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  for (const info of infos) {
    for (const key of Object.keys(merged) as (keyof StackInfo)[]) {
      merged[key] = [...new Set([...merged[key], ...info[key]])];
    }
  }
  return merged;
}

// ── Ruby (Gemfile) ────────────────────────────────────────────────────────────

const RUBY_DB_LIBS: LibMap = {
  'pg':            'PostgreSQL',
  'mysql2':        'MySQL',
  'mongoid':       'MongoDB',
  'mongo':         'MongoDB',
  'redis':         'Redis',
  'redis-rails':   'Redis',
  'sqlite3':       'SQLite',
  'activerecord':  'ActiveRecord',
};
const RUBY_FRAMEWORK_LIBS: LibMap = {
  'rails':         'Rails',
  'sinatra':       'Sinatra',
  'hanami':        'Hanami',
  'grape':         'Grape',
  'roda':          'Roda',
};
const RUBY_HTTP_LIBS: LibMap = {
  'faraday':       'Faraday',
  'httparty':      'HTTParty',
  'rest-client':   'RestClient',
  'typhoeus':      'Typhoeus',
};
const RUBY_API_LIBS: LibMap = {
  'stripe':        'Stripe',
  'twilio-ruby':   'Twilio',
  'sendgrid-ruby': 'SendGrid',
  'aws-sdk':       'AWS',
};

async function parseGemfile(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'Gemfile'), 'utf8');
    const gems = new Set<string>();
    for (const m of raw.matchAll(/^\s*gem\s+['"]([^'"]+)['"]/gm)) {
      gems.add(m[1].toLowerCase());
    }
    return {
      databases:    matchLibs(gems, RUBY_DB_LIBS),
      httpClients:  matchLibs(gems, RUBY_HTTP_LIBS),
      frameworks:   matchLibs(gems, RUBY_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(gems, RUBY_API_LIBS),
    };
  } catch { return empty(); }
}

// ── PHP (composer.json) ───────────────────────────────────────────────────────

const PHP_DB_LIBS: LibMap = {
  'doctrine/orm':             'Doctrine ORM',
  'doctrine/dbal':            'Doctrine DBAL',
  'illuminate/database':      'Laravel Eloquent',
  'predis/predis':            'Redis',
  'phpredis/phpredis':        'Redis',
  'mongodb/mongodb':          'MongoDB',
  'doctrine/mongodb-odm':     'MongoDB',
};
const PHP_FRAMEWORK_LIBS: LibMap = {
  'laravel/framework':        'Laravel',
  'symfony/framework-bundle': 'Symfony',
  'slim/slim':                'Slim',
  'cakephp/cakephp':          'CakePHP',
  'codeigniter4/codeigniter4':'CodeIgniter',
};
const PHP_HTTP_LIBS: LibMap = {
  'guzzlehttp/guzzle':        'Guzzle',
  'symfony/http-client':      'Symfony HTTP',
};
const PHP_API_LIBS: LibMap = {
  'stripe/stripe-php':        'Stripe',
  'twilio/sdk':               'Twilio',
  'aws/aws-sdk-php':          'AWS',
  'sendgrid/sendgrid':        'SendGrid',
};

async function parseComposerJson(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'composer.json'), 'utf8');
    const data = JSON.parse(raw) as { require?: Record<string, string>; 'require-dev'?: Record<string, string> };
    const pkgs = new Set(Object.keys({ ...data.require, ...data['require-dev'] }));
    return {
      databases:    matchLibs(pkgs, PHP_DB_LIBS),
      httpClients:  matchLibs(pkgs, PHP_HTTP_LIBS),
      frameworks:   matchLibs(pkgs, PHP_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(pkgs, PHP_API_LIBS),
    };
  } catch { return empty(); }
}

// ── .NET / C# (*.csproj, packages.config) ────────────────────────────────────

const DOTNET_DB_LIBS: LibMap = {
  'Microsoft.EntityFrameworkCore.SqlServer': 'SQL Server',
  'Microsoft.EntityFrameworkCore.Sqlite':    'SQLite',
  'Npgsql.EntityFrameworkCore.PostgreSQL':   'PostgreSQL',
  'Npgsql':                                  'PostgreSQL',
  'MySql.EntityFrameworkCore':               'MySQL',
  'Pomelo.EntityFrameworkCore.MySql':        'MySQL',
  'MongoDB.Driver':                          'MongoDB',
  'StackExchange.Redis':                     'Redis',
  'Dapper':                                  'Dapper',
};
const DOTNET_FRAMEWORK_LIBS: LibMap = {
  'Microsoft.AspNetCore.App':       'ASP.NET Core',
  'Microsoft.AspNetCore.Mvc':       'ASP.NET Core MVC',
  'Blazor':                         'Blazor',
  'Microsoft.AspNetCore.Blazor':    'Blazor',
  'Carter':                         'Carter',
  'FastEndpoints':                  'FastEndpoints',
};
const DOTNET_API_LIBS: LibMap = {
  'Stripe.net':             'Stripe',
  'AWSSDK.Core':            'AWS',
  'Microsoft.Azure.Cosmos': 'Azure Cosmos',
  'Azure.Storage.Blobs':    'Azure Blob',
  'Twilio':                 'Twilio',
  'SendGrid':               'SendGrid',
};

async function parseCsproj(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const csprojs = await glob(`${root.replace(/\\/g, '/')}/**/*.csproj`, {
      ignore: ['**/node_modules/**', '**/bin/**', '**/obj/**'],
      absolute: true,
    });
    const pkgs = new Set<string>();
    for (const file of csprojs) {
      const raw = await readFile(file, 'utf8');
      for (const m of raw.matchAll(/<PackageReference\s+Include="([^"]+)"/g)) {
        pkgs.add(m[1]);
      }
    }
    if (pkgs.size === 0) return empty();
    return {
      databases:    matchLibs(pkgs, DOTNET_DB_LIBS),
      httpClients:  [],
      frameworks:   matchLibs(pkgs, DOTNET_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(pkgs, DOTNET_API_LIBS),
    };
  } catch { return empty(); }
}

// ── Dart / Flutter (pubspec.yaml) ─────────────────────────────────────────────

const DART_DB_LIBS: LibMap = {
  'sqflite':       'SQLite',
  'hive':          'Hive',
  'drift':         'Drift',
  'isar':          'Isar',
  'objectbox':     'ObjectBox',
};
const DART_FRAMEWORK_LIBS: LibMap = {
  'flutter':       'Flutter',
  'flutter_riverpod': 'Riverpod',
  'bloc':          'BLoC',
  'get':           'GetX',
};
const DART_HTTP_LIBS: LibMap = {
  'http':          'http',
  'dio':           'Dio',
  'chopper':       'Chopper',
};
const DART_API_LIBS: LibMap = {
  'firebase_core':         'Firebase',
  'firebase_auth':         'Firebase',
  'cloud_firestore':       'Firebase',
  'stripe_payment':        'Stripe',
  'purchases_flutter':     'RevenueCat',
};

async function parsePubspecYaml(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'pubspec.yaml'), 'utf8');
    const pkgs = new Set<string>();
    // dependencies: / dev_dependencies: sections
    let inDeps = false;
    for (const line of raw.split('\n')) {
      if (/^(dependencies|dev_dependencies)\s*:/.test(line)) { inDeps = true; continue; }
      if (/^\S/.test(line) && !/^\s/.test(line)) inDeps = false;
      if (inDeps) {
        const m = line.match(/^\s{2}([a-zA-Z0-9_]+)\s*:/);
        if (m) pkgs.add(m[1]);
      }
    }
    return {
      databases:    matchLibs(pkgs, DART_DB_LIBS),
      httpClients:  matchLibs(pkgs, DART_HTTP_LIBS),
      frameworks:   matchLibs(pkgs, DART_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(pkgs, DART_API_LIBS),
    };
  } catch { return empty(); }
}

// ── Elixir (mix.exs) ─────────────────────────────────────────────────────────

const ELIXIR_DB_LIBS: LibMap = {
  'postgrex':    'PostgreSQL',
  'myxql':       'MySQL',
  'mongodb_driver': 'MongoDB',
  'redix':       'Redis',
  'ecto_sql':    'Ecto',
  'ecto':        'Ecto',
};
const ELIXIR_FRAMEWORK_LIBS: LibMap = {
  'phoenix':     'Phoenix',
  'plug':        'Plug',
  'bandit':      'Bandit',
};
const ELIXIR_API_LIBS: LibMap = {
  'stripity_stripe': 'Stripe',
  'ex_aws':          'AWS',
};

async function parseMixExs(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'mix.exs'), 'utf8');
    const pkgs = new Set<string>();
    for (const m of raw.matchAll(/\{:([a-zA-Z0-9_]+)\s*,/g)) {
      pkgs.add(m[1]);
    }
    return {
      databases:    matchLibs(pkgs, ELIXIR_DB_LIBS),
      httpClients:  [],
      frameworks:   matchLibs(pkgs, ELIXIR_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(pkgs, ELIXIR_API_LIBS),
    };
  } catch { return empty(); }
}

// ── Gradle / Kotlin / Android (build.gradle, build.gradle.kts) ───────────────

const GRADLE_DB_LIBS: LibMap = {
  'postgresql':          'PostgreSQL',
  'mysql-connector':     'MySQL',
  'spring-boot-starter-data-mongodb': 'MongoDB',
  'spring-boot-starter-data-redis':   'Redis',
  'lettuce-core':        'Redis',
  'jedis':               'Redis',
  'mongo-java-driver':   'MongoDB',
};
const GRADLE_FRAMEWORK_LIBS: LibMap = {
  'spring-boot-starter-web':       'Spring Boot',
  'spring-boot-starter':           'Spring Boot',
  'spring-webmvc':                 'Spring MVC',
  'ktor-server-core':              'Ktor',
  'retrofit':                      'Retrofit',
  'okhttp':                        'OkHttp',
  'quarkus-resteasy':              'Quarkus',
  'micronaut-http-server-netty':   'Micronaut',
};
const GRADLE_API_LIBS: LibMap = {
  'stripe-java':     'Stripe',
  'aws-java-sdk':    'AWS',
  'firebase-admin':  'Firebase',
  'twilio':          'Twilio',
};

async function parseGradleFiles(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const files = await glob(
      `${root.replace(/\\/g, '/')}/**/build.gradle{,.kts}`,
      { ignore: ['**/node_modules/**', '**/.gradle/**'], absolute: true }
    );
    const pkgs = new Set<string>();
    for (const file of files) {
      const raw = await readFile(file, 'utf8');
      // implementation 'group:artifact:version' or ("group:artifact:version")
      for (const m of raw.matchAll(/(?:implementation|api|compile|runtimeOnly)\s*['"(]([^'")\n]+)['"]/g)) {
        const artifact = m[1].split(':')[1]?.toLowerCase() ?? '';
        if (artifact) pkgs.add(artifact);
      }
    }
    if (pkgs.size === 0) return empty();
    return {
      databases:    matchLibs(pkgs, GRADLE_DB_LIBS),
      httpClients:  [],
      frameworks:   matchLibs(pkgs, GRADLE_FRAMEWORK_LIBS),
      externalAPIs: matchLibs(pkgs, GRADLE_API_LIBS),
    };
  } catch { return empty(); }
}

// ── Terraform (*.tf) ─────────────────────────────────────────────────────────

async function parseTerraformFiles(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  try {
    const files = await glob(
      `${root.replace(/\\/g, '/')}/**/*.tf`,
      { ignore: ['**/.terraform/**', '**/node_modules/**'], absolute: true }
    );
    for (const file of files) {
      const raw = await readFile(file, 'utf8');
      // DB resources
      if (/resource\s+"aws_db_instance"/.test(raw)) {
        const engine = raw.match(/engine\s*=\s*"([^"]+)"/)?.[1]?.toLowerCase() ?? '';
        if (engine.includes('postgres') && !result.databases.includes('PostgreSQL'))
          result.databases.push('PostgreSQL');
        if (engine.includes('mysql') && !result.databases.includes('MySQL'))
          result.databases.push('MySQL');
        if (engine.includes('mariadb') && !result.databases.includes('MySQL'))
          result.databases.push('MySQL');
        if (!engine && !result.databases.includes('RDS'))
          result.databases.push('RDS');
      }
      if (/resource\s+"aws_elasticache/.test(raw) && !result.databases.includes('Redis'))
        result.databases.push('Redis');
      if (/resource\s+"aws_dynamodb_table"/.test(raw) && !result.externalAPIs.includes('DynamoDB'))
        result.externalAPIs.push('DynamoDB');
      if (/resource\s+"google_sql_database/.test(raw) && !result.databases.includes('Cloud SQL'))
        result.databases.push('Cloud SQL');
      if (/resource\s+"azurerm_cosmosdb/.test(raw) && !result.databases.includes('Cosmos DB'))
        result.databases.push('Cosmos DB');
      if (/resource\s+"azurerm_sql/.test(raw) && !result.databases.includes('Azure SQL'))
        result.databases.push('Azure SQL');

      // Provider detection → externalAPIs
      if (/provider\s+"aws"/.test(raw) && !result.externalAPIs.includes('AWS'))
        result.externalAPIs.push('AWS');
      if (/provider\s+"google"/.test(raw) && !result.externalAPIs.includes('Google Cloud'))
        result.externalAPIs.push('Google Cloud');
      if (/provider\s+"azurerm"/.test(raw) && !result.externalAPIs.includes('Azure'))
        result.externalAPIs.push('Azure');
      if (/provider\s+"kubernetes"/.test(raw) && !result.frameworks.includes('Kubernetes'))
        result.frameworks.push('Kubernetes');
    }
  } catch { /* skip */ }
  return result;
}

// ── Dockerfile ───────────────────────────────────────────────────────────────

const DOCKERFILE_BASE_IMAGES: Record<string, { category: keyof StackInfo; name: string }> = {
  'node':                   { category: 'frameworks',  name: 'Node.js' },
  'python':                 { category: 'frameworks',  name: 'Python' },
  'ruby':                   { category: 'frameworks',  name: 'Rails' },
  'golang':                 { category: 'frameworks',  name: 'Go' },
  'rust':                   { category: 'frameworks',  name: 'Rust' },
  'php':                    { category: 'frameworks',  name: 'PHP' },
  'elixir':                 { category: 'frameworks',  name: 'Elixir' },
  'openjdk':                { category: 'frameworks',  name: 'Java' },
  'eclipse-temurin':        { category: 'frameworks',  name: 'Java' },
  'gradle':                 { category: 'frameworks',  name: 'Java' },
  'maven':                  { category: 'frameworks',  name: 'Java' },
  'swift':                  { category: 'frameworks',  name: 'Swift' },
  'dotnet':                 { category: 'frameworks',  name: 'ASP.NET Core' },
  'postgres':               { category: 'databases',   name: 'PostgreSQL' },
  'mysql':                  { category: 'databases',   name: 'MySQL' },
  'mariadb':                { category: 'databases',   name: 'MySQL' },
  'mongo':                  { category: 'databases',   name: 'MongoDB' },
  'redis':                  { category: 'databases',   name: 'Redis' },
  'elasticsearch':          { category: 'databases',   name: 'Elasticsearch' },
  'nginx':                  { category: 'httpClients', name: 'Nginx' },
  'traefik':                { category: 'httpClients', name: 'Traefik' },
  'rabbitmq':               { category: 'externalAPIs', name: 'RabbitMQ' },
  'kafka':                  { category: 'externalAPIs', name: 'Kafka' },
};

async function parseDockerfile(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  const files = await glob(`${root.replace(/\\/g, '/')}/**/Dockerfile*`, {
    ignore: ['**/node_modules/**', '**/.git/**', '**/vendor/**'],
    absolute: true,
  }).catch(() => [] as string[]);

  for (const file of files) {
    try {
      const raw = await readFile(file, 'utf8');

      // FROM <image>:<tag>  or  FROM <image> AS <stage>
      for (const m of raw.matchAll(/^FROM\s+([^\s:@]+)/gim)) {
        const fullImage = m[1].toLowerCase();
        // strip registry prefix (e.g. mcr.microsoft.com/dotnet/ → dotnet)
        const imageName = fullImage.split('/').pop() ?? fullImage;
        const mapped = DOCKERFILE_BASE_IMAGES[imageName] ??
          Object.entries(DOCKERFILE_BASE_IMAGES).find(([k]) => imageName.includes(k))?.[1];
        if (mapped) {
          const arr = result[mapped.category] as string[];
          if (!arr.includes(mapped.name)) arr.push(mapped.name);
        }
      }

      // RUN apt-get/apk/yum install patterns
      const installSection = raw.replace(/\\\n/g, ' '); // join continuation lines
      const installPkgs = (installSection.match(/(?:apt-get|apk|yum|dnf)\s+(?:install|add)\s+[^&\n]+/gi) ?? []).join(' ');
      if (/postgres/i.test(installPkgs) && !result.databases.includes('PostgreSQL'))
        result.databases.push('PostgreSQL');
      if (/mysql|mariadb/i.test(installPkgs) && !result.databases.includes('MySQL'))
        result.databases.push('MySQL');
      if (/redis/i.test(installPkgs) && !result.databases.includes('Redis'))
        result.databases.push('Redis');
      if (/mongo/i.test(installPkgs) && !result.databases.includes('MongoDB'))
        result.databases.push('MongoDB');
      if (/nginx/i.test(installPkgs) && !result.httpClients.includes('Nginx'))
        result.httpClients.push('Nginx');
    } catch { /* skip */ }
  }
  return result;
}

// ── Shell / Batch / PowerShell ────────────────────────────────────────────────

// 명령어 패턴 → 스택 항목 매핑
const SHELL_PATTERNS: Array<{ pattern: RegExp; category: keyof StackInfo; name: string }> = [
  // DB clients
  { pattern: /\bpsql\b|\bpg_dump\b|\bpg_restore\b/i,         category: 'databases',    name: 'PostgreSQL' },
  { pattern: /\bmysql\b|\bmysqldump\b|\bmysqlcheck\b/i,       category: 'databases',    name: 'MySQL' },
  { pattern: /\bmongosh\b|\bmongodump\b|\bmongorestore\b/i,   category: 'databases',    name: 'MongoDB' },
  { pattern: /\bredis-cli\b|\bredis-server\b/i,               category: 'databases',    name: 'Redis' },
  { pattern: /\belasticsearch\b|\bcurl.*:9200\b/i,            category: 'databases',    name: 'Elasticsearch' },
  // Infra tools
  { pattern: /\bkubectl\b|\bhelm\b/i,                         category: 'frameworks',   name: 'Kubernetes' },
  { pattern: /\bterraform\b|\btofu\b/i,                       category: 'frameworks',   name: 'Terraform' },
  { pattern: /\bdocker\s+(?:run|exec|compose)\b/i,            category: 'frameworks',   name: 'Docker' },
  { pattern: /\bpulumi\b/i,                                   category: 'frameworks',   name: 'Pulumi' },
  { pattern: /\bansible\b/i,                                  category: 'frameworks',   name: 'Ansible' },
  // Cloud CLIs
  { pattern: /\baws\s+\w/i,                                   category: 'externalAPIs', name: 'AWS' },
  { pattern: /\bgcloud\b|\bgsutil\b/i,                        category: 'externalAPIs', name: 'Google Cloud' },
  { pattern: /\baz\s+\w/i,                                    category: 'externalAPIs', name: 'Azure' },
  { pattern: /\bflyctl\b|\bfly\s+\w/i,                        category: 'externalAPIs', name: 'Fly.io' },
  { pattern: /\bvercel\b/i,                                   category: 'externalAPIs', name: 'Vercel' },
  { pattern: /\brailway\b/i,                                  category: 'externalAPIs', name: 'Railway' },
  { pattern: /\bheroku\b/i,                                   category: 'externalAPIs', name: 'Heroku' },
  // HTTP / API
  { pattern: /\bcurl[^\n]+stripe\.com/i,                      category: 'externalAPIs', name: 'Stripe' },
  { pattern: /\bcurl[^\n]+openai\.com/i,                      category: 'externalAPIs', name: 'OpenAI' },
  { pattern: /\bcurl[^\n]+api\.anthropic\.com/i,              category: 'externalAPIs', name: 'Anthropic' },
  { pattern: /\bnginx\b|\bapache2\b|\bhttpd\b/i,              category: 'httpClients',  name: 'Nginx' },
  // Env variable patterns (export KEY=value  /  SET KEY=value)
  { pattern: /(?:export|set)\s+DATABASE_URL=postgres/i,       category: 'databases',    name: 'PostgreSQL' },
  { pattern: /(?:export|set)\s+DATABASE_URL=mysql/i,          category: 'databases',    name: 'MySQL' },
  { pattern: /(?:export|set)\s+REDIS_URL=/i,                  category: 'databases',    name: 'Redis' },
  { pattern: /(?:export|set)\s+MONGO.*URI=/i,                 category: 'databases',    name: 'MongoDB' },
  { pattern: /(?:export|set)\s+STRIPE_/i,                     category: 'externalAPIs', name: 'Stripe' },
  { pattern: /(?:export|set)\s+(?:AWS_|AMAZON_)/i,            category: 'externalAPIs', name: 'AWS' },
  { pattern: /(?:export|set)\s+OPENAI_API_KEY/i,              category: 'externalAPIs', name: 'OpenAI' },
  { pattern: /(?:export|set)\s+ANTHROPIC_API_KEY/i,           category: 'externalAPIs', name: 'Anthropic' },
];

const IGNORE_DIRS = ['**/node_modules/**', '**/.git/**', '**/vendor/**', '**/dist/**', '**/build/**'];

async function parseShellScripts(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  const posixRoot = root.replace(/\\/g, '/');

  const files = await glob(
    `${posixRoot}/**/*.{sh,bash,zsh,fish,bat,cmd,ps1,psm1}`,
    { ignore: IGNORE_DIRS, absolute: true }
  ).catch(() => [] as string[]);

  for (const file of files) {
    try {
      const raw = await readFile(file, 'utf8');
      for (const { pattern, category, name } of SHELL_PATTERNS) {
        if (pattern.test(raw)) {
          const arr = result[category] as string[];
          if (!arr.includes(name)) arr.push(name);
        }
      }
    } catch { /* skip */ }
  }
  return result;
}

// ── Makefile ──────────────────────────────────────────────────────────────────

const MAKEFILE_PATTERNS: Array<{ pattern: RegExp; category: keyof StackInfo; name: string }> = [
  { pattern: /\bpsql\b|\bpg_dump\b/i,          category: 'databases',    name: 'PostgreSQL' },
  { pattern: /\bmysql\b|\bmysqldump\b/i,        category: 'databases',    name: 'MySQL' },
  { pattern: /\bmongosh\b|\bmongodump\b/i,      category: 'databases',    name: 'MongoDB' },
  { pattern: /\bredis-cli\b/i,                  category: 'databases',    name: 'Redis' },
  { pattern: /\bkubectl\b|\bhelm\b/i,           category: 'frameworks',   name: 'Kubernetes' },
  { pattern: /\bterraform\b|\btofu\b/i,         category: 'frameworks',   name: 'Terraform' },
  { pattern: /\bdocker\s/i,                     category: 'frameworks',   name: 'Docker' },
  { pattern: /\baws\s/i,                        category: 'externalAPIs', name: 'AWS' },
  { pattern: /\bgcloud\b/i,                     category: 'externalAPIs', name: 'Google Cloud' },
  { pattern: /\baz\s/i,                         category: 'externalAPIs', name: 'Azure' },
];

async function parseMakefile(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  for (const name of ['Makefile', 'makefile', 'GNUmakefile']) {
    try {
      const raw = await readFile(path.join(root, name), 'utf8');
      for (const { pattern, category, name: techName } of MAKEFILE_PATTERNS) {
        if (pattern.test(raw)) {
          const arr = result[category] as string[];
          if (!arr.includes(techName)) arr.push(techName);
        }
      }
    } catch { /* skip */ }
  }
  return result;
}

// ── CI/CD YAML (GitHub Actions, GitLab CI, CircleCI, Azure Pipelines) ─────────

const CI_SERVICE_IMAGES: Record<string, { category: keyof StackInfo; name: string }> = {
  'postgres':       { category: 'databases',    name: 'PostgreSQL' },
  'postgresql':     { category: 'databases',    name: 'PostgreSQL' },
  'mysql':          { category: 'databases',    name: 'MySQL' },
  'mariadb':        { category: 'databases',    name: 'MySQL' },
  'mongo':          { category: 'databases',    name: 'MongoDB' },
  'mongodb':        { category: 'databases',    name: 'MongoDB' },
  'redis':          { category: 'databases',    name: 'Redis' },
  'elasticsearch':  { category: 'databases',    name: 'Elasticsearch' },
  'rabbitmq':       { category: 'externalAPIs', name: 'RabbitMQ' },
  'kafka':          { category: 'externalAPIs', name: 'Kafka' },
};

const CI_SETUP_ACTIONS: Record<string, { category: keyof StackInfo; name: string }> = {
  'actions/setup-node':    { category: 'frameworks',   name: 'Node.js' },
  'actions/setup-python':  { category: 'frameworks',   name: 'Python' },
  'actions/setup-java':    { category: 'frameworks',   name: 'Java' },
  'actions/setup-go':      { category: 'frameworks',   name: 'Go' },
  'actions/setup-dotnet':  { category: 'frameworks',   name: 'ASP.NET Core' },
  'ruby/setup-ruby':       { category: 'frameworks',   name: 'Rails' },
  'dtolnay/rust-toolchain':{ category: 'frameworks',   name: 'Rust' },
  'aws-actions/':          { category: 'externalAPIs', name: 'AWS' },
  'google-github-actions/':{ category: 'externalAPIs', name: 'Google Cloud' },
  'azure/':                { category: 'externalAPIs', name: 'Azure' },
};

async function parseCIYaml(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  const posixRoot = root.replace(/\\/g, '/');

  const ciFiles = [
    ...await glob(`${posixRoot}/.github/workflows/*.{yml,yaml}`, { absolute: true }).catch(() => []),
    ...await glob(`${posixRoot}/.circleci/*.{yml,yaml}`, { absolute: true }).catch(() => []),
    ...await glob(`${posixRoot}/azure-pipelines*.{yml,yaml}`, { absolute: true }).catch(() => []),
  ];
  for (const fixed of ['.gitlab-ci.yml', '.gitlab-ci.yaml', 'Jenkinsfile', '.travis.yml']) {
    ciFiles.push(path.join(root, fixed));
  }

  for (const file of ciFiles) {
    try {
      const raw = await readFile(file, 'utf8');

      // service container images (GitHub Actions, GitLab CI)
      for (const m of raw.matchAll(/image:\s*["']?([a-zA-Z0-9._/-]+)/g)) {
        const imageName = m[1].split('/').pop()?.split(':')[0]?.toLowerCase() ?? '';
        const mapped = CI_SERVICE_IMAGES[imageName];
        if (mapped) {
          const arr = result[mapped.category] as string[];
          if (!arr.includes(mapped.name)) arr.push(mapped.name);
        }
      }

      // GitHub Actions: uses: action@version
      for (const m of raw.matchAll(/uses:\s*["']?([^\s'"@]+)/g)) {
        const action = m[1];
        for (const [prefix, info] of Object.entries(CI_SETUP_ACTIONS)) {
          if (action.startsWith(prefix)) {
            const arr = result[info.category] as string[];
            if (!arr.includes(info.name)) arr.push(info.name);
          }
        }
      }

      // env / environment patterns
      if (/DATABASE_URL\s*[:=]\s*postgres/i.test(raw) && !result.databases.includes('PostgreSQL'))
        result.databases.push('PostgreSQL');
      if (/DATABASE_URL\s*[:=]\s*mysql/i.test(raw) && !result.databases.includes('MySQL'))
        result.databases.push('MySQL');
      if (/REDIS_URL\s*[:=]/i.test(raw) && !result.databases.includes('Redis'))
        result.databases.push('Redis');
    } catch { /* file not found — skip */ }
  }
  return result;
}

// ── Kubernetes YAML ───────────────────────────────────────────────────────────

async function parseKubernetesYaml(root: string): Promise<StackInfo> {
  const result: StackInfo = { databases: [], httpClients: [], frameworks: [], externalAPIs: [] };
  const posixRoot = root.replace(/\\/g, '/');

  // k8s 디렉터리나 k8s/ manifest/ deploy/ infra/ 하위 YAML만 스캔
  const files = await glob(
    `${posixRoot}/{k8s,kubernetes,manifests,manifest,deploy,infra,helm}/**/*.{yml,yaml}`,
    { ignore: IGNORE_DIRS, absolute: true }
  ).catch(() => [] as string[]);

  for (const file of files) {
    try {
      const raw = await readFile(file, 'utf8');
      for (const m of raw.matchAll(/image:\s*["']?([a-zA-Z0-9._/-]+)/g)) {
        const imageName = m[1].split('/').pop()?.split(':')[0]?.toLowerCase() ?? '';
        const mapped = DOCKER_IMAGE_MAP[imageName];
        if (mapped) {
          const arr = result[mapped.category] as string[];
          if (!arr.includes(mapped.name)) arr.push(mapped.name);
        }
      }
      if (/kind:\s*Ingress/i.test(raw) && !result.httpClients.includes('Nginx'))
        result.httpClients.push('Nginx');
    } catch { /* skip */ }
  }
  return result;
}

// ── pyproject.toml (Poetry / PDM / Hatch) ────────────────────────────────────

async function parsePyprojectToml(root: string): Promise<StackInfo> {
  const empty = (): StackInfo => ({ databases: [], httpClients: [], frameworks: [], externalAPIs: [] });
  try {
    const raw = await readFile(path.join(root, 'pyproject.toml'), 'utf8');
    const pkgs = new Set<string>();
    // [tool.poetry.dependencies] / [project.dependencies] sections — grab package names
    for (const m of raw.matchAll(/^([a-zA-Z0-9_-]+)\s*=\s*["'^~{><!]/gm)) {
      pkgs.add(m[1].toLowerCase());
    }
    return {
      databases:    matchLibs(pkgs, PY_DB_LIBS),
      httpClients:  matchLibs(pkgs, PY_HTTP_LIBS),
      frameworks:   matchLibs(pkgs, PY_FRAMEWORK_LIBS),
      externalAPIs: [],
    };
  } catch { return empty(); }
}

// ── Public API ───────────────────────────────────────────────────────────────

export async function detectStack(workspaceRoot: string): Promise<StackInfo> {
  // Use glob to discover source files
  const posixRoot = workspaceRoot.replace(/\\/g, '/');
  const pattern = `${posixRoot}/**/*.{ts,tsx,js,jsx,py}`;
  const files = await glob(pattern, {
    ignore: [
      '**/node_modules/**',
      '**/.git/**',
      '**/dist/**',
      '**/build/**',
      '**/.venv/**',
      '**/__pycache__/**',
    ],
    absolute: true,
  });

  const tsJsFiles = files.filter(f => /\.[jt]sx?$/.test(f));
  const pyFiles = files.filter(f => f.endsWith('.py'));

  const tsImports = extractTsJsImports(tsJsFiles);
  const [
    pyImports, pkgDeps, reqDeps, pomExtras,
    goInfo, rustInfo, dockerInfo, envInfo,
    rubyInfo, phpInfo, dotnetInfo, dartInfo, elixirInfo, gradleInfo, terraformInfo,
    dockerfileInfo, shellInfo, makefileInfo, ciInfo, k8sInfo, pyprojectInfo,
  ] = await Promise.all([
    extractPythonImports(pyFiles),
    parsePackageJson(workspaceRoot),
    parseRequirementsTxt(workspaceRoot),
    parsePomXml(workspaceRoot),
    parseGoMod(workspaceRoot),
    parseCargoToml(workspaceRoot),
    parseDockerCompose(workspaceRoot),
    parseEnvFiles(workspaceRoot),
    parseGemfile(workspaceRoot),
    parseComposerJson(workspaceRoot),
    parseCsproj(workspaceRoot),
    parsePubspecYaml(workspaceRoot),
    parseMixExs(workspaceRoot),
    parseGradleFiles(workspaceRoot),
    parseTerraformFiles(workspaceRoot),
    parseDockerfile(workspaceRoot),
    parseShellScripts(workspaceRoot),
    parseMakefile(workspaceRoot),
    parseCIYaml(workspaceRoot),
    parseKubernetesYaml(workspaceRoot),
    parsePyprojectToml(workspaceRoot),
  ]);

  // Merge per ecosystem
  const allNodeImports = new Set([...tsImports, ...pkgDeps]);
  const allPyImports = new Set([...pyImports, ...reqDeps]);

  const pomFrameworks = pomExtras.filter(e => ['Spring'].includes(e));
  const pomDatabases  = pomExtras.filter(e => ['MySQL', 'PostgreSQL', 'Redis'].includes(e));

  const baseInfo: StackInfo = {
    databases: [
      ...matchLibs(allNodeImports, DB_LIBS),
      ...matchLibs(allPyImports, PY_DB_LIBS),
      ...pomDatabases,
    ],
    httpClients: [
      ...matchLibs(allNodeImports, HTTP_LIBS),
      ...matchLibs(allPyImports, PY_HTTP_LIBS),
    ],
    frameworks: [
      ...matchLibs(allNodeImports, FRAMEWORK_LIBS),
      ...matchLibs(allPyImports, PY_FRAMEWORK_LIBS),
      ...pomFrameworks,
    ],
    externalAPIs: matchLibs(allNodeImports, EXTERNAL_API_LIBS),
  };

  return mergeStackInfo(
    baseInfo,
    goInfo, rustInfo,
    dockerInfo, envInfo,
    rubyInfo, phpInfo, dotnetInfo, dartInfo, elixirInfo, gradleInfo, terraformInfo,
    dockerfileInfo, shellInfo, makefileInfo, ciInfo, k8sInfo, pyprojectInfo
  );
}

/**
 * 단일 파일만 분석. package.json/requirements.txt는 무시하고
 * 해당 파일의 import 구문에서만 스택을 감지한다.
 */
export async function detectStackForFile(filePath: string): Promise<StackInfo> {
  const isTsJs = /\.[jt]sx?$/.test(filePath);
  const isPy = filePath.endsWith('.py');

  const tsImports = isTsJs ? extractTsJsImports([filePath]) : new Set<string>();
  const pyImports = isPy ? await extractPythonImports([filePath]) : new Set<string>();

  return {
    databases:    [...new Set([...matchLibs(tsImports, DB_LIBS),        ...matchLibs(pyImports, PY_DB_LIBS)])],
    httpClients:  [...new Set([...matchLibs(tsImports, HTTP_LIBS),      ...matchLibs(pyImports, PY_HTTP_LIBS)])],
    frameworks:   [...new Set([...matchLibs(tsImports, FRAMEWORK_LIBS), ...matchLibs(pyImports, PY_FRAMEWORK_LIBS)])],
    externalAPIs: [...new Set(matchLibs(tsImports, EXTERNAL_API_LIBS))],
  };
}
