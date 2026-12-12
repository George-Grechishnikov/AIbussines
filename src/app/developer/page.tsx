import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CodeXml, Github, Play } from "lucide-react";
import { Brand } from "@/components/brand";
import { currentActor, developerLoginAvailable } from "@/server/marketplace/auth";
import { getProfile, listCases } from "@/server/marketplace/profiles";
import { Workspace } from "./workspace";
import "./developer.css";

export const metadata = { title: "Кабинет разработчика", robots: { index: false } };

async function loadAccount() {
  const store = await cookies();
  try {
    const actor = await currentActor({ cookies: store });
    if (!actor) return null;
    const [profile, cases] = await Promise.all([getProfile(actor.id), listCases(actor.id)]);
    return { login: actor.githubLogin, profile, cases };
  } catch {
    return "unavailable";
  }
}

export default async function DeveloperPage({ searchParams }: {
  searchParams: Promise<{ demo?: string; login?: string }>;
}) {
  const query = await searchParams;
  if (query.demo === "1") {
    return <Workspace key="preview" account={null} />;
  }
  const account = await loadAccount();
  if (account && account !== "unavailable") return <Workspace key={account.login} account={account} />;
  const available = developerLoginAvailable();
  const notice = query.login === "cancelled" ? "Вход отменён. Можно попробовать снова."
    : query.login === "failed" ? "Не удалось войти через GitHub. Повторите попытку." : null;
  return (
    <div className="dev-shell">
      <header className="dev-header">
        <Brand />
        <Link className="dev-link" href="/"><ArrowLeft size={17} /> На главную</Link>
      </header>
      <main id="main" className="dev-entry">
        <div className="dev-intro">
          <div className="dev-eyebrow"><CodeXml size={22} /> Маркетплейс Росы</div>
          <h1>Кабинет<br />разработчика</h1>
          <p>Покажите, какие задачи вы решаете. Роса подберёт ваш профиль для проектов, где нужен такой опыт.</p>
          {account === "unavailable" ?
            <><p role="alert">Не удалось загрузить кабинет.</p><a className="dev-btn" href="/developer">Повторить попытку</a></> :
            <>
              {notice && <p role="alert">{notice}</p>}
              <div className="dev-entry-actions">
                {available ? <a className="dev-btn" href="/api/auth/github?returnTo=/developer"><Github /> Войти через GitHub <ArrowUpRight /></a>
                  : <button className="dev-btn" disabled><Github /> Войти через GitHub</button>}
                <Link className={available ? "dev-link" : "dev-btn dev-try"} href="/developer?demo=1"><Play size={16} /> Открыть демо</Link>
              </div>
              <small>{available ? "При первом входе создадим аккаунт. Доступ к закрытым репозиториям не нужен."
                : "Вход через GitHub пока не настроен. В демо можно попробовать кабинет без регистрации."}</small>
            </>}
        </div>
        <div className="dev-sculpture" aria-hidden="true" />
      </main>
      <footer className="dev-steps">
        <div><span>01</span> Заполните профиль</div>
        <div><span>02</span> Подтвердите опыт</div>
        <div><span>03</span> Участвуйте в подборе</div>
      </footer>
    </div>
  );
}
