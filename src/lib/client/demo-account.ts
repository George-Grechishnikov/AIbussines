import type { KeyboardEvent } from "react";
import { demoDeveloper, demoOwner } from "@/shared/demo-logins";

type DemoForm = "ownerLogin" | "ownerSignup" | "developerLogin" | "developerSignup" | "company";

function examplesFor(form: DemoForm): Record<string, string> {
  switch (form) {
    case "ownerLogin": return demoOwner;
    case "developerLogin": return demoDeveloper;
    case "company": return { name: "Демо · Ключи города", industry: "Недвижимость" };
    case "ownerSignup":
      return {
        name: "Илья Воронов",
        email: `ilya.owner.${crypto.randomUUID().slice(0, 12)}@example.invalid`,
        password: crypto.randomUUID(),
      };
    case "developerSignup":
      return {
        email: `anna.builder.${crypto.randomUUID().slice(0, 12)}@example.invalid`,
        password: crypto.randomUUID(),
      };
  }
}

// Один Tab заполняет форму целиком. Обычная навигация и ручной ввод сохраняются.
export function demoAccount(form: DemoForm) {
  if (process.env.NODE_ENV !== "development") return {};
  return {
    onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
      if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!(event.target instanceof HTMLInputElement)) return;
      if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
      const fields = Array.from(event.currentTarget.querySelectorAll("input"));
      // Никогда не подставляем демопароль к чужому адресу.
      if (fields.some(field => field.value.trim() && field.name !== "industry")) return;
      const values = examplesFor(form);
      for (const field of fields) {
        if (!field.value && !field.disabled && values[field.name]) field.value = values[field.name];
      }
    },
  };
}
