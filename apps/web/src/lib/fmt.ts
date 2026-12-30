import { formatUnits } from "viem";

export const lc = (a: string) => a.toLowerCase();
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const msg = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0] : String(e));
export const EXPLORER = "https://elysium.kinetiq.xyz/explorer";

/** A number in a few significant digits, small prices included (0.0000000423 → 0.0₇423). */
export function num(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1_000_000_000) return `${(x / 1e9).toFixed(2)}B`;
  if (a >= 1_000_000) return `${(x / 1e6).toFixed(2)}M`;
  if (a >= 10_000) return `${(x / 1e3).toFixed(1)}K`;
  if (a >= 1000) return x.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (a >= 1) return x.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const [m, e] = a.toExponential(sig - 1).split("e");
  const zeros = -Number(e) - 1;
  if (zeros < 0) return x.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const digits = m.replace(".", "").replace(/0+$/, "") || "0";
  const sign = x < 0 ? "-" : "";
  if (zeros >= 4) return `${sign}0.0${String(zeros).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[+d]).join("")}${digits}`;
  return `${sign}0.${"0".repeat(zeros)}${digits}`;
}
export const usd = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `$${num(x)}`);
export const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `${x > 0 ? "+" : ""}${num(x, 3)}%`);

/** A token amount for display, with a floor for dust. */
export function amt(v: bigint, decimals: number, d = 4): string {
  const s = Number(formatUnits(v, decimals));
  return s === 0 ? "0" : s < 10 ** -d ? `<${10 ** -d}` : s.toLocaleString(undefined, { maximumFractionDigits: d });
}

/** How long ago a unix time (seconds) was, in one short unit. */
export function ago(secs: number | null | undefined): string {
  if (!secs) return "—";
  const d = Math.max(0, Date.now() / 1000 - secs);
  if (d < 60) return `${Math.floor(d)}s`;
  if (d < 3600) return `${Math.floor(d / 60)}m`;
  if (d < 86_400) return `${Math.floor(d / 3600)}h`;
  return `${Math.floor(d / 86_400)}d`;
}
