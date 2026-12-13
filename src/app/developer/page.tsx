import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowLeft, CodeXml, Github, Play } from "lucide-react";
import { Brand } from "@/components/brand";
import { currentActor, developerLoginAvailable, githubLoginAvailable } from "@/server/marketplace/auth";
import { demoModerationEnabled, getProfile, listCases } from "@/server/marketplace/profiles";
import { Workspace } from "./workspace";
import { Credentials } from "./credentials";
import "./developer.css";

export const metadata = { title: "Кабинет разработчика", robots: { index: false } };

async function loadAccount() {
  const store = await cookies();
  try {
    const actor = await currentActor({ cookies: store });
    if (!actor) return null;
    const [profile, cases] = await Promise.all([getProfile(actor.id), listCases(actor.id)]);
    return { id: actor.id, moderator:actor.moderator, hasPassword:actor.hasPassword, github:githubLoginAvailable(), login: actor.githubLogin, profile, cases };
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
  if (account && account !== "unavailable") return <Workspace key={account.id} localPreview={demoModerationEnabled()} account={account} loginStatus={query.login} />;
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
          <h1>Кабинет<br />исполнителя</h1>
          <p>После модерации профиль участвует в подборе бесплатно. Проверка опыта по отдельным кейсам — по желанию.</p>
          {account === "unavailable" ?
            <><p role="alert">Не удалось загрузить кабинет.</p><a className="dev-btn" href="/developer">Повторить попытку</a></> :
            <>
              {notice && <p role="alert">{notice}</p>}
              {available ? <Credentials/> : <p role="alert">Вход временно недоступен. Попробуйте демо.</p>}
              <div className="dev-entry-actions">
                <Link className="dev-link" href="/developer?demo=1"><Play size={16}/> Открыть демо</Link>
                {githubLoginAvailable() && <a className="dev-link" href="/api/auth/github?returnTo=/developer"><Github/> Войти в прежний аккаунт</a>}
              </div>
            </>}
        </div>
        <div className="dev-sculpture" aria-hidden="true" />
      </main>
      <footer className="dev-steps">
        <div><span>01</span> Заполните профиль</div>
        <div><span>02</span> Пройдите модерацию</div>
        <div><span>03</span> Участвуйте в подборе</div>
      </footer>
    </div>
  );
}
