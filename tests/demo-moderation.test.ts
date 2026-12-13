import { afterEach, expect, it, vi } from "vitest";
import { demoModerationEnabled, getProfile } from "@/server/marketplace/profiles";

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
  expect(demoModerationEnabled()).toBe(false);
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
});
