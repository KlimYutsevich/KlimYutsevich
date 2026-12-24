import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Coffee,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  UsersRound,
} from "lucide-react";
import "./tour.css";

const steps = [
  [
    "Запиши расход",
    "Нажми «+» → «Ввести фразой». Напиши «кофе 250», проверь сумму и сохрани.",
  ],
  [
    "Сколько можно сегодня?",
    "Открой «План» на главной. FinLad учтёт платежи и разделит свободную сумму на оставшиеся дни месяца.",
  ],
  [
    "Веди бюджет вместе",
    "В «Семье» пригласи близких по коду. Выбирай бюджет перед записью. Личные расходы видишь только ты.",
  ],
];

function Example({ step }: { step: number }) {
  return (
    <div key={step} className="tour-scene" aria-hidden="true">
      {step === 0 ? (
        <>
          <div className="tour-slip">
            <div className="tour-line">
              <Coffee size={23} />
              Кафе<b>−250 ₽</b>
            </div>
            <div className="tour-field">
              <span>кофе 250</span>
            </div>
            <div className="tour-confirm">
              <Check size={18} />
              Сохранено
            </div>
          </div>
          <div className="tour-plus">
            <Plus size={32} />
          </div>
        </>
      ) : step === 1 ? (
        <div className="tour-slip tour-plan">
          <small>Можно тратить в день</small>
          <strong>1 250 ₽</strong>
          <div className="tour-bars">
            {[42, 66, 34, 92, 55, 72, 100].map((n, i) => (
              <div
                key={i}
                style={{ height: n + "%", animationDelay: i * 90 + "ms" }}
              />
            ))}
          </div>
          <small>12 500 ₽ свободно · 10 дней</small>
        </div>
      ) : (
        <>
          <div className="tour-slip tour-personal">
            <LockKeyhole size={21} />
            Личное
          </div>
          <div className="tour-slip tour-family">
            <UsersRound size={23} />
            Семья
            <div className="tour-avatars">
              <span>М</span>
              <span>А</span>
              <span>+</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
export function Tour({ finish }: { finish: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [hidden, setHidden] = useState(document.hidden);
  const stopped = paused || hidden;
  const last = step === steps.length - 1;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      dialog.close();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  const next = () => (last ? finish() : setStep(step + 1));
  return (
    <dialog
      id="tour"
      ref={ref}
      aria-labelledby="tour-title"
      data-paused={stopped}
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
    >
      <div className="tour-body">
        <div className="tour-progress" key={step} aria-hidden="true">
          {steps.map(([title], i) => (
            <div
              key={title}
              className={step > i ? "done" : step === i ? "current" : ""}
            >
              <span
                onAnimationEnd={(e) => {
                  if (
                    i === step &&
                    e.animationName === "tour-clock" &&
                    !stopped
                  )
                    next();
                }}
              />
            </div>
          ))}
        </div>
        <div className="tour-controls">
          <strong>FinLad</strong>
          <button
            aria-label={paused ? "Продолжить показ" : "Приостановить показ"}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play size={17} /> : <Pause size={17} />}
          </button>
          <button onClick={finish}>Пропустить</button>
        </div>
        <Example step={step} />
        <div className="tour-copy" aria-live="polite">
          <small>
            Пример · {step + 1} из {steps.length}
          </small>
          <h2 id="tour-title">{steps[step][0]}</h2>
          <p>{steps[step][1]}</p>
        </div>
        <div className="tour-actions">
          {step > 0 && (
            <button aria-label="Назад" onClick={() => setStep(step - 1)}>
              <ChevronLeft />
            </button>
          )}
          <button className="primary" onClick={next}>
            {last ? "Начать пользоваться" : "Далее"}
            <ArrowRight size={19} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
