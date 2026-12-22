import { useState } from "react";
import {
  ChevronDown,
  Check,
  CreditCard,
  ShoppingBag,
  Coffee,
  House,
  Car,
  Plane,
  Gift,
  Heart,
  PiggyBank,
  Wallet,
  Gamepad2,
  BookOpen,
  Ellipsis,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";
import { appearanceSchema, type Appearance } from "@finlad/finance";

const symbols = {
  card: [CreditCard, "Карта"],
  bag: [ShoppingBag, "Покупки"],
  coffee: [Coffee, "Кофе"],
  home: [House, "Дом"],
  car: [Car, "Автомобиль"],
  plane: [Plane, "Самолёт"],
  gift: [Gift, "Подарок"],
  heart: [Heart, "Сердце"],
  pig: [PiggyBank, "Копилка"],
  wallet: [Wallet, "Кошелёк"],
  game: [Gamepad2, "Игры"],
  book: [BookOpen, "Книга"],
} as const;
const tints = {
  blue: ["#185bea", "#e5efff", "Синий"],
  mint: ["#07805b", "#d8f6ec", "Мятный"],
  violet: ["#7849c9", "#eee8ff", "Фиолетовый"],
  orange: ["#be5910", "#fff0db", "Оранжевый"],
  rose: ["#ca3765", "#ffe5ee", "Розовый"],
  slate: ["#53627d", "#e9edf5", "Серый"],
} as const;
const defaults = new Map<string, LucideIcon>([
  ["Кафе", Coffee],
  ["Продукты", ShoppingBag],
  ["Зарплата", Wallet],
  ["Дом", House],
  ["Транспорт", Car],
  ["Подарок", Gift],
  ["Перевод", ArrowLeftRight],
]);
export function categoryIcon(name: string) {
  return defaults.get(name) ?? Ellipsis;
}

export function Tile({
  value,
  fallback,
  category,
}: {
  value?: Appearance;
  fallback: LucideIcon;
  category?: string;
}) {
  const Icon =
    value && value.icon !== "auto" ? symbols[value.icon][0] : fallback;
  const tint = value && tints[value.color];
  return (
    <i
      aria-hidden="true"
      data-icon={value?.icon}
      data-color={value?.color}
      data-category={category}
      style={tint ? { color: tint[0], backgroundColor: tint[1] } : undefined}
    >
      <Icon size={21} />
    </i>
  );
}
export function AppearancePicker({
  value,
  onChange,
  fallback,
  category,
}: {
  value?: Appearance;
  onChange: (newValue?: Appearance) => void;
  fallback: LucideIcon;
  category?: string;
}) {
  const [open, setOpen] = useState(false);
  const color = value?.color ?? "blue";
  return (
    <div className="appearance">
      <button
        type="button"
        className="appearance-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Tile value={value} fallback={fallback} category={category} />
        Значок и цвет <ChevronDown size={18} />
      </button>
      {open && (
        <>
          <div role="group" aria-label="Значок" className="icon-grid">
            {appearanceSchema.shape.icon.options.map((icon) => {
              if (icon === "auto") return null;
              const [Icon, title] = symbols[icon];
              return (
                <button
                  key={icon}
                  type="button"
                  aria-label={title}
                  aria-pressed={value?.icon === icon}
                  onClick={() => onChange({ icon, color })}
                >
                  <Icon size={21} />
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="Цвет" className="icon-grid tints">
            {appearanceSchema.shape.color.options.map((key) => {
              const [fg, , title] = tints[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={title}
                  aria-pressed={value?.color === key}
                  onClick={() =>
                    onChange({ color: key, icon: value?.icon ?? "auto" })
                  }
                >
                  <span style={{ background: fg }}>
                    {value?.color === key && <Check size={17} />}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() => onChange()}
          >
            По умолчанию
          </button>
        </>
      )}
    </div>
  );
}
