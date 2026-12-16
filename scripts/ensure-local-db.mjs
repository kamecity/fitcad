import net from "node:net";
import pgPkg from "pg";

const { Client } = pgPkg;
const HOST = "127.0.0.1";
const PORT = 5432;
const DB_NAME = "fitcad";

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

async function main() {
  const open = await isPortOpen(HOST, PORT);
  if (!open) {
    console.error(`[db:ensure] PostgreSQL is not running on ${HOST}:${PORT}. Start it with 'npm run db:local'.`);
    process.exit(1);
  }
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
      console.log(`[db:ensure] Created database "${DB_NAME}".`);
    } else {
      console.log(`[db:ensure] Database "${DB_NAME}" is ready.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[db:ensure] Error:", err);
  process.exit(1);
});
