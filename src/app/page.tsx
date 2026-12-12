export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-20 text-zinc-900">
      <p className="text-sm font-semibold text-emerald-700">AI VECTOR · BACKEND MVP</p>
      <h1 className="mt-4 text-4xl font-semibold">Сервер диагностики запущен</h1>
      <p className="mt-6 leading-7">API готово к подключению интерфейса. Без ключа YandexGPT чат работает в режиме анкеты. Полный интерфейс разрабатывается отдельно.</p>
      <ul className="mt-8 space-y-3 font-mono text-sm">
        <li>POST /api/chat</li><li>POST /api/analyze</li><li>POST /api/passport</li>
      </ul>
      <p className="mt-8 leading-7 text-zinc-600">Расчёты и паспорт требуют AI Vector Core. Пока ядро не подключено, эти маршруты возвращают CORE_UNAVAILABLE (503). Инструкции запуска и примеры запросов — в README.md репозитория.</p>
    </main>
  );
}
