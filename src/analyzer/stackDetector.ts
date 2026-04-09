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
  'firebase': 'Firebase',
  'firebase-admin': 'Firebase',
  'openai': 'OpenAI',
  '@anthropic-ai/sdk': 'Anthropic',
  '@google-cloud/storage': 'Google Cloud',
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
  try {
    const raw = await readFile(path.join(root, 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      deps.add(dep);
    }
  } catch {
    // no package.json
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
  const [pyImports, pkgDeps, reqDeps, pomExtras] = await Promise.all([
    extractPythonImports(pyFiles),
    parsePackageJson(workspaceRoot),
    parseRequirementsTxt(workspaceRoot),
    parsePomXml(workspaceRoot),
  ]);

  // Merge per ecosystem
  const allNodeImports = new Set([...tsImports, ...pkgDeps]);
  const allPyImports = new Set([...pyImports, ...reqDeps]);

  const pomFrameworks = pomExtras.filter(e =>
    ['Spring'].includes(e)
  );
  const pomDatabases = pomExtras.filter(e =>
    ['MySQL', 'PostgreSQL', 'Redis'].includes(e)
  );

  const databases = [
    ...matchLibs(allNodeImports, DB_LIBS),
    ...matchLibs(allPyImports, PY_DB_LIBS),
    ...pomDatabases,
  ];

  const httpClients = [
    ...matchLibs(allNodeImports, HTTP_LIBS),
    ...matchLibs(allPyImports, PY_HTTP_LIBS),
  ];

  const frameworks = [
    ...matchLibs(allNodeImports, FRAMEWORK_LIBS),
    ...matchLibs(allPyImports, PY_FRAMEWORK_LIBS),
    ...pomFrameworks,
  ];

  const externalAPIs = matchLibs(allNodeImports, EXTERNAL_API_LIBS);

  return {
    databases: [...new Set(databases)],
    httpClients: [...new Set(httpClients)],
    frameworks: [...new Set(frameworks)],
    externalAPIs: [...new Set(externalAPIs)],
  };
}
