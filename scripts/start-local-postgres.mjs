import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import pgPkg from "pg";

const { Client } = pgPkg;
const HOST = "127.0.0.1";
const PORT = 5432;
const DB_NAME = "fitcad";
const DATA_DIR = path.join(process.cwd(), ".pgdata");

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function ensureDatabaseOnRunningServer() {
  const client = new Client({
    host: HOST,
    port: PORT,
    user: "postgres",
    password: "postgres",
    database: "postgres",
  });
  await client.connect();
  try {
    const res = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [DB_NAME]
    );
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${DB_NAME}"`);
      console.log(`[db:local] Created database "${DB_NAME}" on existing PostgreSQL instance.`);
    } else {
      console.log(`[db:local] Database "${DB_NAME}" already exists on ${HOST}:${PORT}.`);
    }
  } finally {
    await client.end();
  }
}

async function main() {
  if (await isPortOpen(HOST, PORT)) {
    console.log(`[db:local] PostgreSQL is already listening on ${HOST}:${PORT}.`);
    await ensureDatabaseOnRunningServer();
    process.exit(0);
  }

  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: "postgres",
    password: "postgres",
    port: PORT,
    persistent: true,
    onLog: (msg) => {
      if (process.env.DEBUG_PG === "true") {
        console.log(msg);
      }
    },
  });

  const pgVersionFile = path.join(DATA_DIR, "PG_VERSION");
  if (!fs.existsSync(pgVersionFile)) {
    console.log("[db:local] Initializing embedded PostgreSQL cluster...");
    await pg.initialise();
  }

  console.log("[db:local] Starting embedded PostgreSQL on 127.0.0.1:5432...");
  await pg.start();

  try {
    await pg.createDatabase(DB_NAME);
    console.log(`[db:local] Created database "${DB_NAME}".`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("already exists")) {
      console.log(`[db:local] Database "${DB_NAME}" already exists.`);
    } else {
      throw err;
    }
  }

  console.log("[db:local] Ready: postgresql://postgres:postgres@127.0.0.1:5432/fitcad");

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[db:local] Received ${signal}, stopping PostgreSQL...`);
    try {
      await pg.stop();
    } catch (e) {
      console.error("[db:local] Error during stop:", e);
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  setInterval(() => {}, 60_000);
}

main().catch((err) => {
  console.error("[db:local] Failed to start PostgreSQL:", err);
  process.exit(1);
});
