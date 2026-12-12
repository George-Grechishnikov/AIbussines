import { LandingHero } from '@/components/landing-hero';
import { LandingExample } from '@/components/landing-example';
import { LandingFooter } from '@/components/landing-footer';
import { HeroCore } from '@/components/hero-core';
import '../landing.css';

const questions = [
  ['Что подготовить для диагностики?', 'Выберите один повторяющийся процесс. Понадобятся объём операций в месяц, время на одну операцию, стоимость часа работы и доступный бюджет. Начать можно с описания задачи.'],
  ['Кто делает расчёт?', 'ИИ помогает собрать вводные. После вашего подтверждения расчётное ядро сравнивает текущий процесс с обычной автоматизацией и внедрением ИИ. Вы можете изменить допущения и пересчитать результат.'],
  ['Что будет, если ИИ не окупится?', 'Роса может предложить простую автоматизацию или посоветовать оставить всё как есть. Если для внедрения не хватает данных или доступа к ним, вы увидите список шагов для подготовки.'],
  ['Можно ли передать результат исполнителю?', 'Если расчёт поддерживает внедрение, откройте паспорт проекта и сохраните его в PDF через меню печати. В нём будут требования, ориентир по бюджету и критерии проверки пилота. Подбор исполнителей работает на демонстрационном каталоге.'],
  ['Нужна ли регистрация?', 'Нет. Диагностика хранится в текущей вкладке браузера. Сохраните нужные результаты до её закрытия.'],
];

export default function Home() {
  return (
    <main id="main" className="rosa-home">
      <LandingHero />
      <LandingExample />
      <HeroCore />
      <section id="questions" className="rosa-faq rosa-wrap" aria-labelledby="questions-title">
        <h2 id="questions-title">Вопросы</h2>
        <div>
          {questions.map(([question, answer]) => <details key={question}>
            <summary>{question}<span aria-hidden="true" /></summary>
            <p>{answer}</p>
          </details>)}
        </div>
      </section>
      <LandingFooter />
    </main>
  );
}
