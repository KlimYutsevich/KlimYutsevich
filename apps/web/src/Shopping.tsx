import { useContext, useRef, useState } from "react";
import { Check, Plus, ShoppingBasket, Trash2 } from "lucide-react";
import {
  shoppingKey,
  shoppingLimit,
  StaleEntry,
  type Group,
  type ShoppingCommand,
  type ShoppingItem,
} from "@finlad/finance";
import { SaveContext } from "./writer";
import { haptic } from "./telegram";
import type { Book } from "./demo";
import "./shopping.css";

export function Shopping({
  items,
  group,
  onSaved,
  blocked,
}: {
  items: ShoppingItem[];
  group: Group;
  onSaved: (book: Book) => void;
  blocked: boolean;
}) {
  const write = useContext(SaveContext);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] =
    useState<Extract<ShoppingCommand, { op: "remove" | "clear" }>>();
  const checked = items.filter((item) => item.done);
  const disabled = pending || blocked;

  async function send(command: ShoppingCommand) {
    if (busy.current || blocked) return;
    busy.current = true;
    setError("");
    setPending(true);
    try {
      const book = await write({ type: "shopping", group, command });
      onSaved(book);
      if (command.op === "add") {
        setName("");
        input.current?.focus();
      }
      haptic(command.op === "set" ? "select" : "success");
    } catch (e) {
      setError(
        e instanceof StaleEntry
          ? "Список изменился. Проверь товары и попробуй снова."
          : "Не удалось подтвердить изменение. Проверь связь и список.",
      );
    } finally {
      busy.current = false;
      setConfirm(undefined);
      setPending(false);
    }
  }

  function add() {
    const clean = name.trim().replace(/\s+/gu, " ");
    if (!clean) return setError("Введи название товара.");
    const match = items.find((i) => shoppingKey(i.name) === shoppingKey(clean));
    if (match)
      return setError(
        match.done
          ? "Товар уже взят. Сними отметку, чтобы вернуть его в список."
          : "Такой товар уже есть в списке.",
      );
    if (items.length >= shoppingLimit)
      return setError(
        "В списке уже " + shoppingLimit + " товаров. Удали ненужные строки.",
      );
    void send({ op: "add", id: crypto.randomUUID(), name: clean });
  }

  const toRemove =
    confirm?.op === "remove"
      ? items.find((item) => item.id === confirm.id)
      : undefined;

  return (
    <section className="shopping" aria-busy={pending}>
      <h2>Список покупок</h2>
      <div className="shop-progress">
        <span className="shop-symbol">
          <ShoppingBasket size={25} />
        </span>
        <div>
          <b role="status">
            {items.length === 0
              ? "Что купить?"
              : checked.length === items.length
                ? "Всё в корзине"
                : "Осталось взять " + (items.length - checked.length)}
          </b>
          <small>
            {group === "family" ? "Видно всей семье" : "Личный список"}
          </small>
        </div>
        {items.length > 0 && (
          <span>
            {checked.length} из {items.length}
          </span>
        )}
        {items.length > 0 && (
          <progress
            aria-label="Взято"
            max={items.length}
            value={checked.length}
          />
        )}
      </div>
      <form
        className="shop-form"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          id="shop-name"
          placeholder="Например, молоко 1 л"
          aria-label="Товар и количество"
          maxLength={80}
          autoComplete="off"
          disabled={blocked}
          readOnly={pending}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
            setConfirm(undefined);
          }}
        />
        <button
          className="primary"
          type="submit"
          disabled={disabled}
          aria-label="Добавить товар"
        >
          <Plus size={23} />
        </button>
      </form>
      <p role="alert">{error}</p>
      {!items.length && (
        <p className="helper">
          Добавляй товары по одному. В магазине нажимай на строки, чтобы
          отмечать покупки. Расход можно записать отдельно после оплаты.
        </p>
      )}
      {items.length > 0 && (
        <div className="shop-items">
          {items.map((item) => (
            <div key={item.id} className="shop-line">
              <button
                role="checkbox"
                aria-checked={item.done}
                disabled={disabled}
                onClick={() =>
                  void send({ op: "set", id: item.id, done: !item.done })
                }
              >
                <span>{item.done && <Check size={17} strokeWidth={3} />}</span>
                <span>{item.name}</span>
              </button>
              <button
                type="button"
                className="shop-delete"
                disabled={disabled}
                aria-label={"Удалить " + item.name}
                onClick={() =>
                  setConfirm({ op: "remove", id: item.id, done: item.done })
                }
              >
                <Trash2 size={17} />
              </button>
              {item === toRemove && confirm && choices(confirm)}
            </div>
          ))}
        </div>
      )}
      {confirm?.op === "clear"
        ? choices(confirm)
        : checked.length > 0 && (
            <button
              id="shop-clear"
              className="text-button"
              disabled={disabled}
              onClick={() =>
                setConfirm({ op: "clear", ids: checked.map((i) => i.id) })
              }
            >
              Убрать купленное ({checked.length})
            </button>
          )}
    </section>
  );

  function choices(command: NonNullable<typeof confirm>) {
    return (
      <div className="shop-confirm">
        <span>
          {command.op === "clear"
            ? "Убрать отмеченные товары (" + command.ids.length + ")?"
            : "Удалить товар?"}
        </span>
        <button disabled={disabled} onClick={() => setConfirm(undefined)}>
          Отмена
        </button>
        <button
          disabled={disabled}
          className="shop-yes"
          onClick={() => void send(command)}
        >
          Удалить
        </button>
      </div>
    );
  }
}
