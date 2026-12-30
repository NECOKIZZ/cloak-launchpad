/**
 * Portfolio: the private balance, the trading account and what it holds, older trading accounts still holding
 * something, and the creator's launches with their fees. Everything here is found again from the chain and the
 * account's keys, on any device.
 */
import { useEffect, useState } from "react";
import { isAddress, parseUnits, type Address } from "viem";
import { HYPE, type FundingPlan } from "@cloak-launchpad/trade";
import { LAUNCHERS, claimFees, feeView, recoverLaunches, type PrivateLaunch } from "@cloak-launchpad/launch";
import { publicClient } from "../wallet";
import { ASSETS, assetOf, useSession } from "../lib/session";
import { EXPLORER, amt, short } from "../lib/fmt";
import { nav } from "../lib/route";
import { Icon } from "../components/icons";

function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: React.ReactNode }) {
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon.x size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AssetPick({ value, onChange }: { value: Address; onChange(a: Address): void }) {
  return (
    <div className="seg">
      {ASSETS.map((x) => (
        <button key={x.addr} className={value === x.addr ? "on" : ""} onClick={() => onChange(x.addr)}>
          {x.symbol}
        </button>
      ))}
    </div>
  );
}

const parse = (v: string, d: number) => {
  try {
    return v ? parseUnits(v, d) : 0n;
  } catch {
    return 0n;
  }
};

/** Add funds: the private balance pays standard pieces into the trading account. */
export function FundSheet({ asset: a0, want, onClose }: { asset?: Address; want?: bigint; onClose(): void }) {
  const s = useSession();
  const [asset, setAsset] = useState<Address>(a0 ?? HYPE);
  const x = assetOf(asset);
  const [v, setV] = useState(want && want > 0n ? amt(want, x.decimals, 6).replace(/,/g, "") : "");
  const [plan, setPlan] = useState<FundingPlan | null>(null);
  const n = parse(v, x.decimals);
  useEffect(() => setPlan(null), [asset, v]);
  return (
    <Sheet title="Add funds to your trading account" onClose={onClose}>
      <AssetPick value={asset} onChange={setAsset} />
      <div className="swap-box">
        <div className="swap-top">
          <span>Amount</span>
          <span className="muted small">
            Private balance {amt(s.privOf(asset), x.decimals)} {x.symbol}
          </span>
        </div>
        <div className="swap-mid">
          <input inputMode="decimal" placeholder="0" value={v} onChange={(e) => setV(e.target.value.replace(",", "."))} />
          <span className="asset">{x.symbol}</span>
        </div>
      </div>
      <p className="muted small">It arrives in standard pieces, rounded up, so no one can match it to your private balance. A round amount ahead of time is more private than the exact cost of one trade.</p>
      {plan && (
        <div className="kv-list">
          <div className="kv">
            <span>Arrives</span>
            <span>
              {plan.pieces.map((p) => amt(p.amount, assetOf(p.asset).decimals)).join(" + ")} {x.symbol}
              {plan.gas ? ` and ${amt(plan.gas, 18)} HYPE for gas` : ""}
            </span>
          </div>
          <div className="kv">
            <span>From your private balance</span>
            <span>{plan.cost.map((c) => `${amt(c.amount, assetOf(c.asset).decimals)} ${assetOf(c.asset).symbol}`).join(" and ")}</span>
          </div>
          <div className="kv muted">
            <span>Includes Cloak's exit fee</span>
            <span>0.5%</span>
          </div>
        </div>
      )}
      {!plan ? (
        <button className="btn primary wide" disabled={s.busy || n === 0n} onClick={async () => setPlan(await s.plan(asset, n))}>
          Review
        </button>
      ) : (
        <button className="btn primary wide" disabled={s.busy} onClick={async () => (await s.fund(plan)) && onClose()}>
          Add funds
        </button>
      )}
    </Sheet>
  );
}

function CashOutSheet({ onClose }: { onClose(): void }) {
  const s = useSession();
  const [asset, setAsset] = useState<Address>(HYPE);
  const x = assetOf(asset);
  const [v, setV] = useState("");
  return (
    <Sheet title="Cash out to your private balance" onClose={onClose}>
      <AssetPick value={asset} onChange={setAsset} />
      <div className="swap-box">
        <div className="swap-top">
          <span>Amount</span>
          <button className="linkbtn" onClick={() => setV(amt(s.accOf(asset), x.decimals, 8).replace(/,/g, ""))}>
            Trading balance {amt(s.accOf(asset), x.decimals)} {x.symbol}
          </button>
        </div>
        <div className="swap-mid">
          <input inputMode="decimal" placeholder="0" value={v} onChange={(e) => setV(e.target.value.replace(",", "."))} />
          <span className="asset">{x.symbol}</span>
        </div>
      </div>
      <p className="muted small">It's shielded back into your private balance. Cashing out all of it leaves nothing behind in the account.</p>
      <div className="row2">
        <button className="btn wide" disabled={s.busy || parse(v, x.decimals) === 0n} onClick={async () => (await s.cashOutAsset(asset, false, parse(v, x.decimals))) && onClose()}>
          Cash out {v || "0"} {x.symbol}
        </button>
        <button className="btn primary wide" disabled={s.busy || s.accOf(asset) === 0n} onClick={async () => (await s.cashOutAsset(asset, true)) && onClose()}>
          Cash out all
        </button>
      </div>
    </Sheet>
  );
}

function MoveSheet({ kind, onClose }: { kind: "shield" | "withdraw"; onClose(): void }) {
  const s = useSession();
  const [asset, setAsset] = useState<Address>(HYPE);
  const [v, setV] = useState("");
  const [to, setTo] = useState("");
  const x = assetOf(asset);
  const n = parse(v, x.decimals);
  return (
    <Sheet title={kind === "shield" ? "Shield from your wallet" : "Withdraw from your private balance"} onClose={onClose}>
      <AssetPick value={asset} onChange={setAsset} />
      <div className="swap-box">
        <div className="swap-top">
          <span>Amount</span>
          {kind === "withdraw" && (
            <span className="muted small">
              Private balance {amt(s.privOf(asset), x.decimals)} {x.symbol}
            </span>
          )}
        </div>
        <div className="swap-mid">
          <input inputMode="decimal" placeholder="0" value={v} onChange={(e) => setV(e.target.value.replace(",", "."))} />
          <span className="asset">{x.symbol}</span>
        </div>
      </div>
      {kind === "withdraw" && <input className="input" placeholder="0x… address to send to" value={to} onChange={(e) => setTo(e.target.value.trim())} />}
      <p className="muted small">
        {kind === "shield"
          ? "Shielding is the one public step: your wallet is seen putting funds into Cloak's vault, never what you do with them after."
          : "Sent from the vault to any address you choose, with Cloak's 0.5% exit fee. A fresh address keeps it unlinked."}
      </p>
      <button
        className="btn primary wide"
        disabled={s.busy || n === 0n || (kind === "withdraw" && !isAddress(to))}
        onClick={async () => (await (kind === "shield" ? s.shield(asset, n) : s.withdraw(asset, to as Address, n))) && onClose()}
      >
        {kind === "shield" ? "Shield" : "Withdraw"}
      </button>
    </Sheet>
  );
}

function Launches() {
  const s = useSession();
  const [list, setList] = useState<(PrivateLaunch & { claimable: bigint; waiting: bigint })[] | null>(null);
  const load = async () => {
    if (!s.p || !LAUNCHERS.length) return setList([]);
    const ls = await recoverLaunches(publicClient, s.p.core, LAUNCHERS).catch(() => []);
    setList(await Promise.all(ls.map(async (l) => ({ ...l, ...(await feeView(publicClient, l).catch(() => ({ claimable: 0n, waiting: 0n }))) }))));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.p]);
  return (
    <section className="card block">
      <div className="block-head">
        <h3>Your launches</h3>
        <a className="btn small" href="/launch" onClick={nav}>
          <Icon.plus size={14} /> Launch
        </a>
      </div>
      {!LAUNCHERS.length ? (
        <p className="muted">Launches show here once the launcher is deployed.</p>
      ) : list === null ? (
        <div className="skeleton row" />
      ) : list.length === 0 ? (
        <p className="muted">No launches yet. They're found from your keys, so any device shows the same list.</p>
      ) : (
        <div className="rows">
          {list.map((l) => {
            const fa = assetOf(l.feeAsset);
            return (
              <div key={l.token} className="hold">
                <a href={`/token/${l.token}`} onClick={nav} className="grow">
                  <b>{short(l.token)}</b> <span className="muted small">on {l.pad}</span>
                </a>
                <span className="num">
                  {amt(l.claimable + l.waiting, fa.decimals)} {fa.symbol} fees
                </span>
                <button
                  className="btn small primary"
                  disabled={s.busy || l.claimable + l.waiting === 0n}
                  onClick={() =>
                    s.run("Claiming creator fees", async (step) => {
                      const r = await claimFees(s.p!.core, s.p!.priv as never, l, step);
                      await load();
                      return `${amt(r.collected, fa.decimals)} ${fa.symbol} is in your private balance.`;
                    })
                  }
                >
                  Claim
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function Portfolio() {
  const s = useSession();
  const [sheet, setSheet] = useState<"" | "fund" | "cashout" | "shield" | "withdraw">("");
  if (!s.p)
    return (
      <div className="gate card">
        <img src="/cloak-mark-light.svg" className="only-dark" alt="" width={44} height={44} />
        <img src="/cloak-mark.svg" className="only-light" alt="" width={44} height={44} />
        <h1>Your private portfolio</h1>
        <p className="muted">One signature opens your Cloak private account: no transaction, no gas. Balances, trading accounts and launches are found again from your keys on any device.</p>
        <button className="btn primary big" onClick={s.connect} disabled={s.busy}>
          <Icon.lock size={16} /> Go private
        </button>
      </div>
    );
  return (
    <div className="portfolio">
      <h1>Portfolio</h1>
      <div className="pf-grid">
        <section className="card block">
          <div className="block-head">
            <h3>
              <Icon.shield size={16} /> Private balance
            </h3>
            <div className="row-btns">
              <button className="btn small" onClick={() => setSheet("shield")} disabled={s.busy}>
                Shield
              </button>
              <button className="btn small" onClick={() => setSheet("withdraw")} disabled={s.busy}>
                Withdraw
              </button>
            </div>
          </div>
          <div className="bal-grid">
            {ASSETS.map((x) => (
              <div key={x.addr} className="bal">
                <span className="muted small">{x.symbol}</span>
                <b className="num">{s.priv ? amt(s.privOf(x.addr), x.decimals) : "…"}</b>
              </div>
            ))}
          </div>
          <p className="muted small">Held in Cloak's vault. No one can see it, or tie it to your wallet.</p>
        </section>

        <section className="card block">
          <div className="block-head">
            <h3>
              Trading account <span className="pill">{s.active + 1}</span>
            </h3>
            <div className="row-btns">
              <button className="btn small primary" onClick={() => setSheet("fund")} disabled={s.busy || !s.setup}>
                Add funds
              </button>
              <button className="btn small" onClick={() => setSheet("cashout")} disabled={s.busy || !s.setup}>
                Cash out
              </button>
            </div>
          </div>
          {!s.setup && <p className="notice">Private trading opens once the trade router is deployed.</p>}
          <div className="bal-grid">
            {ASSETS.map((x) => (
              <div key={x.addr} className="bal">
                <span className="muted small">{x.symbol}</span>
                <b className="num">{s.acctBal ? amt(s.accOf(x.addr), x.decimals) : "…"}</b>
              </div>
            ))}
          </div>
          {s.tradingAddress && (
            <p className="muted small">
              <a href={`${EXPLORER}/address/${s.tradingAddress}`} target="_blank" rel="noreferrer">
                {short(s.tradingAddress)} <Icon.external size={12} />
              </a>{" "}
              · {s.view?.trades ?? 0} trades. Its trades can be linked to each other, never to your wallet.
            </p>
          )}
          {s.waiting.length > 0 && (
            <div className="notice">
              A cash out is part-way: {s.waiting.map((w) => `${amt(w.amount, assetOf(w.asset).decimals)} ${assetOf(w.asset).symbol}`).join(", ")} is waiting.{" "}
              <button className="btn small" onClick={() => s.finish()} disabled={s.busy}>
                Finish it
              </button>
            </div>
          )}
          {s.suggestNew && (
            <div className="notice">
              This account has made {s.view?.trades} trades. A fresh one starts a new, unlinked history.{" "}
              <button className="btn small primary" onClick={() => (s.startNewAccount(), setSheet("fund"))} disabled={s.busy}>
                Start a new account
              </button>{" "}
              <button className="linkbtn" onClick={s.dismissSuggestion}>
                Not now
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="card block">
        <div className="block-head">
          <h3>Holdings</h3>
          {!s.suggestNew && s.setup && (
            <button className="linkbtn small" onClick={() => (s.startNewAccount(), setSheet("fund"))} disabled={s.busy}>
              Start a new trading account
            </button>
          )}
        </div>
        {s.rows.length === 0 ? (
          <p className="muted">
            Nothing yet.{" "}
            <a href="/" onClick={nav}>
              Find a token to trade
            </a>
            .
          </p>
        ) : (
          <div className="rows">
            {s.rows.map((h) => (
              <div key={h.market.token} className="hold">
                <a href={`/token/${h.market.token}`} onClick={nav} className="grow">
                  <b>{h.market.symbol}</b> <span className="muted small">{!h.known ? "" : h.market.pad === "montra" ? "Montra" : "Ascend"}</span>
                </a>
                <span className="num">{amt(h.tokens, h.market.decimals)}</span>
                <span className="num muted">
                  ≈ {amt(h.worth, h.market.payDecimals)} {h.market.paySymbol}
                </span>
                <button className="btn small" disabled={s.busy || !h.known} onClick={() => s.sell(h, 10_000, 500)}>
                  Sell all
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {s.older.length > 0 && (
        <section className="card block">
          <div className="block-head">
            <h3>Older trading accounts</h3>
          </div>
          <p className="muted small">Sell what they hold and cash them out to your private balance, never into the new account: that would link the two.</p>
          <div className="rows">
            {s.older.map((a) => (
              <div key={a.index} className="hold col">
                <div className="hold">
                  <b className="grow">Account {a.index + 1}</b>
                  {a.waiting.length > 0 && (
                    <button className="btn small" onClick={() => s.finish(a.index)} disabled={s.busy}>
                      Finish cash out
                    </button>
                  )}
                  <button className="btn small primary" onClick={() => s.cashOutAccount(a)} disabled={s.busy}>
                    Cash out all
                  </button>
                </div>
                {a.holdings.map((h) => (
                  <div key={h.market.token} className="hold sub">
                    <span className="grow">{h.market.symbol}</span>
                    <span className="num">{amt(h.tokens, h.market.decimals)}</span>
                    <button className="btn small" onClick={() => s.sell(h, 10_000, 500, a.index)} disabled={s.busy || !h.known}>
                      Sell
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      <Launches />

      {sheet === "fund" && <FundSheet onClose={() => setSheet("")} />}
      {sheet === "cashout" && <CashOutSheet onClose={() => setSheet("")} />}
      {(sheet === "shield" || sheet === "withdraw") && <MoveSheet kind={sheet} onClose={() => setSheet("")} />}
    </div>
  );
}
