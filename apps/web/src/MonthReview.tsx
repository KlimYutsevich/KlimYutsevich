import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  monthProfile,
  type ReviewMonth,
  type ReviewFocus,
} from "@finlad/finance";

interface Props {
  review?: ReviewMonth;
  income: number;
  expense: number;
  largest?: { name: string; value: number };
  limit?: number;
}
export function MonthReview({
  review,
  income,
  expense,
  largest,
  limit,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<ReviewFocus>();
  const [failed, setFailed] = useState(false);
  if (!review)
    return (
      <div className="review-teaser" aria-disabled="true">
        <Sparkles size={17} />
        Разбор месяца с ИИ <small>Скоро</small>
      </div>
    );
  if (!largest) return null;
  const profile = monthProfile(income, expense, largest.value, limit);
  const tips = {
    income:
      profile.income === "missing"
        ? "Доходов за месяц нет в истории. Проверь, все ли поступления записаны."
        : profile.income === "deficit"
          ? "Записанные расходы выше доходов. Проверь крупные разовые покупки в истории."
          : "Доходы покрывают расходы. Сверь остаток с ближайшими платежами в плане.",
    category:
      "Больше всего расходов в категории «" +
      largest.name +
      "». " +
      (profile.concentration === "half"
        ? "На неё приходится не меньше половины трат. "
        : "") +
      "Нажми на категорию, чтобы проверить покупки.",
    limit:
      profile.limit === "none"
        ? "Общего лимита на этот месяц пока нет. Можно установить его в разделе лимитов."
        : profile.limit === "exceeded"
          ? "Общий лимит превышен. Проверь расходы в самых крупных категориях."
          : "Проверь, хватит ли остатка лимита на предстоящие подписки.",
  };
  async function ask() {
    if (!review || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      setFocus(await review(profile));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="plus-panel" id="month-review">
      <summary>Разбор месяца с ИИ</summary>
      {focus ? (
        <p role="status">{tips[focus]}</p>
      ) : (
        <>
          <p>
            Передадим OpenAI три признака за выбранный месяц. Точные суммы,
            названия и заметки останутся в приложении.
          </p>
          <p>
            {
              {
                missing: "Доходы не записаны",
                deficit: "Расходы выше доходов",
                covered: "Доходы покрывают расходы",
              }[profile.income]
            }{" "}
            ·{" "}
            {profile.concentration === "half"
              ? "На одну категорию уходит от половины трат"
              : "На каждую категорию уходит меньше половины трат"}{" "}
            ·{" "}
            {
              {
                none: "Лимита нет",
                within: "Лимит соблюдён",
                exceeded: "Лимит превышен",
              }[profile.limit]
            }
          </p>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => void ask()}
          >
            {busy ? "Запрашиваем…" : "Передать признаки и получить подсказку"}
          </button>
          {failed && <p role="alert">Подсказка пока недоступна.</p>}
        </>
      )}
    </details>
  );
}
