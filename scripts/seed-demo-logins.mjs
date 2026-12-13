// Запустить после старта локального dev-сервера: node --env-file-if-exists=.env.local scripts/seed-demo-logins.mjs
import { demoDeveloper, demoOwner } from "../src/shared/demo-logins.ts";

const origin = process.env.ROSA_APP_ORIGIN || "http://127.0.0.1:39179";
const url = new URL(origin);
if (process.env.NODE_ENV === "production" || url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || origin !== url.origin) {
  throw new Error("Демоаккаунты доступны только на локальном HTTP-сервере разработки.");
}

async function request(path, { method = "GET", cookie, body, allowDuplicate = false } = {}) {
  const headers = { origin, "Content-Type": "application/json" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(origin + "/api/" + path, {
    method, headers, redirect: "error", body: JSON.stringify(body),
  });
  if (allowDuplicate && response.status === 409) return null;
  if (!response.ok) throw new Error(path + " HTTP " + response.status);
  return { data: response.status === 204 ? null : await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function login(path, credentials, name) {
  const created = await request(path, {
    method: "POST", body: { action: "register", ...credentials, name }, allowDuplicate: true,
  });
  // Проверяем именно вход с паролем, включая повторный запуск поверх существующих демопрофилей.
  const session = await request(path, {
    method: "POST", body: { action: "login", ...credentials }, cookie: created?.cookie,
  });
  if (!session.cookie || !session.data.user?.id) throw new Error("Не удалось начать сессию " + path);
  return session.cookie;
}

const owner = await login("account", demoOwner, "Мария Белова");
try {
  const workspace = await request("workspace", { cookie: owner });
  if (!workspace.data.companies.length) {
    await request("workspace", {
      method: "POST", cookie: owner,
      body: { action: "create", name: "Демо · Клиника «Ясность»", industry: "Медицина" },
    });
  }
  console.log("Предприниматель вошёл, кабинет компании доступен.");
} finally {
  await request("account", { method: "POST", cookie: owner, body: { action: "logout" } });
}

const developer = await login("auth/developer", demoDeveloper);
try {
  const path = "marketplace/profile";
  const profile = await request(path, { cookie: developer });
  if (!profile.data.profile) {
    const details = {
      name: "Демо · Артём Серов",
      summary: "Автоматизирую распределение заявок на просмотр квартир между агентами и запись в CRM.",
      format: "individual", strategies: ["automation"], tasks: ["requests"],
      skills: ["TypeScript", "SQL"], integrations: ["Битрикс24"],
      availablePeople: 1, setupPrice: 85000, deliveryDays: 18, support: true,
    };
    await request(path, { method: "PUT", cookie: developer, body: { revision: null, details } });
  }
  const saved = await request(path, { cookie: developer });
  console.log("Исполнитель вошёл, статус профиля:", saved.data.profile.status);
} finally {
  await request("auth/session", { method: "DELETE", cookie: developer });
}
