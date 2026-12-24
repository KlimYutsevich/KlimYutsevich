import { AppearancePicker, Tile } from "./Appearance";
import { PlusPanel, type Offer } from "./Plus";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Landmark,
  PiggyBank,
  Plus,
} from "lucide-react";
import {
  unreserved,
  dayKey,
  decimal,
  finished,
  forecast,
  nextDue,
  creditDue,
  parseAmount,
  remaining,
  StaleEntry,
  type Account,
  type Currency,
  type Group,
  type PlanChange,
  type PlanItem,
} from "@finlad/finance";
import { groups, type Book } from "./demo";
import { money } from "./money";
import { useWriter } from "./writer";

const kinds = {
  borrow: ["Я должен", ArrowDownLeft],
  lend: ["Мне должны", ArrowUpRight],
  credit: ["Кредит", Landmark],
  goal: ["Накопления", PiggyBank],
  bill: ["Подписка", CalendarClock],
} as const;
type Kind = keyof typeof kinds;
type Wallet = Account & { balance: number };
type Props = {
  plans: PlanItem[];
  offer?: Offer;
  group: Group;
  currency: Currency;
  wallets: Wallet[];
  balance: number;
  limitLeft: number | null;
  masked: boolean;
  blocked: boolean;
  today: Date;
  onSaved: (book: Book) => void;
};

