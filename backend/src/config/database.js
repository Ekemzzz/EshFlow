import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '../../generated/prisma/client.ts';
import { env } from './env.js';

const globalForPrisma = globalThis;

const adapter = new PrismaNeon({
  connectionString: env.DATABASE_URL,
});

export const prisma =
  globalForPrisma.eshflowPrisma ??
  new PrismaClient({
    adapter,
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.eshflowPrisma = prisma;
}
