/**
 * Explore: tokens on the launchpads we serve, the ones that can be traded privately first, with the latest public
 * trades beside them. Montra's list comes from its public API; Ascend's launches from the chain.
 */
import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { publicClient } from "../wallet";
import { ago, num, pct, short, usd } from "../lib/fmt";
import { nav } from "../lib/route";
import { PAD_NAME, ascendList, candles, latestTrades, montraList, montraToken, type Pad, type Sort, type TokenRow, type Trade } from "../lib/tokens";
import { TokenLogo } from "../lib/tokenui";
import { Icon } from "../components/icons";

const SORTS: { id: Sort; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "volume", label: "Volume" },
  { id: "mcap", label: "Market cap" },
  { id: "new", label: "New" },
];

export function PadBadge({ pad, quote }: { pad: Pad; quote?: string }) {
  return (
    <span className={`padbadge ${pad}`}>
      <span className={`padmark ${pad}`}>{PAD_NAME[pad][0]}</span>
      {PAD_NAME[pad]}
      {quote && <span className="q">/ {quote}</span>}
    </span>
  );
}

/** The last day's price, hour by hour, as a line. */
function Spark({ token }: { token: Address }) {
  const [pts, setPts] = useState<number[] | null>(null);
  useEffect(() => {
    let live = true;
    candles(token, "1h")
      .then((k) => live && setPts(k.slice(-48).map((x) => x.c)))
      .catch(() => live && setPts([]));
    return () => {
      live = false;
    };
  }, [token]);
  if (!pts || pts.length < 2) return <div className="spark" />;
  const lo = Math.min(...pts), hi = Math.max(...pts), w = 100, h = 40;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, h - ((v - lo) / (hi - lo || 1)) * h]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join("");
  const col = pts[pts.length - 1] >= pts[0] ? "var(--up)" : "var(--down)";
  return (
    <div className="spark" aria-hidden>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="spk" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={col} stopOpacity="0.28" />
            <stop offset="1" stopColor={col} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d}L${w},${h}L0,${h}Z`} fill="url(#spk)" />
        <path d={d} fill="none" stroke={col} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

const change = (x: number | null) => <span className={x === null ? "muted" : x >= 0 ? "up" : "down"}>{pct(x)}</span>;

function Hero({ t }: { t: TokenRow | undefined }) {
  return (
    <div className="hero-grid">
      <a className="hero-card card" href={t ? `/token/${t.address}` : "/"} onClick={nav} aria-label={t ? `Open ${t.name}` : undefined}>
        <div className="hero-glow" />
        <div className="eyebrow">
          <span className="blip" /> Trending now
        </div>
        {t ? (
          <>
            <div className="hero-tok">
              <TokenLogo uri={t.image} symbol={t.symbol} size={64} />
              <div>
                <div className="hero-name">{t.name}</div>
                <div className="muted">
                  ${t.symbol} · <PadBadge pad={t.pad} quote={t.quoteSymbol} />
                </div>
              </div>
            </div>
            <Spark token={t.address} />
            <div className="hero-stats">
              <div>
                <span>Market cap</span>
                <b>{usd(t.marketCapUsd)}</b>
              </div>
              <div>
                <span>24h volume</span>
                <b>{usd(t.volume24hUsd)}</b>
              </div>
              <div>
                <span>24h change</span>
                <b>{change(t.change24hPct)}</b>
              </div>
              <div>
                <span>Holders</span>
                <b>{t.holders === null ? "—" : num(t.holders)}</b>
              </div>
            </div>
          </>
        ) : (
          <div className="skeleton tall" />
        )}
      </a>
      <div className="hero-side">
        <a className="cta card" href="/launch" onClick={nav}>
          <Icon.rocket size={22} />
          <div>
            <b>Launch a token, privately</b>
            <span>Montra or Ascend, paid from your private balance in one transaction. No wallet trail.</span>
          </div>
        </a>
        <div className="how card">
          <div className="how-row">
            <span className="n">1</span>
            <span>
              <b>Go private.</b> One signature opens your Cloak private account.
            </span>
          </div>
          <div className="how-row">
            <span className="n">2</span>
            <span>
              <b>Add funds</b> to your trading account in standard pieces.
            </span>
          </div>
          <div className="how-row">
            <span className="n">3</span>
            <span>
              <b>Trade in one click.</b> Cash out back to private whenever you like.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const looked = new Map<string, Promise<TokenRow | null>>();
function LiveTrades({ tokens }: { tokens: Map<string, TokenRow> }) {
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [extra, setExtra] = useState<Record<string, TokenRow>>({});
  useEffect(() => {
    for (const x of trades ?? []) {
      const a = x.token.toLowerCase();
      if (tokens.has(a) || looked.has(a)) continue;
      const p = montraToken(x.token).catch(() => null);
      looked.set(a, p);
      p.then((t) => t && setExtra((e) => ({ ...e, [a]: t })));
    }
  }, [trades, tokens]);
  useEffect(() => {
    let live = true;
    const get = () => latestTrades(40).then((x) => live && setTrades(x)).catch(() => live && setTrades([]));
    get();
    const t = setInterval(get, 10_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return (
    <aside className="side card">
      <div className="side-head">
        <h3>Live trades</h3>
        <span className="pill live">
          <span className="blip" /> Montra
        </span>
      </div>
      <p className="muted small side-note">Everyone's public trades. Trades made here come from a trading account, never your wallet.</p>
      <div className="trades">
        {trades === null && Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton row" />)}
        {trades?.length === 0 && <div className="muted small">No trades to show right now.</div>}
        {trades?.map((x) => {
          const t = tokens.get(x.token.toLowerCase()) ?? extra[x.token.toLowerCase()];
          return (
            <a key={x.tx + x.t} href={`/token/${x.token}`} onClick={nav} className="trade">
              <TokenLogo uri={t?.image} symbol={t?.symbol ?? "?"} size={26} />
              <span className="sym">{t?.symbol ?? short(x.token)}</span>
              <span className={x.isBuy ? "up" : "down"}>
                {x.isBuy ? "Buy" : "Sell"} {num(x.amount)}
              </span>
              <span className="muted">{ago(x.t)}</span>
            </a>
          );
        })}
      </div>
    </aside>
  );
}

export function Explore() {
  const q = new URLSearchParams(location.search).get("q") ?? "";
  const [sort, setSort] = useState<Sort>("trending");
  const [pad, setPad] = useState<"all" | Pad>("all");
  const [onlyPrivate, setOnlyPrivate] = useState(true);
  const [montra, setMontra] = useState<TokenRow[] | null>(null);
  const [ascend, setAscend] = useState<TokenRow[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    setMontra(null);
    montraList(sort, q || undefined)
      .then((x) => live && setMontra(x))
      .catch((e) => (console.warn(e), live && (setMontra([]), setErr("Montra's list didn't load. Try again in a moment."))));
    return () => {
      live = false;
    };
  }, [sort, q]);
  useEffect(() => {
    if (pad !== "ascend" || ascend) return;
    ascendList(publicClient)
      .then(setAscend)
      .catch(() => setAscend([]));
  }, [pad, ascend]);

  const rows = useMemo(() => {
    let r: TokenRow[] = pad === "ascend" ? ascend ?? [] : montra ?? [];
    if (onlyPrivate) r = r.filter((t) => t.private);
    if (q && pad === "ascend") r = r.filter((t) => `${t.name} ${t.symbol}`.toLowerCase().includes(q.toLowerCase()));
    return r;
  }, [pad, montra, ascend, onlyPrivate, q]);
  const loading = pad === "ascend" ? ascend === null : montra === null;
  const byAddr = useMemo(() => new Map((montra ?? []).map((t) => [t.address.toLowerCase(), t])), [montra]);
  const featured = (montra ?? []).find((t) => t.private) ?? montra?.[0];

  return (
    <div className="explore">
      <div className="explore-main">
        {!q && <Hero t={featured} />}
        <div className="list-head">
          <div>
            <h1>{q ? `Results for “${q}”` : "Explore tokens"}</h1>
            <p className="muted">
              {onlyPrivate ? "Tokens you can trade privately: paired with HYPE, KNTQ or USDC." : "Every token on the launchpads we serve."}
            </p>
          </div>
          {pad !== "ascend" && (
            <div className="seg">
              {SORTS.map((s) => (
                <button key={s.id} className={sort === s.id ? "on" : ""} onClick={() => setSort(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="chips">
          {(["all", "montra", "ascend"] as const).map((p) => (
            <button key={p} className={`chip${pad === p ? " on" : ""}`} onClick={() => setPad(p)}>
              {p === "all" ? "All launchpads" : <PadBadge pad={p} />}
            </button>
          ))}
          <span className="grow" />
          <label className="toggle">
            <input type="checkbox" checked={onlyPrivate} onChange={(e) => setOnlyPrivate(e.target.checked)} />
            <span className="track" />
            <Icon.shield size={15} /> Private-ready only
          </label>
        </div>
        {pad === "all" && <p className="muted small">Montra's list is shown under All; pick Ascend for its latest launches, read from the chain.</p>}
        <div className="table card">
          <div className="tr th">
            <span>#</span>
            <span>Token</span>
            <span className="r">Price</span>
            <span className="r">24h</span>
            <span className="r hide-md">Market cap</span>
            <span className="r hide-md">Volume</span>
            <span className="r hide-sm">Age</span>
            <span />
          </div>
          {loading && Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton row" />)}
          {!loading && rows.length === 0 && <div className="empty">{err || (pad === "ascend" ? "No Ascend launches found in the last few weeks." : "Nothing matches.")}</div>}
          {rows.map((t, i) => (
            <a key={t.address} href={`/token/${t.address}`} onClick={nav} className="tr">
              <span className="muted">{i + 1}</span>
              <span className="tok">
                <TokenLogo uri={t.image} symbol={t.symbol} size={36} />
                <span className="tok-txt">
                  <b>{t.name}</b>
                  <span className="muted small">
                    ${t.symbol} <PadBadge pad={t.pad} quote={t.quoteSymbol} />
                  </span>
                </span>
              </span>
              <span className="r num">{usd(t.priceUsd)}</span>
              <span className="r num">{change(t.change24hPct)}</span>
              <span className="r num hide-md">{usd(t.marketCapUsd)}</span>
              <span className="r num hide-md">{usd(t.volume24hUsd)}</span>
              <span className="r muted hide-sm">{ago(t.launchedAt)}</span>
              <span className="r">
                {t.private ? (
                  <span className="btn small ghost">
                    <Icon.lock size={13} /> Trade
                  </span>
                ) : (
                  <span className="muted small" title="Its pairing isn't held by Cloak's vault, so it can't be bought from the private balance.">
                    Public only
                  </span>
                )}
              </span>
            </a>
          ))}
        </div>
      </div>
      <LiveTrades tokens={byAddr} />
    </div>
  );
}
