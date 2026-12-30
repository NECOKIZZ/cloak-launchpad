import { Buffer } from "buffer";
(globalThis as unknown as { Buffer: typeof Buffer }).Buffer ??= Buffer;

import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/geist";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isAddress, type Address } from "viem";
import { SessionProvider } from "./lib/session";
import { usePath } from "./lib/route";
import { Shell } from "./components/Shell";
import { Explore } from "./pages/Explore";
import { TokenPage } from "./pages/Token";
import { LaunchPage } from "./pages/Launch";
import { Portfolio } from "./pages/Portfolio";
import { Integrate } from "./pages/Integrate";

/** Screens: / (explore), /token/0x… (chart and private trading), /launch, /portfolio, /integrate. Launching and trading stay
 * separate packages (@cloak-launchpad/launch, /trade); this site only puts them side by side. */
function App() {
  const full = usePath();
  const path = full.split("?")[0];
  const tok = path.match(/^\/token\/(0x[0-9a-fA-F]{40})\/?$/)?.[1];
  // the old link, /?token=0x…, still opens the token
  const legacy = new URLSearchParams(location.search).get("token");
  let page;
  if (tok && isAddress(tok)) page = <TokenPage key={tok} address={tok as Address} />;
  else if (path === "/" && legacy && isAddress(legacy)) page = <TokenPage key={legacy} address={legacy as Address} />;
  else if (path.startsWith("/launch")) page = <LaunchPage />;
  else if (path.startsWith("/portfolio")) page = <Portfolio />;
  else if (path.startsWith("/integrate")) page = <Integrate />;
  else page = <Explore key={location.search} />;
  return <Shell path={path}>{page}</Shell>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>,
);
