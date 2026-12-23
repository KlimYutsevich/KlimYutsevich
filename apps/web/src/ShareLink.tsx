import { useState } from "react";
import { Check, Copy, Send } from "lucide-react";
import { haptic } from "./telegram";

export type Request = (path: string, body?: unknown) => Promise<unknown>;

export function ShareLink({
  link,
  share = false,
}: {
  link: string;
  share?: boolean;
}) {
  const [copied, setCopied] = useState("");
  const [failed, setFailed] = useState(false);
  const url =
    "https://t.me/share/url?" +
    new URLSearchParams({
      url: link,
      text: "Веди личный и семейный бюджет со мной в FinLad",
    });
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      setFailed(false);
      haptic("success");
    } catch {
      setFailed(true);
    }
  }
  function send(event: React.MouseEvent) {
    const tg = window.Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      try {
        tg.openTelegramLink(url);
        event.preventDefault();
      } catch {
        /* Follow the link on older clients. */
      }
    }
  }
  return (
    <div className="share-link">
      <div>
        <input
          readOnly
          aria-label="Ссылка"
          onFocus={(e) => e.target.select()}
          value={link}
        />
        <button type="button" onClick={copy} aria-label="Скопировать ссылку">
          {copied === link ? <Check size={19} /> : <Copy size={19} />}
        </button>
      </div>
      {failed && <p role="alert">Выдели ссылку и скопируй вручную.</p>}
      {copied === link && <p role="status">Ссылка скопирована</p>}
      {share && (
        <a
          className="primary"
          href={url}
          onClick={send}
          target="_blank"
          rel="noreferrer"
        >
          <Send size={18} />
          Пригласить в Telegram
        </a>
      )}
    </div>
  );
}
