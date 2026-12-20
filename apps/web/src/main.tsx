import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        ready(): void;
        expand(): void;
        HapticFeedback?: { notificationOccurred(type: "success"): void };
      };
    };
  }
}

if (location.hash.includes("tgWebAppVersion=")) {
  const sdk = document.createElement("script");
  sdk.src = "https://telegram.org/js/telegram-web-app.js";
  sdk.onload = () => {
    window.Telegram?.WebApp.ready();
    window.Telegram?.WebApp.expand();
  };
  document.head.append(sdk);
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
