type Feedback = "light" | "select" | "success" | "error" | "warning";

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        initDataUnsafe?: { user?: { first_name?: string } };
        ready(): void;
        expand(): void;
        isVersionAtLeast?: (version: string) => boolean;
        isFullscreen?: boolean;
        requestFullscreen?: () => void;
        platform?: string;
        checkHomeScreenStatus?: (callback: (status: string) => void) => void;
        addToHomeScreen?: () => void;
        onEvent?: (event: "homeScreenAdded", callback: () => void) => void;
        offEvent?: (event: "homeScreenAdded", callback: () => void) => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        setBottomBarColor?: (color: string) => void;
        openTelegramLink?: (url: string) => void;
        openInvoice?: (url: string, callback: (status: string) => void) => void;
        HapticFeedback?: {
          impactOccurred?: (type: "light") => void;
          selectionChanged?: () => void;
          notificationOccurred?: (
            type: "success" | "error" | "warning",
          ) => void;
        };
      };
    };
  }
}

// A failing client bridge must never interrupt a write or the next SDK call.
function safely(action: () => void) {
  try {
    action();
  } catch {
    /* Older WebViews may expose unsupported methods. */
  }
}

export function haptic(kind: Feedback) {
  safely(() => {
    const app = window.Telegram?.WebApp;
    const motor = app?.HapticFeedback;
    if (!motor || app.isVersionAtLeast?.("6.1") === false) return;
    if (kind === "light") motor.impactOccurred?.("light");
    else if (kind === "select") motor.selectionChanged?.();
    else motor.notificationOccurred?.(kind);
  });
}

export function startTelegram() {
  const app = window.Telegram?.WebApp;
  if (!app) return;
  window.dispatchEvent(new Event("finlad:bridge"));
  const background = "#f5f6fa";
  safely(() => app.ready());
  safely(() => app.expand());
  safely(() => {
    if (app.isVersionAtLeast?.("6.1")) app.setBackgroundColor?.(background);
  });
  safely(() => {
    if (app.isVersionAtLeast?.("6.9")) app.setHeaderColor?.(background);
  });
  safely(() => {
    if (app.isVersionAtLeast?.("7.10")) app.setBottomBarColor?.("#ffffff");
  });
  safely(() => {
    if (app.isVersionAtLeast?.("8.0") && !app.isFullscreen)
      app.requestFullscreen?.();
  });

  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const button = event.target.closest("button:enabled,summary");
      if (
        !button ||
        button.matches("form button:not([type]),button[type=submit],.danger")
      )
        return;
      if (button.matches(".remove")) haptic("warning");
      else
        haptic(
          button.matches("[aria-pressed],[data-tab],[data-group]")
            ? "select"
            : "light",
        );
    },
    true,
  );
  document.addEventListener("change", (event) => {
    if (
      event.isTrusted &&
      event.target instanceof Element &&
      event.target.matches("select,input[type=checkbox]")
    )
      haptic("select");
  });
  const errors = new MutationObserver((records) => {
    if (
      records.some(({ target }) => {
        const element =
          target instanceof Element ? target : target.parentElement;
        return element?.closest('[role="alert"]')?.textContent?.trim();
      })
    )
      haptic("error");
  });
  errors.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
}
