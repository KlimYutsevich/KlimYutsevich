import { freshDemo, loadDemo } from "./demo";
import { Tour } from "./Tour";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { Api, Remote } from "./remote";
import "./style.css";

import { startTelegram } from "./telegram";
const params = new URLSearchParams(location.hash.slice(1));
const launched = params.has("tgWebAppVersion") || params.has("tgWebAppData");
const api = launched ? new Api(params.get("tgWebAppData") ?? "") : null;
if (api) {
  const sdk = document.createElement("script");
  sdk.src = "https://telegram.org/js/telegram-web-app.js";
  sdk.onload = startTelegram;
  document.head.append(sdk);
}
function Demo() {
  const [tour, setTour] = useState(
    () =>
      new URLSearchParams(location.search).has("tour") ||
      document.body.hasAttribute("data-tour") ||
      (freshDemo && loadDemo().fresh),
  );
  return (
    <>
      {tour && <Tour finish={() => setTour(false)} />}
      <App tourVisible={tour} />
    </>
  );
}
const client = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {api ? <Remote api={api} /> : <Demo />}
    </QueryClientProvider>
  </StrictMode>,
);
