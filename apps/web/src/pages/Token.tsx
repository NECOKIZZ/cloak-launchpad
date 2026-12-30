/**
 * One token: its chart and numbers, and the private trade panel. Buys and sales come from the trading account,
 * funded from the private balance; the wallet never appears.
 */
import { useEffect, useState } from "react";
import { parseUnits, type Address } from "viem";
import { GAS_RESERVE, HYPE, NeedsFunds, buyPrivately, quote, quoteHops, type Market } from "@cloak-launchpad/trade";
import { publicClient } from "../wallet";
import { useSession, ROUTER, assetOf } from "../lib/session";
import { EXPLORER, ago, amt, lc, num, pct, short, usd } from "../lib/fmt";
import { PAD_NAME, PAD_SITE, tokenDetail, type TokenDetail } from "../lib/tokens";
import { useHypeUsd } from "../lib/tokenui";
import { Chart } from "../components/Chart";
import { Icon } from "../components/icons";
import { PadLogo, PadTag, PairTag, TokenMark } from "../components/Pad";
import { FundSheet } from "./Portfolio";

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="addr-chip" onClick={() => navigator.clipboard?.writeText(text).then(() => (setOk(true), setTimeout(() => setOk(false), 1200)))} title="Copy the address">
      {short(text)} {ok ? <Icon.check size={13} /> : <Icon.copy size={13} />}
    </button>
  );
}

