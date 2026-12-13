import { useRef, type KeyboardEvent } from "react";

const examples: Record<string, string> = {
  name: "Демо · Анна Соколова",
  summary: "Настраиваю приём заявок в CRM и распределение обращений между менеджерами интернет-магазинов.",
  skills: "Python, SQL, NLP",
  integrations: "1С, Битрикс24",
  price: "75000",
  days: "21",
  people: "1",
  title: "Демо · Обработка заявок интернет-магазина",
  industry: "ecommerce",
  task: "requests",
  contribution: "Настроила классификацию обращений и передачу заказов в CRM. В тестовом примере время обработки сократилось с 10 до 6 минут.",
  metric: "timeReduction",
  percent: "40",
  evidence: "https://example.org/demo-case",
};

export function useDemoFields(enabled: boolean, onDirty?: () => void) {
  const local = enabled;
  const generatedEmail = useRef("");
  const changed = useRef(new Set<string>());
  function fill(event: KeyboardEvent<HTMLFormElement>) {
    if (!local || event.key !== "Tab" || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
    if (!field.name || field.disabled || changed.current.has(field.name)) return;
    if (field instanceof HTMLInputElement && field.type === "checkbox") {
      const firstChoice = { strategies: "automation", tasks: "requests" }[field.name];
      if (firstChoice === field.value && !new FormData(event.currentTarget).has(field.name)) field.click();
      return;
    }
    if (field.value.trim()) return;
    let value = examples[field.name];
    if (field.name === "email") {
      value = "demo-" + crypto.randomUUID().slice(0, 12) + "@example.invalid";
      generatedEmail.current = value;
    }
    if (field.name === "password") {
      if (!generatedEmail.current || new FormData(event.currentTarget).get("email") !== generatedEmail.current) return;
      value = crypto.randomUUID();
    }
    if (!value) return;
    if (field instanceof HTMLSelectElement) {
      if (![...field.options].some(option => option.value === value)) return;
      field.value = value;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      // Для управляемых полей React должен получить такое же событие, как при вводе.
      const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    onDirty?.();
  }
  return {
    handlers: local ? {
      onKeyDown: fill,
      onChangeCapture: (event: React.FormEvent<HTMLFormElement>) => {
        const field = event.target;
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
          changed.current.add(field.name);
        }
      },
    } : {},
    hint: local && <p className="dev-hint">Тестовый режим · Tab заполняет пустое поле примером и переходит дальше. Shift + Tab возвращает назад.</p>,
  };
}
