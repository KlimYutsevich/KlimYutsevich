import { useState } from "react";
import { z } from "zod";
import { Check, Copy, MessageCircle, Mic, Smartphone } from "lucide-react";
import { haptic } from "./telegram";
import type { Request } from "./ShareLink";

function CopyField({
  title,
  value,
  secret = false,
}: {
  title: string;
  value: string;
  secret?: boolean;
}) {
  const [result, setResult] = useState<"ok" | "failed">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("ok");
      haptic("success");
    } catch {
      setResult("failed");
    }
  }
  return (
    <div className="share-link">
      <strong>{title}</strong>
      <div>
        <input
          aria-label={title}
          type={secret && result !== "failed" ? "password" : "text"}
          autoComplete="off"
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
        />
        <button onClick={copy} aria-label={"Скопировать " + title}>
          {result === "ok" ? <Check size={18} /> : <Copy size={18} />}
        </button>
      </div>
      {result === "failed" && (
        <p role="alert">Выдели и скопируй значение вручную.</p>
      )}
      {result === "ok" && <p role="status">Скопировано</p>}
    </div>
  );
}
const issued = z.object({
  key: z
    .string()
    .regex(/^fl_[a-zA-Z0-9_-]{43}$/)
    .nullable(),
  until: z.iso.datetime().nullable(),
});

export default function Shortcut({
  data,
  request,
  busy,
  setBusy,
  update,
  refresh,
  plus,
}: {
  data: {
    bot: string | null;
    started: boolean;
    shortcutUrl: string | null;
    shortcutUntil: string | null;
    voice: boolean;
    aiConsent: boolean;
    stars: boolean;
  };
  request: Request;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  update: (until: string | null) => void;
  refresh: () => void;
  plus: boolean;
}) {
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState<boolean>();
  async function issue(enable: boolean) {
    if (busy) return;
    setError(false);
    setBusy(true);
    setKey(null);
    try {
      const payload = issued.parse(await request("shortcut/key", { enable }));
      update(payload.until);
      setKey(payload.key);
      haptic("success");
    } catch {
      setError(true);
    } finally {
      setConfirm(undefined);
      setBusy(false);
    }
  }
  return (
    <div className="shortcuts">
      <div className="pref-box">
        <b>
          <Mic size={19} />
          Голосовое боту
        </b>
        {data.voice ? (
          <p>
            {data.stars && !plus ? "Для ИИ нужен Plus. " : ""}
            {data.aiConsent
              ? "Распознавание включено. Отправь голосовое до 30 секунд или «/ai такси 300». Выключить — /ai_off."
              : "Прочти /ai в чате. По команде /ai_on запись и описание для подбора категории передаются в OpenAI. Отозвать согласие — /ai_off."}
          </p>
        ) : (
          <p>
            Распознавание в чате пока отключено. Можешь надиктовать «кофе 250»
            через микрофон клавиатуры.
          </p>
        )}
        <p>
          Проверь сумму и нажми «Записать» в Telegram. Для отмены отправь
          /cancel.
        </p>
        {data.bot && (
          <a
            href={data.bot}
            target="_blank"
            rel="noreferrer"
            className="text-button"
          >
            <MessageCircle size={17} />
            Перейти в чат
          </a>
        )}
      </div>
      <div className="pref-box">
        <b>
          <Smartphone size={19} />С экрана «Домой»
        </b>
        <p>
          В «Командах» на iPhone создай кнопку для диктовки. Телефон отправит
          текст, а бот пришлёт личный черновик. Подходит и для бесплатного
          тарифа.
        </p>
        {data.shortcutUrl ? (
          <ol>
            <li>Добавь действие «Диктовать текст».</li>
            <li>Выбери «Получить содержимое URL» и метод POST.</li>
            <li>
              Вставь заголовок Authorization. Для тела выбери JSON, в поле text
              подставь результат диктовки.
            </li>
            <li>Добавь «Показать результат» и выбери «На экран Домой».</li>
          </ol>
        ) : (
          <p>Для команд нужно подключить бота.</p>
        )}
        {!!data.shortcutUrl && !data.started && (
          <>
            <p>Сначала отправь /start боту, затем проверь подключение.</p>
            <button className="text-button" disabled={busy} onClick={refresh}>
              Проверить подключение
            </button>
          </>
        )}
      </div>
      {data.started && data.shortcutUrl && (
        <CopyField title="URL" value={data.shortcutUrl} />
      )}
      {key && (
        <>
          <CopyField
            key={key}
            title="Authorization"
            secret
            value={"Bearer " + key}
          />
          <p>
            Заголовок показан один раз. Вставь его целиком. Не делись командой с
            ключом.
          </p>
        </>
      )}
      {data.shortcutUntil && (
        <p>
          Ключ действует до{" "}
          {new Date(data.shortcutUntil).toLocaleDateString("ru")}
        </p>
      )}
      {confirm !== undefined ? (
        <div className="pref-box">
          <p>
            {confirm
              ? "Старый ключ перестанет работать."
              : "Команда на телефоне перестанет работать."}{" "}
            Текущий черновик в чате удалится.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => issue(confirm)}
          >
            {confirm ? "Заменить" : "Отозвать"}
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => setConfirm(undefined)}
          >
            Отмена
          </button>
        </div>
      ) : (
        <>
          {data.shortcutUrl && data.started && (
            <>
              {!data.shortcutUntil && (
                <p>
                  Ключ на 90 дней позволяет только отправлять черновики. При
                  создании сбросится текущий черновик в чате.
                </p>
              )}
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  data.shortcutUntil ? setConfirm(true) : issue(true)
                }
              >
                {data.shortcutUntil ? "Заменить ключ" : "Создать ключ"}
              </button>
            </>
          )}
          {data.shortcutUntil && (
            <button
              className="remove"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Отозвать ключ
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert">
          Ответ не получен. Заново открой профиль и проверь состояние ключа.
        </p>
      )}
    </div>
  );
}
