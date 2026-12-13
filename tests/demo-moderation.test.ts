import { afterEach, expect, it, vi } from "vitest";
import { demoModeration, getProfile } from "@/server/marketplace/profiles";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/server/marketplace/db", () => ({ database: () => ({ query }) }));
afterEach(() => {
  vi.unstubAllEnvs();
  query.mockReset();
});

it.each([
  ["production", "postgresql://localhost/rosa_vector_local"],
  ["development", "postgresql://example.org/rosa_vector_local"],
  ["development", "postgresql://localhost/rosa_production"],
  ["development", "postgresql://localhost/rosa_vector_local?host=example.org"],
])("за пределами локального демо проверку выполняет модератор (%s, %s)", async (mode, url) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("DATABASE_URL", url);
  expect(demoModeration()).toBeNull();
  query.mockResolvedValue({ rows: [{ status: "pending" }] });
  expect((await getProfile("test"))?.status).toBe("pending");
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][0]).toMatch(/^SELECT/);
});

it("при чтении возвращает опубликованную версию демопрофиля", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/rosa_vector_local");
  query.mockResolvedValue({ rows: [{ status: "published", revision: 3 }] });
  expect(await getProfile("test")).toEqual({ status: "published", revision: 3 });
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][0]).toMatch(/^UPDATE/);
  expect(query.mock.calls[0][1]).toEqual(["test", false, 2000, "rosa_vector_local"]);
});

it.each([
  ["development", "http://127.0.0.1:3130", "postgresql:///rosa_marketplace_final?host=%2Ftmp%2Frosa&port=55432&user=rosa", true],
  ["production", "http://127.0.0.1:3130", "postgresql://localhost/rosa_marketplace_final", false],
  ["development", "https://rosa.example.org", "postgresql://localhost/rosa_marketplace_final", false],
  ["development", "http://127.0.0.1:3130", "postgresql://localhost/rosa_marketplace_final?host=example.org", false],
  ["development", "http://127.0.0.1:3130", "postgresql://example.org/rosa_marketplace_final?host=%2Ftmp%2Frosa&host=", false],
])("явное включение демомодерации (%s, %s, %s)", async (mode, origin, url, allowed) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("ROSA_APP_ORIGIN", origin);
  vi.stubEnv("ROSA_LOCAL_DEMO_MODERATION", "true");
  vi.stubEnv("DATABASE_URL", url);
  query.mockResolvedValue({ rows: [{ status: allowed ? "published" : "pending" }] });
  expect((await getProfile("test"))?.status).toBe(allowed ? "published" : "pending");
  if (allowed) expect(query.mock.calls[0][1]).toEqual(["test", true, 2000, "rosa_marketplace_final"]);
  else expect(query.mock.calls[0][0]).toMatch(/^SELECT/);
});
