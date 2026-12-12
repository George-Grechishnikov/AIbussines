import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL to the Rosa PostgreSQL database.");

const client = new pg.Client({ connectionString });
const directory = new URL("../db/migrations/", import.meta.url);

await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(752062324)");
  await client.query("CREATE TABLE IF NOT EXISTS rosa_migrations (name text PRIMARY KEY)");
  const applied = new Set((await client.query("SELECT name FROM rosa_migrations")).rows.map(row => row.name));
  for (const name of (await readdir(directory)).filter(file => /^\d+_.*\.sql$/.test(file)).sort()) {
    if (applied.has(name)) continue;
    await client.query(await readFile(new URL(name, directory), "utf8"));
    await client.query("INSERT INTO rosa_migrations (name) VALUES ($1)", [name]);
    console.log("Applied", name);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
