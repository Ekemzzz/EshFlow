import { app } from './app.js';
import { prisma } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { runDeadlineReminderSweep } from './services/notification.service.js';
import { closeRealtime, initRealtime } from './services/realtime.service.js';

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info(
    {
      host: env.HOST,
      port: env.PORT,
      environment: env.NODE_ENV,
    },
    'Eshflow backend listening',
  );
});

initRealtime(server);

// Approaching-deadline reminders run in-process every 15 minutes; the sweep
// dedupes per task/user/day, so restarts and overlaps stay quiet.
function sweepDeadlines() {
  runDeadlineReminderSweep().catch((error) => {
    logger.error({ err: error }, 'Deadline reminder sweep failed');
  });
}
const startupSweep = setTimeout(sweepDeadlines, 10_000);
const deadlineInterval = setInterval(sweepDeadlines, 15 * 60 * 1000);

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down Eshflow backend');

  clearTimeout(startupSweep);
  clearInterval(deadlineInterval);
  closeRealtime();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
