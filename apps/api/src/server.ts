import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { closeSocketServer, initSocketServer } from './realtime/socketServer.js';

const app = createApp();
const server = http.createServer(app);
initSocketServer(server);

server.listen(env.PORT, () => {
  console.log(`[API] Server listening on http://localhost:${env.PORT} (${env.NODE_ENV} mode)`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[API] Received ${signal}. Shutting down gracefully...`);
  await closeSocketServer();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
