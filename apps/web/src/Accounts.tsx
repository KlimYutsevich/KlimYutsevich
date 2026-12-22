import { AppearancePicker, Tile } from "./Appearance";
import { useWriter } from "./writer";
import { money } from "./money";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Banknote,
  ChevronRight,
  CreditCard,
  PiggyBank,
  Plus,
  Wallet,
} from "lucide-react";
import {
  parseAmount,
  currencyEdit,
  currencySchema,
  type Currency,
  decimal,
  StaleEntry,
  type Account,
  type Group,
} from "@finlad/finance";
import { groups, type Book } from "./demo";

const icons = {
  Карта: CreditCard,
  Наличные: Banknote,
  Накопления: PiggyBank,
  Кошелёк: Wallet,
};

interface Props {
  group: Group;
  book: Book;
  wallets: (Account & { balance: number })[];
  masked: boolean;
  blocked: boolean;
  onSaved: (book: Book, changed?: Currency) => void;
}

export function Accounts(props: Props) {
  const [selected, setSelected] = useState<Account | null>();
  return (
    <section aria-label="Счета">
      <div className="heading">
        <h2>Счета</h2>
        <button
          className="text-button"
          id="new-account"
          disabled={props.blocked}
          onClick={() => setSelected(null)}
        >
          <Plus size={16} />
          Добавить
        </button>
      </div>
      <div className="wallets">
        {props.wallets.map((a) => {
          const Icon = icons[a.kind];
          return (
            <button
              className="wallet"
              key={a.id}
              onClick={() => setSelected(a)}
              disabled={props.blocked || props.masked}
            >
              <Tile fallback={Icon} value={a.appearance} />
              <span>{a.name}</span>
              <b>{money(a.balance, props.masked, a.currency)}</b>
              <ChevronRight size={16} />
            </button>
          );
        })}
      </div>
      {selected !== undefined && (
        <AccountDialog
          {...props}
          account={selected}
          close={() => setSelected(undefined)}
        />
      )}
    </section>
  );
}

function AccountDialog({
  account: initial,
  book,
  group,
  wallets,
  onSaved,
  close,
}: Props & { account: Account | null; close: () => void }) {
  const saveChange = useWriter();
  const [account, setAccount] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  const edit = account && currencyEdit(book, account);
  const reasons = {
    transfer:
      "Через этот счёт проходили переводы. Сохраняем валюту и историю курсов.",
    plan: "С этим счётом связан финансовый план. Для него важна исходная валюта.",
    budget:
      "Это последний счёт в валюте с лимитами. Удали лимиты или добавь второй счёт в этой валюте.",
  };
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [appearance, setAppearance] = useState(account?.appearance);
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<Account["kind"]>(account?.kind ?? "Карта");
  const [currency, setCurrency] = useState<Currency>(
    account?.currency ?? "RUB",
  );
  const [opening, setOpening] = useState(
    account ? decimal(account.opening, account.currency) : "0",
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const changed = account && account.currency !== currency;
  const needsConfirmation = changed && edit?.confirm;
  async function save() {
    if (pending || (needsConfirmation && !confirmed)) return;
    const clean = name.trim();
    if (!clean) return setError("Введи название счёта.");
    if (
      wallets.some(
        (a) =>
          a.id !== account?.id && a.name.toLowerCase() === clean.toLowerCase(),
      )
    )
      return setError("Счёт с таким названием уже есть.");
    const value = opening.trim();
    const absolute = /^0+([.,]0{1,2})?$/.test(value)
      ? 0
      : parseAmount(value.replace(/^-/, ""), currency);
    if (absolute === null)
      return setError(
        "Укажи остаток с точностью до двух знаков после запятой.",
      );
    setPending(true);
    try {
      const book = await saveChange({
        type: "account",
        original: account,
        correction:
          account && needsConfirmation && edit
            ? { from: account.currency, count: edit.count }
            : undefined,
        account: {
          id: account?.id ?? crypto.randomUUID(),
          group,
          kind,
          appearance,
          name: clean,
          opening: value.startsWith("-") ? -absolute : absolute,
          currency,
        },
      });
      dialog.current?.close();
      onSaved(book, changed ? currency : undefined);
    } catch (e) {
      setError(
        e instanceof StaleEntry
          ? "Счёт изменился в другой вкладке. Открой его заново."
          : "Не удалось сохранить счёт.",
      );
      setPending(false);
    }
  }
  return (
    <dialog
      id="account-editor"
      ref={dialog}
      onClose={close}
      aria-labelledby="account-title"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="heading">
          <h2 id="account-title">
            {groups[group].name} · {account ? "Счёт" : "Новый счёт"}
          </h2>
          <button
            type="button"
            className="close"
            aria-label="Закрыть"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <label>
          Название
          <input
            id="account-name"
            maxLength={32}
            placeholder="Например, На отпуск"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Тип счёта
          <select
            id="account-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Account["kind"])}
          >
            {Object.keys(icons).map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Валюта счёта
          <select
            id="currency"
            value={currency}
            disabled={!!edit?.reason || pending}
            onChange={(e) => {
              setCurrency(currencySchema.parse(e.target.value));
              setConfirmed(false);
            }}
          >
            {currencySchema.options.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        {edit?.reason && (
          <>
            <p className="helper">{reasons[edit.reason]}</p>
            <button
              type="button"
              className="text-button"
              disabled={pending}
              onClick={() => {
                setAccount(null);
                setOpening("0");
                setName("");
                setError("");
                requestAnimationFrame(() =>
                  dialog.current
                    ?.querySelector<HTMLInputElement>("#account-name")
                    ?.focus(),
                );
              }}
            >
              Создать счёт в другой валюте
            </button>
          </>
        )}
        {needsConfirmation && account && edit && (
          <label className="currency-confirm">
            <input
              id="confirm-currency"
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>
              Заменить {account.currency} на {currency} без пересчёта сумм.
              {edit.count > 0 &&
                " Валюта изменится и в истории. Операций — " + edit.count + "."}
            </span>
          </label>
        )}
        <label>
          Начальный остаток, {currency}
          <input
            id="opening"
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
        </label>
        <p className="helper">
          Остаток до первой операции. Не считается доходом или расходом.
        </p>
        <AppearancePicker
          value={appearance}
          onChange={setAppearance}
          fallback={icons[kind]}
        />
        <p role="alert">{error}</p>
        <button
          className="primary"
          disabled={pending || !!(needsConfirmation && !confirmed)}
        >
          Сохранить счёт
        </button>
      </form>
    </dialog>
  );
}
