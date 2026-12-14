import { pathToFileURL } from "node:url";
import { createApp } from "./src/app.js";
import { loadConfig } from "./src/config/env.js";
import { connectDatabase, disconnectDatabase } from "./src/db/connect.js";

function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      server.removeListener("error", reject);
      resolve(server);
    });
    server.once("error", reject);
  });
}

export async function startServer({
  config = loadConfig(),
  connect = connectDatabase,
  disconnect = disconnectDatabase,
  app,
  listenOnPort = listen,
  registerSignals = true,
} = {}) {
  await connect(config.mongoUri);
  const server = await listenOnPort(app ?? createApp(config), config.port);
  let isShuttingDown = false;

  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    if (signal) console.info(`Received ${signal}; shutting down.`);

    try {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      await disconnect();
      if (signal) process.exitCode = 0;
    } catch {
      console.error("Graceful shutdown failed.");
      if (signal) process.exitCode = 1;
    }
  };

  if (registerSignals) {
    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
  }

  console.info(`HTTP server listening on port ${config.port}.`);
  return { server, shutdown };
}

async function main() {
  try {
    await startServer();
  } catch (error) {
    console.error("Backend startup failed:", {
      name: error?.name,
      message: error?.message,
      code: error?.code,
    });
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