function TradePanel({ m }: { m: Market }) {
  const s = useSession();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState(3);
  const [expect, setExpect] = useState<bigint | null>(null);
  const [funding, setFunding] = useState(false);
  const pay = assetOf(m.pay);
  const held = s.rows.find((r) => lc(r.market.token) === lc(m.token));

  let amountIn = 0n;
  try {
    amountIn = amount ? parseUnits(amount, m.payDecimals) : 0n;
  } catch {}
  useEffect(() => {
    setExpect(null);
    if (side !== "buy" || amountIn === 0n) return;
    let live = true;
    const t = setTimeout(
      () =>
        (ROUTER ? quote(publicClient, ROUTER, m, "buy", amountIn) : quoteHops(publicClient, m.buy, amountIn))
          .then((q) => live && setExpect(q))
          .catch(() => live && setExpect(0n)),
      300,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [m, amountIn, side]);

  const ready = !!s.p && !!s.setup;
  const bal = s.accOf(m.pay);
  const reserve = lc(m.pay) === lc(HYPE) ? GAS_RESERVE / 2n : 0n;
  const short_ = ready ? amountIn + reserve - bal : 0n;
  const buy = () =>
    s.run(`Buying ${m.symbol}`, async (step) => {
      const r = await buyPrivately(s.acct!, s.setup!, m, { amount: amountIn, slippageBps: slip * 100 }, step);
      setAmount("");
      return `Bought ${amt(r.got, m.decimals)} ${m.symbol}.`;
    });
  const chips = pay.symbol === "USDC" ? ["10", "25", "50", "100"] : ["0.1", "0.5", "1", "5"];

  return (
    <div className="panel card">
      <div className="tabs">
        <button className={side === "buy" ? "on" : ""} onClick={() => setSide("buy")}>
          Buy
        </button>
        <button className={side === "sell" ? "on" : ""} onClick={() => setSide("sell")}>
          Sell
        </button>
        <span className="grow" />
        <label className="slip" title="Slippage: the most the price may move against you before the trade is refused">
          <Icon.refresh size={13} />
          <select value={slip} onChange={(e) => setSlip(Number(e.target.value))} aria-label="Slippage">
            {[1, 3, 5, 10, 20].map((x) => (
              <option key={x} value={x}>
                {x}% slippage
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="private-row">
        <Icon.shield size={15} /> Private mode · from your trading account
      </div>

      {side === "buy" ? (
        <>
          <div className="swap-box">
            <div className="swap-top">
              <span>You pay</span>
              {ready && (
                <button className="linkbtn" onClick={() => setFunding(true)}>
                  Trading balance {amt(bal, pay.decimals)} {pay.symbol} · Add
                </button>
              )}
            </div>
            <div className="swap-mid">
              <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} aria-label={`Amount in ${pay.symbol}`} />
              <span className="asset">{pay.symbol}</span>
            </div>
            <div className="quick">
              {chips.map((c) => (
                <button key={c} onClick={() => setAmount(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="swap-arrow">
            <Icon.arrowDown size={16} />
          </div>
          <div className="swap-box">
            <div className="swap-top">
              <span>You receive (about)</span>
            </div>
            <div className="swap-mid">
              <span className="out">{expect === null ? (amountIn > 0n ? "…" : "0") : expect === 0n ? "—" : amt(expect, m.decimals)}</span>
              <span className="asset">{m.symbol}</span>
            </div>
          </div>
          {!s.p ? (
            <button className="btn primary wide big" onClick={s.connect} disabled={s.busy}>
              <Icon.lock size={16} /> Go private to trade
            </button>
          ) : !ROUTER ? (
            <button className="btn primary wide big" disabled>
              Private trading opens once the router is deployed
            </button>
          ) : short_ > 0n && amountIn > 0n ? (
            <button className="btn primary wide big" onClick={() => setFunding(true)} disabled={s.busy}>
              Add {amt(short_, pay.decimals)} {pay.symbol} to buy
            </button>
          ) : (
            <button className="btn primary wide big" onClick={buy} disabled={s.busy || amountIn === 0n || !expect}>
              {s.busy ? "Working…" : `Buy ${m.symbol} privately`}
            </button>
          )}
        </>
      ) : (
        <div className="sell">
          {!s.p ? (
            <button className="btn primary wide big" onClick={s.connect} disabled={s.busy}>
              <Icon.lock size={16} /> Go private to see your holdings
            </button>
          ) : held ? (
            <>
              <div className="held">
                <span className="muted small">You hold</span>
                <b className="num">
                  {amt(held.tokens, m.decimals)} {m.symbol}
                </b>
                <span className="muted small">
                  worth about {amt(held.worth, m.payDecimals)} {m.paySymbol}
                </span>
              </div>
              <div className="sell-grid">
                {[2500, 5000, 7500, 10_000].map((bps) => (
                  <button key={bps} className="btn" disabled={s.busy} onClick={() => s.sell(held, bps, slip * 100)}>
                    Sell {bps / 100}%
                  </button>
                ))}
              </div>
              <p className="muted small">What you sell for lands in your trading balance. Cash it out to your private balance from Portfolio.</p>
            </>
          ) : (
            <div className="empty">Your trading account holds no {m.symbol}.</div>
          )}
        </div>
      )}
      <p className="muted small fine">
        No fee from us. The trading account pays the pool's own fee and gas. Its trades can be linked to each other, never to your wallet.
      </p>
      {funding && s.acct && <FundSheet asset={m.pay as Address} want={short_ > 0n ? short_ : 0n} onClose={() => setFunding(false)} />}
      {s.shortfall instanceof NeedsFunds && !funding && (
        <button className="btn wide" onClick={() => setFunding(true)}>
          Add {amt(s.shortfall.short, assetOf(s.shortfall.asset).decimals)} {assetOf(s.shortfall.asset).symbol} and try again
        </button>
      )}
    </div>
  );
}

export function TokenPage({ address }: { address: Address }) {
  const [d, setD] = useState<TokenDetail | null>(null);
  const [err, setErr] = useState("");
  const hypeUsd = useHypeUsd();
  useEffect(() => {
    let live = true;
    setD(null);
    setErr("");
    tokenDetail(publicClient, address)
      .then((x) => live && setD(x))
      .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [address]);

  if (err) return <div className="empty card">{err}</div>;
  if (!d) return <div className="token-page"><div className="skeleton tall" /></div>;
  const t = d.row;
  // the price: Montra's, else the pool's own in the pairing, in dollars for HYPE pairings
  const quoteUsd = t.quoteUsd ?? (d.market && lc(d.market.pay) === lc(HYPE) ? hypeUsd ?? undefined : d.market?.paySymbol === "USDC" ? 1 : undefined);
  const priceUsd = t.priceUsd ?? (d.pricePay !== null && quoteUsd ? d.pricePay * quoteUsd : null);
  const mcap = t.marketCapUsd ?? (priceUsd !== null ? priceUsd * (Number(d.supply) / 10 ** d.decimals) : null);
  return (
    <div className="token-page">
      <div className="token-main">
        <div className="token-head">
          <TokenMark pad={t.pad} uri={t.image} symbol={t.symbol} size={60} />
          <div className="grow">
            <div className="token-title">
              <h1>{t.name || short(address)}</h1>
              <span className="muted">${t.symbol}</span>
              {d.market && (
                <span className="private-mark" title="Can be bought and sold from your private balance">
                  <Icon.shield size={15} />
                </span>
              )}
            </div>
            <div className="token-meta">
              <PadTag pad={t.pad} big />
              <PairTag symbol={d.market?.paySymbol ?? t.quoteSymbol} />
              <Copy text={address} />
              {t.launchedAt && <span className="muted small">launched {ago(t.launchedAt)} ago</span>}
              <a className="small" href={`${PAD_SITE[t.pad]}`} target="_blank" rel="noreferrer">
                <PadLogo pad={t.pad} size={13} /> Open on {PAD_NAME[t.pad]} <Icon.external size={12} />
              </a>
              <a className="small" href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">
                Explorer <Icon.external size={12} />
              </a>
            </div>
          </div>
        </div>
        <div className="price-line">
          <span className="price-big num">{usd(priceUsd)}</span>
          {t.change24hPct !== null && <span className={t.change24hPct >= 0 ? "up" : "down"}>{pct(t.change24hPct)} 24h</span>}
          {d.pricePay !== null && d.market && (
            <span className="muted small">
              {num(d.pricePay)} {d.market.paySymbol}
            </span>
          )}
        </div>
        {t.pad === "montra" ? (
          <Chart token={address} usdPerQuote={t.quoteUsd ?? null} />
        ) : (
          <div className="chart card">
            <div className="chart-msg static">
              No chart for Ascend tokens here yet. The price above is the pool's own, read from the chain.{" "}
              <a href={PAD_SITE.ascend} target="_blank" rel="noreferrer">
                See it on Ascend <Icon.external size={12} />
              </a>
            </div>
          </div>
        )}
        <div className="stat-row">
          <div className="stat card">
            <span>Market cap</span>
            <b>{usd(mcap)}</b>
          </div>
          <div className="stat card">
            <span>24h volume</span>
            <b>{usd(t.volume24hUsd)}</b>
          </div>
          <div className="stat card">
            <span>Holders</span>
            <b>{t.holders === null ? "—" : num(t.holders)}</b>
          </div>
          <div className="stat card">
            <span>Pairs with</span>
            <b>{d.market?.paySymbol ?? t.quoteSymbol}</b>
          </div>
        </div>
      </div>
      <div className="token-side">
        {d.market ? (
          <TradePanel m={d.market} />
        ) : (
          <div className="panel card">
            <h3>Public only</h3>
            <p className="muted">
              {t.symbol} pairs with {t.quoteSymbol}, which Cloak's vault doesn't hold, so it can't be bought from the private balance. Private trading works for tokens paired
              with HYPE, KNTQ or USDC.
            </p>
            <a className="btn wide" href={PAD_SITE[t.pad]} target="_blank" rel="noreferrer">
              Trade it on {PAD_NAME[t.pad]} <Icon.external size={14} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
