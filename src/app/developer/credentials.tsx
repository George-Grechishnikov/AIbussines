"use client";
import { demoAccount } from "@/lib/client/demo-account";
import { useState, type FormEvent } from "react";

export function Credentials({ attach = false }: { attach?: boolean }) {
  const [signup, setSignup] = useState(false);
  const demo = attach ? {} : demoAccount(signup ? "developerSignup" : "developerLogin");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/developer", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({...fields, action:attach ? "attach" : signup ? "register" : "login"}),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok) return setError(result.error?.message ?? "Проверьте почту и пароль.");
      window.location.replace("/developer");
    } catch { setError("Сервер не ответил. Повторите попытку."); }
    finally { setBusy(false); }
  }
  return <form key={signup ? "signup" : "login"} {...demo} className="dev-access" onSubmit={submit}>
    {!attach && <div className="dev-actions">{["Войти","Создать аккаунт"].map((label,i) =>
      <button type="button" key={label} aria-pressed={signup === !!i} disabled={busy}
        onClick={() => {setSignup(!!i);setError("");}}>{label}</button>)}</div>}
    {demo.onKeyDown && <p className="dev-hint">Демо · Tab заполнит {signup ? "новый профиль" : "данные для входа"}.</p>}
    <label>Почта<input type="email" autoComplete="email" required name="email" maxLength={254}/></label>
    <label>Пароль<input type="password" autoComplete={signup || attach ? "new-password" : "current-password"}
      required name="password" minLength={8} maxLength={128} placeholder="От 8 символов"/></label>
    {error && <div role="alert" className="dev-alert">{error}</div>}
    <button className="dev-btn" disabled={busy}>{attach ? "Добавить вход по почте" : signup ? "Зарегистрироваться" : "Войти в кабинет"}</button>
  </form>;
}
