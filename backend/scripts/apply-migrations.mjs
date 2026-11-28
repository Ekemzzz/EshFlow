import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/config/database.js';

// Applies pending migrations through the pooled connection because the Neon
// direct endpoint (TCP 5432) is unreachable from this network. Records each
// migration in _prisma_migrations with Prisma's SHA-256 checksum convention so
// `prisma migrate deploy` recognizes them once a direct connection is available.
const migrationsDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'prisma',
  'migrations',
);

async function ensureMigrationsTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )
  `);
}

async function appliedMigrationNames() {
  const rows = await prisma.$queryRaw`
    SELECT migration_name FROM "_prisma_migrations" WHERE rolled_back_at IS NULL
  `;
  return new Set(rows.map((row) => row.migration_name));
}

async function applyMigration(migrationName) {
  const sql = await readFile(
    path.join(migrationsDirectory, migrationName, 'migration.sql'),
    'utf8',
  );
  const checksum = createHash('sha256').update(sql).digest('hex');
  const statements = sql
    .split(/;\s*\n/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);

  await prisma.$transaction(
    async (tx) => {
      for (const statement of statements) {
        await tx.$executeRawUnsafe(statement);
      }
      await tx.$executeRawUnsafe(
        `INSERT INTO "_prisma_migrations"
         (id, checksum, finished_at, migration_name, started_at, applied_steps_count)
       VALUES ($1, $2, now(), $3, now(), $4)`,
        randomUUID(),
        checksum,
        migrationName,
        statements.length,
      );
    },
    // Pooled HTTP round-trips are slow; the default 5s timeout expires mid-DDL.
    { maxWait: 10000, timeout: 120000 },
  );
  console.log(`Applied ${migrationName} (${statements.length} statements).`);
}

try {
  await ensureMigrationsTable();
  const applied = await appliedMigrationNames();
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  const pending = entries
    .filter((entry) => entry.isDirectory() && !applied.has(entry.name))
    .map((entry) => entry.name)
    .sort();

  if (pending.length === 0) {
    console.log('No pending migrations.');
  } else {
    for (const migrationName of pending) {
      await applyMigration(migrationName);
    }
  }
} catch (error) {
  console.error('Migration failed:', error.message || error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
