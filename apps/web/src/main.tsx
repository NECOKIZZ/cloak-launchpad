import { Buffer } from "buffer";
(globalThis as unknown as { Buffer: typeof Buffer }).Buffer ??= Buffer;

import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/geist";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { TradePage } from "./projects/trade/TradePage";

// One screen for now: private trading on Montra and Ascend. The launch screen comes next (docs/SPEC-LAUNCH.md).
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TradePage />
  </StrictMode>,
);
