import app from './app';
import { env } from './config/env';
import { connectDB, disconnectDB } from './config/db';
import { disconnectRedis } from './config/redis';
import { Profile } from './models/Profile';
import { Project } from './models/Project';
import { GithubConfig } from './models/GithubConfig';

// Global handler for unhandled promise rejections
process.on('unhandledRejection', (reason: unknown) => {
  console.error('[Process] Unhandled Promise Rejection:', reason);
  process.exit(1);
});

process.on('uncaughtException', (err: Error) => {
  console.error('[Process] Uncaught Exception:', err);
  process.exit(1);
});

async function startServer(): Promise<void> {
  // 1. Connect to MongoDB
  await connectDB();

  // 2. Ensure indexes exist before listening per prompt.md section 4
  console.log('[Database] Synchronizing schema indexes...');
  await Promise.all([Profile.init(), Project.init(), GithubConfig.init()]);
  console.log('[Database] Profile, Project, and GithubConfig indexes initialized.');

  // 3. Start listening on PORT
  const server = app.listen(env.PORT, () => {
    console.log(`[Server] Portfolio API listening on port ${env.PORT} in ${env.NODE_ENV} mode`);
  });

  // 4. Graceful shutdown handler
  const shutdown = async (signal: string) => {
    console.log(`[Server] ${signal} received. Initiating graceful shutdown...`);

    // Force exit timeout after 10 seconds per prompt.md section 4
    const forceExitTimer = setTimeout(() => {
      console.error('[Server] Forced shutdown timeout (10s) elapsed. Exiting immediately.');
      process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    server.close(async () => {
      console.log('[Server] HTTP server stopped accepting connections.');
      try {
        await disconnectDB();
        await disconnectRedis();
        console.log('[Server] Graceful shutdown completed cleanly.');
        process.exit(0);
      } catch (err) {
        console.error('[Server] Error during shutdown:', err);
        process.exit(1);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