function readable(date: string) {
  return new Date(date + "T12:00:00").toLocaleDateString("ru", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function Planner(props: Props) {
  const {
    plans,
    group,
    currency,
    masked,
    blocked,
    wallets,
    balance,
    limitLeft,
    today,
  } = props;
  const [dialog, setDialog] = useState<PlanItem | null>();
  const accounts = wallets.filter((w) => w.currency === currency);
  const items = plans.filter(
    (p) => p.group === group && accounts.some((a) => a.id === p.accountId),
  );
  const used = plans.filter((p) => p.group === group && !finished(p)).length;
  function addPlan() {
    if (props.offer && !props.offer.plus && used >= props.offer.free) {
      const panel = document.querySelector<HTMLDetailsElement>("#plus-panel");
      if (panel) {
        panel.open = true;
        panel.scrollIntoView({ block: "center" });
      }
      return;
    }
    setDialog(null);
  }
  const live = items
    .filter((p) => !finished(p))
    .sort((a, b) => (nextDue(a) || "z").localeCompare(nextDue(b) || "z"));
  const archived = items.filter(finished);
  const totals = forecast(live, balance, limitLeft, today);
  const show = (v: number) => money(v, masked, currency);

  function card(p: PlanItem) {
    const [label, Icon] = kinds[p.kind];
    const due = nextDue(p);
    const late =
      !finished(p) && p.kind !== "goal" && due && due < dayKey(today);
    const left = remaining(p);
    const goal = p.kind === "goal";
    return (
      <button
        className="wallet plan-row"
        key={p.id}
        disabled={blocked || masked}
        onClick={() => setDialog(p)}
        data-kind={p.kind}
      >
        <Tile fallback={Icon} value={p.appearance} />
        <span>
          {masked ? label : p.name}
          <small>
            {!masked && label}
            {!finished(p) && due && (
              <span className={late ? "overdue" : ""}>
                {" "}
                · {late ? "Просрочено · " : ""}
                {readable(due)}
              </span>
            )}
          </small>
          {goal && !masked && !finished(p) && (
            <progress
              max={p.amount}
              value={p.amount - left}
              aria-label="Накоплено"
            />
          )}
        </span>
        <b>
          {show(goal ? p.amount - left : left)}
          {!masked && goal && <small>из {show(p.amount)}</small>}
          {!masked && p.kind === "credit" && !finished(p) && (
            <small>платёж {show(creditDue(p))}</small>
          )}
        </b>
        <ChevronRight size={16} />
      </button>
    );
  }

  return (
    <section className="planner">
      <h2>План на месяц</h2>
      <div className="forecast">
        <span>Можно тратить в день</span>
        <strong id="daily">{show(totals.daily)}</strong>
        {!masked && (
          <details>
            <summary>
              {totals.free < 0
                ? totals.free < totals.cash
                  ? "Сверх лимита "
                  : "Не хватает "
                : "Доступно "}
              {show(Math.abs(totals.free))} <ChevronRight size={16} />
            </summary>
            <dl>
              <dt>Баланс</dt>
              <dd>{show(balance)}</dd>
              <dt>Отложено на цели</dt>
              <dd>{show(totals.reserved)}</dd>
              <dt>Долги и кредиты</dt>
              <dd>{show(totals.principal)}</dd>
              <dt>Подписки</dt>
              <dd>{show(totals.bills)}</dd>
              {limitLeft !== null && (
                <>
                  <dt>Остаток лимита</dt>
                  <dd>{show(limitLeft)}</dd>
                </>
              )}
              <dt>Дней с учётом сегодня</dt>
              <dd>{totals.days}</dd>
            </dl>
            <p>
              Учитываем платежи со сроком до конца месяца, включая просроченные.
              Ожидаемые поступления и долги без даты в расчёт не входят.
            </p>
            {limitLeft !== null && (
              <p>
                Доступная сумма ограничена остатком общего лимита за вычетом
                будущих подписок.
              </p>
            )}
          </details>
        )}
      </div>
      <div className="heading">
        <h2>{group === "family" ? "Планы семьи" : "Мои планы"}</h2>
        <button
          className="text-button"
          id="new-plan"
          disabled={masked || blocked}
          onClick={addPlan}
        >
          <Plus size={16} />
          Добавить
        </button>
      </div>
      {live.length ? (
        <div className="wallets">{live.map(card)}</div>
      ) : (
        <p className="helper">
          Добавь долг, кредит, цель или подписку. Укажи дату, чтобы учесть
          ближайший платёж.
        </p>
      )}
      {!!archived.length && (
        <details className="plan-archive">
          <summary>Завершённые ({archived.length})</summary>
          <div className="wallets">{archived.map(card)}</div>
        </details>
      )}
      {props.offer && !masked && <PlusPanel offer={props.offer} used={used} />}
      {dialog !== undefined && (
        <PlanDialog
          {...props}
          wallets={accounts}
          original={dialog}
          close={() => setDialog(undefined)}
        />
      )}
    </section>
  );
}

function PlanDialog({
  group,
  currency,
  wallets,
  original,
  plans,
  close,
  onSaved,
}: Props & { original: PlanItem | null; close: () => void }) {
  const save = useWriter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<Kind>(original?.kind ?? "borrow");
  const [name, setName] = useState("");
  const [due, setDue] = useState("");
  const [account, setAccount] = useState(original?.accountId ?? wallets[0].id);
  const [appearance, setAppearance] = useState(original?.appearance);
  const [funded, setFunded] = useState(true);
  const [amount, setAmount] = useState(
    original && kind === "bill" ? decimal(original.amount, currency) : "",
  );
  const [extra, setExtra] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<"delete" | "archive" | "undo">();
  const [error, setError] = useState("");
  const goal = kind === "goal",
    credit = kind === "credit",
    bill = kind === "bill";
  const debt = kind === "borrow" || kind === "lend";
  const left = original ? remaining(original) : 0;
  const wallet = wallets.find((w) => w.id === account)!;
  const show = (n: number) => money(n, false, currency);
  const pay = goal
    ? "Отложить"
    : bill
      ? "Отметить оплату"
      : credit
        ? "Записать платёж"
        : "Записать возврат";
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function commit(command: PlanChange["command"]) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const book = await save({
        type: "plan",
        group,
        id: original?.id ?? crypto.randomUUID(),
        revision: original?.revision ?? 0,
        command,
      });
      dialog.current?.close();
      onSaved(book);
    } catch (error) {
      setError(
        error instanceof StaleEntry
          ? "Данные изменились. Открой план заново."
          : "Не удалось сохранить. Проверь данные и подключение.",
      );
      setPending(false);
    }
  }

  function submit() {
    const value = parseAmount(amount, currency);
    if (!value) return setError("Введи сумму от 0,01 до 999 999 999,99.");
    if (!original) {
      if (!name.trim()) return setError("Укажи название или имя.");
      if ((bill || credit) && !due)
        return setError("Выбери дату ближайшего платежа.");
      const installment = credit ? parseAmount(extra, currency) : 0;
      if (installment === null) return setError("Укажи ежемесячный платёж.");
      void commit({
        op: "create",
        appearance,
        accountId: account,
        name: name.trim(),
        amount: value,
        kind,
        due,
        installment,
        funded: debt && funded,
      });
    } else {
      const interest =
        credit && extra.trim() && !/^0+([.,]0{1,2})?$/.test(extra.trim())
          ? parseAmount(extra, currency)
          : 0;
      if (interest === null || interest >= value)
        return setError("Проценты должны быть меньше платежа.");
      if (value - interest > left)
        return setError(
          "Максимум " + show(left) + (credit ? " без процентов." : "."),
        );
      if (goal && value > unreserved(plans, wallet))
        return setError("На счёте недостаточно свободных средств.");
      void commit({ op: "pay", amount: value, interest });
    }
  }

  const editable = !original || (!finished(original) && left > 0);
  const dueLabel = goal
    ? "Желаемая дата"
    : debt
      ? "Вернуть до"
      : "Ближайший платёж";
  const confirmation = {
    delete: original?.funded
      ? "Удалить запись и отменить движение по счёту?"
      : "Удалить запись из плана?",
    undo: "Отменить последнее действие и пересчитать остатки?",
    archive: goal
      ? "Завершить цель и освободить резерв?"
      : "Перестать учитывать подписку? Прошлые расходы сохранятся.",
  };
  return (
    <dialog
      id="plan-editor"
      ref={dialog}
      aria-labelledby="plan-title"
      onClose={close}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
    >
      <div className="heading">
        <h2 id="plan-title">{original?.name ?? "Добавить в план"}</h2>
        <button
          className="close"
          disabled={pending}
          onClick={() => dialog.current?.close()}
          aria-label="Закрыть"
        >
          ×
        </button>
      </div>
      <p className="helper">
        {groups[group].name} · {currency}
        {original && " · " + wallet.name}
      </p>
      {confirm ? (
        <>
          <p>{confirmation[confirm]}</p>
          <div className="actions">
            <button disabled={pending} onClick={() => setConfirm(undefined)}>
              Назад
            </button>
            <button
              className="danger"
              disabled={pending}
              onClick={() => void commit({ op: confirm })}
            >
              Подтвердить
            </button>
          </div>
        </>
      ) : (
        <>
          {original && (
            <>
              <p>
                {kinds[kind][0]} ·{" "}
                {goal
                  ? "Накоплено " + show(original.amount - left)
                  : bill
                    ? show(left) + " в месяц"
                    : "Остаток " + show(left)}
              </p>
              <p className="helper">
                {!finished(original) && nextDue(original)
                  ? dueLabel + " · " + readable(nextDue(original))
                  : ""}
                {debt && !original.funded && " · Начальная сумма уже учтена"}
              </p>
            </>
          )}
          {editable && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              onChange={() => setError("")}
            >
              {!original && (
                <>
                  <label>
                    Тип
                    <select
                      id="plan-kind"
                      value={kind}
                      onChange={(e) => {
                        setKind(e.target.value as Kind);
                        setExtra("");
                        setDue("");
                      }}
                    >
                      {Object.entries(kinds).map(([id, [label]]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {debt ? "Имя" : "Название"}
                    <input
                      id="plan-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={48}
                      placeholder={
                        goal
                          ? "Отпуск"
                          : bill
                            ? "Музыка"
                            : credit
                              ? "Банк"
                              : "Имя человека"
                      }
                    />
                  </label>
                </>
              )}
              {!(original && bill) && (
                <label>
                  {original
                    ? goal
                      ? "Отложить"
                      : debt
                        ? "Сумма возврата"
                        : "Сумма платежа"
                    : credit
                      ? "Остаток основного долга"
                      : goal
                        ? "Цель"
                        : bill
                          ? "В месяц"
                          : "Сумма"}
                  , {currency}
                  <input
                    id="plan-amount"
                    inputMode="decimal"
                    value={amount}
                    placeholder="0,00"
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
              )}
              {credit && (
                <label>
                  {original ? "Из них проценты" : "Ежемесячный платёж"},{" "}
                  {currency}
                  <input
                    id="plan-extra"
                    inputMode="decimal"
                    value={extra}
                    placeholder="0,00"
                    onChange={(e) => setExtra(e.target.value)}
                  />
                </label>
              )}
              {!original && (
                <>
                  <label>
                    Счёт
                    <select
                      id="plan-account"
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                    >
                      {wallets.map((w) => (
                        <option value={w.id} key={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {dueLabel}
                    {debt || goal ? " · необязательно" : ""}
                    <input
                      id="plan-due"
                      type="date"
                      min="1900-01-01"
                      max="9998-12-31"
                      value={due}
                      onChange={(e) => setDue(e.target.value)}
                    />
                  </label>
                  {debt && (
                    <label className="funded">
                      <input
                        id="plan-funded"
                        type="checkbox"
                        checked={funded}
                        onChange={(e) => setFunded(e.target.checked)}
                      />
                      {kind === "lend"
                        ? "Списать со счёта сейчас"
                        : "Зачислить на счёт сейчас"}
                    </label>
                  )}
                </>
              )}
              {!original && (
                <AppearancePicker
                  value={appearance}
                  onChange={setAppearance}
                  fallback={kinds[kind][1]}
                />
              )}
              {goal && (
                <p className="helper">
                  Резерв уменьшает доступную сумму. Баланс счёта не изменится.
                </p>
              )}
              {credit && (
                <p className="helper">
                  {original
                    ? "К оплате " +
                      show(creditDue(original)) +
                      ". Можно платить частями. Дата сдвинется после полного взноса. В расходы попадут только проценты."
                    : "Для действующего кредита. Остаток счёта при добавлении не изменится."}
                </p>
              )}
              {bill && (
                <p className="helper">
                  {original
                    ? "Будет записан расход со счёта. Следующая дата сдвинется на месяц."
                    : "Каждый месяц. Расход появится после подтверждения оплаты."}
                </p>
              )}
              <button className="primary" disabled={pending}>
                {original ? pay : "Сохранить"}
              </button>
            </form>
          )}
          {original && (
            <div className="plan-tools">
              {!!original.payments.length && (
                <details>
                  <summary>История ({original.payments.length})</summary>
                  {[...original.payments].reverse().map((p, i) => (
                    <p key={i}>
                      {new Date(p.time).toLocaleDateString("ru")} ·{" "}
                      {show(p.amount)}
                      {p.interest ? " · проценты " + show(p.interest) : ""}
                    </p>
                  ))}
                  {!original.archived && (
                    <button
                      className="text-button"
                      id="undo-plan"
                      disabled={pending}
                      onClick={() => setConfirm("undo")}
                    >
                      Отменить последнее действие
                    </button>
                  )}
                </details>
              )}
              {!original.archived && (goal || bill) && (
                <button
                  className="text-button"
                  id="archive-plan"
                  disabled={pending}
                  onClick={() => setConfirm("archive")}
                >
                  {goal ? "Завершить цель" : "Прекратить учёт подписки"}
                </button>
              )}
              {!original.payments.length && (
                <button
                  className="remove"
                  disabled={pending}
                  onClick={() => setConfirm("delete")}
                >
                  Удалить
                </button>
              )}
            </div>
          )}
        </>
      )}
      <p role="alert">{error}</p>
    </dialog>
  );
}
