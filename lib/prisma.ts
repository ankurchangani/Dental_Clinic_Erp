import { PrismaPg } from '@prisma/adapter-pg'
import { Prisma, PrismaClient } from './generated/prisma/client'
import { pgPoolConfig } from './database-url'
import { withAuditLog } from './audit-log'

type Adapter = NonNullable<ConstructorParameters<typeof PrismaClient>[0]['adapter']>

// PostgreSQL string filters (`contains`, `startsWith`, `endsWith`) are
// case-sensitive by default (unlike MySQL's *_ci collations). Inject
// `mode: 'insensitive'` recursively on `where` clauses so every ERP search
// matches regardless of letter case.
function addInsensitiveMode(node: unknown): unknown {
  if (!node || typeof node !== 'object' || node instanceof Date || Buffer.isBuffer(node)) {
    return node
  }
  if (Array.isArray(node)) {
    return node.map(addInsensitiveMode)
  }
  const record = node as Record<string, unknown>
  const next: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    next[key] = addInsensitiveMode(value)
  }
  const stringFilterValue = next.contains ?? next.startsWith ?? next.endsWith
  if (typeof stringFilterValue === 'string' && !('mode' in next)) {
    next.mode = 'insensitive'
  }
  return next
}

function withCaseInsensitiveSearch(client: PrismaClient): PrismaClient {
  return client.$extends({
    name: 'pg-case-insensitive-search',
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          if (args && typeof args === 'object' && 'where' in args && args.where) {
            return query({
              ...args,
              where: addInsensitiveMode(args.where),
            } as typeof args)
          }
          return query(args)
        },
      },
    },
  }) as unknown as PrismaClient
}

// Prisma 7 talks to PostgreSQL (e.g. Supabase) through the node-postgres (`pg`)
// driver adapter; DATABASE_URL is translated into pool settings.
function createAdapter(): Adapter {
  const url = process.env.DATABASE_URL
  if (!url) {
    // `next build` loads this module without a database. Fail on first use,
    // as Prisma did before, rather than on import.
    return {
      provider: 'postgres',
      adapterName: '@prisma/adapter-pg',
      connect: () => Promise.reject(new Error('DATABASE_URL is not set')),
    }
  }
  const { poolConfig, schema } = pgPoolConfig(url)
  return new PrismaPg(poolConfig, schema ? { schema } : undefined)
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Every write to a clinic table goes into the audit log (lib/audit-log.ts).
export const prisma =
  globalForPrisma.prisma ??
  withAuditLog(
    withCaseInsensitiveSearch(
      new PrismaClient({
        adapter: createAdapter(),
        log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
      })
    )
  )

// One client per process, in production too: Next.js bundles this module into
// several server chunks (route handlers, pages, proxy.ts), and each copy would
// otherwise open its own pool of connection_limit connections.
globalForPrisma.prisma = prisma

export default prisma
