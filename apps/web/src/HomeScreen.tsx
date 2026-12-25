import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, Check, ChevronRight, X } from "lucide-react";
import "./homescreen.css";

type Status =
  "checking" | "unsupported" | "missed" | "unknown" | "added" | "preview";
const seenKey = "finlad.home-hint.v1";
function seen() {
  try {
    return localStorage.getItem(seenKey) === "1";
  } catch {
    return false;
  }
}
function remember() {
  try {
    localStorage.setItem(seenKey, "1");
  } catch {
    /* Storage is optional in a WebView. */
  }
}

export function useHomeScreen(telegram: boolean) {
  const [status, setStatus] = useState<Status>(
    telegram ? "checking" : "preview",
  );
  const [dismissed, setDismissed] = useState(seen);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");
  const confirmed = useRef(false);
  const check = useRef<() => void>(() => {});
  useEffect(() => {
    if (!telegram) return;
    let active = true;
    let detach = () => {};
    function ready() {
      const app = window.Telegram?.WebApp;
      if (!app) return;
      detach();
      function added() {
        if (!active) return;
        confirmed.current = true;
        setStatus("added");
        setPending(false);
        setNote("");
        remember();
      }
      try {
        if (
          !app.isVersionAtLeast?.("8.0") ||
          !app.addToHomeScreen ||
          (app.platform &&
            !["ios", "android", "android_x"].includes(app.platform))
        ) {
          setStatus("unsupported");
          return;
        }
        check.current = () => {
          if (!active || confirmed.current) return;
          if (!app.checkHomeScreenStatus) return setStatus("unknown");
          try {
            app.checkHomeScreenStatus((value) => {
              if (!active || confirmed.current) return;
              if (value === "added") added();
              else if (
                value === "missed" ||
                value === "unknown" ||
                value === "unsupported"
              )
                setStatus(value);
            });
          } catch {
            setStatus("unsupported");
          }
        };
        check.current();
        app.onEvent?.("homeScreenAdded", added);
        detach = () => {
          try {
            app.offEvent?.("homeScreenAdded", added);
          } catch {
            /* Closing an older client. */
          }
        };
      } catch {
        setStatus("unsupported");
      }
    }
    const resume = () => {
      if (!document.hidden) check.current();
    };
    window.addEventListener("finlad:bridge", ready);
    document.addEventListener("visibilitychange", resume);
    const timer = setTimeout(() => {
      if (active)
        setStatus((prev) => (prev === "checking" ? "unsupported" : prev));
    }, 4500);
    ready();
    return () => {
      active = false;
      window.removeEventListener("finlad:bridge", ready);
      document.removeEventListener("visibilitychange", resume);
      clearTimeout(timer);
      detach();
    };
  }, [telegram]);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      check.current();
      setPending(false);
      if (!confirmed.current)
        setNote(
          "Проверь экран «Домой». Telegram не всегда сообщает об установке.",
        );
    }, 5000);
    return () => clearTimeout(timer);
  }, [pending]);
  const available = status === "missed" || status === "unknown";
  function hide() {
    remember();
    setDismissed(true);
  }
  function install() {
    if (!available || pending) return;
    const app = window.Telegram?.WebApp;
    if (!app?.addToHomeScreen) return;
    setPending(true);
    setNote("");
    try {
      // The Telegram prompt must be opened directly by the user's tap.
      app.addToHomeScreen();
      remember();
    } catch {
      setPending(false);
      setStatus("unsupported");
    }
  }
  return { status, pending, note, available, hide, dismissed, install };
}
type HomeScreen = ReturnType<typeof useHomeScreen>;

function Phone() {
  return (
    <div className="phone-scene" aria-hidden="true">
      <div className="phone-body">
        <div className="phone-grid">
          <span />
          <span />
          <span />
          <span />
          <span />
          <div className="phone-icon">
            <svg width="36" height="36" viewBox="0 0 36 36">
              <rect width="36" height="36" rx="11" fill="#2465f2" />
              <path d="M7 25 15 10h14l-3 5H18L12.5 25Z" fill="white" />
              <path d="M16 25 20 18h6l-4 7Z" fill="#9fe5ff" />
            </svg>
            <div className="phone-tick">
              <Check strokeWidth={3.5} />
            </div>
          </div>
        </div>
        <div className="phone-dock">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

export function InstallHint({
  home,
  show,
}: {
  home: HomeScreen;
  show: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(remember, 5500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <aside className="install-hint" aria-label="Быстрый запуск">
      <button
        className="install-info"
        onClick={() => {
          home.hide();
          show();
        }}
      >
        <Phone />
        <span>
          FinLad на экране «Домой»
          <small>
            Как добавить значок <ChevronRight size={14} />
          </small>
        </span>
      </button>
      <button aria-label="Скрыть подсказку" onClick={home.hide}>
        <X size={17} />
      </button>
    </aside>
  );
}

export function InstallGuide({ home }: { home: HomeScreen }) {
  const { status, pending, note, available, install } = home;
  return (
    <section className="install-guide">
      <Phone />
      <h2>FinLad на экране «Домой»</h2>
      {status === "checking" ? (
        <p role="status">Проверяем поддержку Telegram…</p>
      ) : status === "added" ? (
        <p role="status">
          Значок уже добавлен. Теперь FinLad можно открыть одним касанием.
        </p>
      ) : available ? (
        <>
          <p>
            Нажми «Добавить» и подтверди действие на телефоне. Открывай бюджет
            прямо с домашнего экрана.
          </p>
          <button
            id="install"
            className="primary"
            disabled={pending}
            onClick={install}
          >
            <ArrowDownToLine size={20} />
            {pending ? "Следуй подсказкам Telegram" : "Добавить"}
          </button>
          {note && <p role="status">{note}</p>}
        </>
      ) : (
        <p>
          {status === "preview"
            ? "Открой FinLad в Telegram на телефоне."
            : "Этот клиент не поддерживает установку. Обнови Telegram на телефоне и открой FinLad."}{" "}
          В разделе «Ещё» выбери «На экран Домой», нажми «Добавить» и подтверди
          действие, если эта функция доступна.
        </p>
      )}
    </section>
  );
}
