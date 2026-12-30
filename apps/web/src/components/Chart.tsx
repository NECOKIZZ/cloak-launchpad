/** A price chart (line or candles) from Montra's public candles, in the page's own colours. */
import { useEffect, useRef, useState } from "react";
import { createChart, ColorType, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import type { Address } from "viem";
import { candles } from "../lib/tokens";
import { num } from "../lib/fmt";

const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
/** A theme colour as rgba() the chart can read (it doesn't parse color-mix), through a one-pixel canvas. */
const px = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
const css = (v: string, alpha = 1) => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const el = document.createElement("span");
  el.style.color = raw;
  document.body.appendChild(el);
  const c = getComputedStyle(el).color;
  el.remove();
  if (!px) return c;
  px.clearRect(0, 0, 1, 1);
  px.fillStyle = c;
  px.fillRect(0, 0, 1, 1);
  const [r, g, b] = px.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export function Chart({ token, usdPerQuote }: { token: Address; usdPerQuote?: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const [iv, setIv] = useState<(typeof INTERVALS)[number]>("15m");
  const [kind, setKind] = useState<"line" | "candles">("line");
  const [state, setState] = useState<"loading" | "empty" | "ok" | "error">("loading");
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);

  useEffect(() => {
    const o = new MutationObserver(() => setTheme(document.documentElement.dataset.theme));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (!box.current) return;
    const up = css("--up"), down = css("--down"), ink = css("--ink-mute"), line = css("--line");
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: ink, fontFamily: "Geist Variable, Inter Variable, sans-serif", fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: line } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: { horzLine: { labelBackgroundColor: css("--signal") }, vertLine: { labelBackgroundColor: css("--signal") } },
      localization: { priceFormatter: (p: number) => (usdPerQuote ? `$${num(p * usdPerQuote)}` : num(p)) },
    });
    chart.current = c;
    let live = true;
    setState("loading");
    candles(token, iv)
      .then((ks) => {
        if (!live) return;
        if (!ks.length) return setState("empty");
        const data = ks.map((k) => ({ time: k.t as UTCTimestamp, open: k.o, high: k.h, low: k.l, close: k.c }));
        const rising = data[data.length - 1].close >= data[0].open;
        if (kind === "candles") {
          c.addCandlestickSeries({ upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down }).setData(data);
        } else {
          const v = rising ? "--up" : "--down";
          c.addAreaSeries({ lineColor: css(v), topColor: css(v, 0.3), bottomColor: css(v, 0), lineWidth: 2, priceLineVisible: true }).setData(data.map((d) => ({ time: d.time, value: d.close })));
        }
        c.timeScale().fitContent();
        setState("ok");
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
      c.remove();
      chart.current = null;
    };
  }, [token, iv, kind, theme, usdPerQuote]);

  return (
    <div className="chart card">
      <div className="chart-bar">
        <div className="seg small">
          {(["line", "candles"] as const).map((k) => (
            <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
              {k === "line" ? "Line" : "Candles"}
            </button>
          ))}
        </div>
        <div className="seg small">
          {INTERVALS.map((x) => (
            <button key={x} className={iv === x ? "on" : ""} onClick={() => setIv(x)}>
              {x}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-area" ref={box}>
        {state !== "ok" && (
          <div className="chart-msg">
            {state === "loading" ? "Loading the chart…" : state === "empty" ? "No trades in this range yet." : "The chart couldn't load. Try another range."}
          </div>
        )}
      </div>
    </div>
  );
}
