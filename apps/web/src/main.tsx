import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { Api, Remote } from "./remote";
import "./style.css";

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        ready(): void;
        expand(): void;
        openInvoice?: (url: string, callback: (status: string) => void) => void;
        HapticFeedback?: { notificationOccurred(type: "success"): void };
      };
    };
  }
}

const params = new URLSearchParams(location.hash.slice(1));
const launched = params.has("tgWebAppVersion") || params.has("tgWebAppData");
const api = launched ? new Api(params.get("tgWebAppData") ?? "") : null;
if (api) {
  const sdk = document.createElement("script");
  sdk.src = "https://telegram.org/js/telegram-web-app.js";
  sdk.onload = () => {
    window.Telegram?.WebApp.ready();
    window.Telegram?.WebApp.expand();
  };
  document.head.append(sdk);
}
const client = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {api ? <Remote api={api} /> : <App />}
    </QueryClientProvider>
  </StrictMode>,
);
