import "server-only";
import pg from "pg";
import { ApiFailure } from "@/server/http";

let pool: pg.Pool | undefined;
export function database() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new ApiFailure(503, "MARKETPLACE_UNAVAILABLE", "База маркетплейса не настроена.");
  if (!pool) {
    pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 15000,
      statement_timeout: 8000,
      max: 8,
    });
    pool.on("error", () => console.error("Rosa marketplace database idle connection failed."));
  }
  return pool;
}
