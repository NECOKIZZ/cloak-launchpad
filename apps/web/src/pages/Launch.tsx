/**
 * Launch a token privately: pick the launchpad, describe the token, set its terms; one private note pays the whole
 * launch through our launcher (launchFromNote), sent by our keeper. The wallet never appears; the creator fees come
 * back into the private balance.
 */
import { useEffect, useMemo, useState } from "react";
import { formatEther, isAddress, parseEther, type Address, type Hex } from "viem";
import { HYPE } from "@cloak-launchpad/trade";
import { launchRows, type LaunchRow } from "@cloak-launchpad/montra";
import { ASCEND, LAUNCHERS, LaunchRefunded, ascendLaunch, launchFromNote, montraLaunch, nextLaunchIndex, noteLaunchCost, type PadLaunch } from "@cloak-launchpad/launch";
import { KEEPER_URL, publicClient } from "../wallet";
import { useSession } from "../lib/session";
import { amt, lc, num } from "../lib/fmt";
import { go } from "../lib/route";
import { ImagePicker, uploadImage, uploadMetadata, useHypeUsd, type PickedImage } from "../lib/tokenui";
import { Icon } from "../components/icons";
import { PadLogo, PadTag, TokenMark } from "../components/Pad";

type PadId = "montra" | "ascend";
const PADS: { id: PadId | "kalos"; name: string; line: string; soon?: boolean }[] = [
  { id: "montra", name: "Montra", line: "HYPE, KNTQ or USDC pairing. Image, description and links on chain." },
  { id: "ascend", name: "Ascend", line: "HYPE or USDC pairing. All supply in locked liquidity; creator fee 1% to 10%." },
  { id: "kalos", name: "Kalos", line: "Coming once its pad is added to the launcher.", soon: true },
];
const LAUNCHER = LAUNCHERS[0];
const pctOf = (pips: number) => `${(pips / 10_000).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
const keep = (k: number, data: unknown) => {
  try {
    localStorage.setItem(`clp.launch.prepared.v1.${k}`, JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  } catch {}
};

async function keeperTipTo(): Promise<Address | null> {
  if (!KEEPER_URL) return null;
  const r = await fetch(`${KEEPER_URL}/health`).catch(() => null);
  const j = r?.ok ? ((await r.json()) as { tipTo?: Address }) : null;
  return j?.tipTo && isAddress(j.tipTo) ? j.tipTo : null;
}
const keeperSend = async (c: { to: Address; data: Hex }): Promise<Hex> => {
  const r = await fetch(`${KEEPER_URL}/gloam/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) });
  const j = (await r.json().catch(() => ({}))) as { txHash?: Hex; error?: string };
  if (!r.ok || !j.txHash) throw new Error(j.error ?? `The keeper answered ${r.status}.`);
  return j.txHash;
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-top">
        <span>{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function LaunchPage() {
  const s = useSession();
  const hypeUsd = useHypeUsd();
  const [pad, setPad] = useState<PadId>("montra");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [desc, setDesc] = useState("");
  const [site, setSite] = useState("");
  const [x, setX] = useState("");
  const [tg, setTg] = useState("");
  const [image, setImage] = useState<PickedImage>({ kind: "none" });
  const [rows, setRows] = useState<LaunchRow[] | null>(null);
  const [rowsErr, setRowsErr] = useState("");
  const [quote, setQuote] = useState<string>(HYPE);
  const [rowId, setRowId] = useState<string>("");
  const [holders, setHolders] = useState(0);
  const [ascPair, setAscPair] = useState<"HYPE" | "USDC">("HYPE");
  const [ascFee, setAscFee] = useState(ASCEND.fee);
  const [devBuy, setDevBuy] = useState("");
  const [buyTo, setBuyTo] = useState("");
  const [cost, setCost] = useState<Awaited<ReturnType<typeof noteLaunchCost>> | null>(null);
  const [costErr, setCostErr] = useState("");

  useEffect(() => {
    launchRows(publicClient)
      .then((r) => setRows(r))
      .catch((e) => (console.warn(e), setRows([]), setRowsErr("Montra's terms couldn't be read. Try again in a moment.")));
  }, []);
  const quotes = useMemo(() => [...new Map((rows ?? []).map((r) => [lc(r.quote), r.quoteSymbol])).entries()], [rows]);
  const tiers = useMemo(() => (rows ?? []).filter((r) => lc(r.quote) === lc(quote)), [rows, quote]);
  const row = tiers.find((r) => String(r.id) === rowId) ?? tiers[0];

  const hypePair = pad === "montra" ? lc(quote) === lc(HYPE) : ascPair === "HYPE";
  let dev = 0n;
  try {
    dev = hypePair && devBuy ? parseEther(devBuy) : 0n;
  } catch {}
  const nameOk = name.trim().length >= 2 && name.trim().length <= 32;
  const symOk = /^[A-Z0-9]{2,10}$/.test(symbol);
  const buyToOk = !buyTo || isAddress(buyTo);

  const build = async (metadataURI?: string, logo?: string): Promise<PadLaunch> =>
    pad === "montra"
      ? montraLaunch(publicClient, {
          name: name.trim(),
          symbol,
          metadataURI,
          logo,
          description: desc.trim(),
          socials: { website: site.trim(), twitter: x.trim(), telegram: tg.trim() },
          choice: row!.choice,
          devBuy: dev,
          split: { creator: 10_000 - holders, holders },
        })
      : ascendLaunch({ name: name.trim(), symbol, pairing: ascPair, devBuy: dev, fee: ascFee });

  // what it costs, read again as the choices change
  useEffect(() => {
    setCost(null);
    setCostErr("");
    if (pad === "montra" && !row) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const l = await build();
        const c = await noteLaunchCost(publicClient, l);
        if (live) setCost(c);
      } catch (e) {
        if (live) setCostErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pad, row?.id, dev, ascPair, ascFee]);

  const privHype = s.privOf(HYPE);
  const enough = !!cost && privHype >= cost.note;
  const blocked = !LAUNCHER ? "The launcher goes live once it's deployed." : !KEEPER_URL ? "Launching needs our keeper, which isn't set up for this site yet." : "";
  const ready = nameOk && symOk && buyToOk && !!cost && (pad === "ascend" || !!row) && image.kind !== "bad" && image.kind !== "checking";

  const launch = () =>
    s.run("Preparing your launch", async (step) => {
      const tipTo = await keeperTipTo();
      if (!tipTo) throw new Error("Our keeper didn't answer. Try again in a moment.");
      let metadataURI: string | undefined;
      let logo: string | undefined;
      if (pad === "montra") {
        if (image.kind === "file") {
          step("Storing the image on Montra");
          logo = await uploadImage(image.file);
        } else if (image.kind === "link") logo = image.uri;
        step("Storing the token's details on Montra");
        metadataURI = await uploadMetadata({ name: name.trim(), symbol, description: desc.trim(), image: logo ?? "", website: site.trim(), twitter: x.trim(), telegram: tg.trim(), discord: "" });
      }
      const l = await build(metadataURI, logo);
      const k = await nextLaunchIndex(publicClient, s.p!.core, LAUNCHERS);
      try {
        const r = await launchFromNote(s.p!.core, s.p!.priv as never, LAUNCHER, l, k, { tipTo, buyTo: (buyTo || undefined) as Address | undefined, send: keeperSend, onPrepared: (p) => keep(k, p) }, step);
        go(`/token/${r.token}`);
        return `${symbol} is live on ${l.pad}. Its creator fees come back to your private balance.`;
      } catch (e) {
        if (e instanceof LaunchRefunded) throw new Error(e.message);
        throw e;
      }
    });

  const tipUsd = (v: bigint) => (hypeUsd ? ` ($${num(Number(formatEther(v)) * hypeUsd)})` : "");

  return (
    <div className="launch">
      <div className="launch-form">
        <h1>Launch a token</h1>
        <p className="muted lede">Paid from your private balance in one transaction. Your wallet never touches the launch, and the creator fees come back to you privately.</p>

        <section className="card block">
          <h3>Launch on</h3>
          <div className="pad-grid">
            {PADS.map((p) => (
              <button key={p.id} className={`pad-card${pad === p.id ? " on" : ""}`} disabled={p.soon} onClick={() => !p.soon && setPad(p.id as PadId)}>
                <PadLogo pad={p.id} size={36} />
                <b>
                  {p.name}
                  {p.soon && <span className="muted small"> · coming</span>}
                </b>
                <span className="muted small">{p.line}</span>
                {pad === p.id && (
                  <span className="tick">
                    <Icon.check size={14} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>

        <section className="card block">
          <h3>Your token</h3>
          {pad === "montra" ? (
            <ImagePicker value={image} onChange={setImage} symbol={symbol} disabled={s.busy} />
          ) : (
            <p className="muted small">Ascend's launch carries the name and ticker on chain; it has no place for an image or description.</p>
          )}
          <div className="row2">
            <Field label="Name" hint="2–32 characters">
              <input className="input" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} placeholder="Cloak Cat" />
            </Field>
            <Field label="Ticker" hint="2–10 letters or digits">
              <input className="input" value={symbol} maxLength={10} onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="CCAT" />
            </Field>
          </div>
          {pad === "montra" && (
            <>
              <Field label="Description" hint="Optional">
                <textarea className="input" rows={3} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What it is, in one breath." />
              </Field>
              <div className="row3">
                <Field label="Website" hint="Optional">
                  <input className="input" value={site} onChange={(e) => setSite(e.target.value)} placeholder="yourcoin.xyz" />
                </Field>
                <Field label="X" hint="Optional">
                  <input className="input" value={x} onChange={(e) => setX(e.target.value)} placeholder="@yourcoin" />
                </Field>
                <Field label="Telegram" hint="Optional">
                  <input className="input" value={tg} onChange={(e) => setTg(e.target.value)} placeholder="t.me/yourcoin" />
                </Field>
              </div>
            </>
          )}
        </section>

        <section className="card block">
          <h3>Pairing and fees</h3>
          {pad === "montra" ? (
            rows === null ? (
              <div className="skeleton row" />
            ) : rowsErr ? (
              <p className="err">{rowsErr}</p>
            ) : (
              <>
                <Field label="Pairs with">
                  <div className="seg">
                    {quotes.map(([q, sym]) => (
                      <button key={q} className={lc(quote) === q ? "on" : ""} onClick={() => (setQuote(q), setRowId(""))}>
                        {sym}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Trading fee and anti-snipe window" hint="Set by Montra's terms">
                  <div className="seg wrap">
                    {tiers.map((r) => (
                      <button key={String(r.id)} className={row?.id === r.id ? "on" : ""} onClick={() => setRowId(String(r.id))}>
                        {pctOf(r.totalFeePips)}
                        {r.earlyBuyFeeWindow ? ` · ${r.earlyBuyFeeWindow}s window` : ""}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Where the creator fee goes">
                  <div className="seg">
                    {[0, 5000, 10_000].map((h) => (
                      <button key={h} className={holders === h ? "on" : ""} onClick={() => setHolders(h)}>
                        {h === 0 ? "All to me" : h === 10_000 ? "All to holders" : "Half to holders"}
                      </button>
                    ))}
                  </div>
                  <div className="split">
                    <span style={{ width: `${(10_000 - holders) / 100}%` }} />
                  </div>
                  <span className="muted small">
                    You {(10_000 - holders) / 100}% · Holders {holders / 100}%
                  </span>
                </Field>
              </>
            )
          ) : (
            <>
              <Field label="Pairs with">
                <div className="seg">
                  {(["HYPE", "USDC"] as const).map((q) => (
                    <button key={q} className={ascPair === q ? "on" : ""} onClick={() => setAscPair(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={`Creator fee · ${pctOf(ascFee)}`} hint="On buys and sells, fixed at launch">
                <div className="seg">
                  {[10_000, 20_000, 30_000, 50_000, 100_000].map((f) => (
                    <button key={f} className={ascFee === f ? "on" : ""} onClick={() => setAscFee(f)}>
                      {pctOf(f)}
                    </button>
                  ))}
                </div>
                <span className="muted small">Ascend's own share is inside it; the rest comes to your private balance.</span>
              </Field>
            </>
          )}
        </section>

        <section className="card block">
          <h3>First buy</h3>
          {hypePair ? (
            <>
              <Field label="Buy your own token at launch, before anyone else" hint="Optional">
                <div className="swap-mid input-like">
                  <input inputMode="decimal" placeholder="0" value={devBuy} onChange={(e) => setDevBuy(e.target.value.replace(",", "."))} />
                  <span className="asset">HYPE</span>
                </div>
              </Field>
              <div className="quick">
                {["0.1", "0.25", "0.5", "1"].map((c) => (
                  <button key={c} onClick={() => setDevBuy(c)}>
                    {c} HYPE
                  </button>
                ))}
              </div>
              <Field label="Send the first buy to" hint="Optional">
                <input className="input" value={buyTo} onChange={(e) => setBuyTo(e.target.value.trim())} placeholder="0x… (left empty, it stays with the launch's own address)" />
              </Field>
              {!buyToOk && <p className="err small">That isn't an address.</p>}
            </>
          ) : (
            <p className="muted small">A first buy at launch needs a HYPE pairing. Buy it privately from the token's page right after the launch instead.</p>
          )}
        </section>
      </div>

      <aside className="launch-side">
        <div className="card summary">
          <div className="sum-tok">
            <TokenMark pad={pad} symbol={symbol || "?"} src={image.kind === "file" || image.kind === "link" ? image.preview : ""} size={52} />
            <div>
              <b>{name.trim() || "Your token"}</b>
              <div className="tags small">
                <span className="muted">${symbol || "TICKER"}</span>
                <PadTag pad={pad} />
              </div>
            </div>
          </div>
          <div className="kv-list">
            <div className="kv">
              <span>Cloak fee</span>
              <span className="up">Free</span>
            </div>
            <div className="kv">
              <span>{pad === "montra" ? "Montra launch fee" : "Ascend launch fee"}</span>
              <span>{cost ? (cost.value - dev === 0n ? "Free" : `${amt(cost.value - dev, 18)} HYPE`) : "…"}</span>
            </div>
            <div className="kv">
              <span>Trading fee</span>
              <span>{pad === "montra" ? (row ? pctOf(row.totalFeePips) : "…") : `${pctOf(ascFee)} each way`}</span>
            </div>
            {dev > 0n && (
              <div className="kv">
                <span>First buy</span>
                <span>{amt(dev, 18)} HYPE</span>
              </div>
            )}
            <div className="kv">
              <span title="Gas our keeper pays to send it, and gas kept for claiming your fees later">Gas (keeper and fee claims)</span>
              <span>{cost ? `${amt(cost.tip + cost.gas, 18, 5)} HYPE` : "…"}</span>
            </div>
            <div className="kv total">
              <span>You pay, privately</span>
              <span>{cost ? `${amt(cost.note, 18, 5)} HYPE${tipUsd(cost.note)}` : "…"}</span>
            </div>
            {s.p && (
              <div className="kv muted">
                <span>Your private balance</span>
                <span>{amt(privHype, 18)} HYPE</span>
              </div>
            )}
          </div>
          {costErr && <p className="err small">{costErr}</p>}
          {!s.p ? (
            <button className="btn primary wide big" onClick={s.connect} disabled={s.busy}>
              <Icon.lock size={16} /> Go private to launch
            </button>
          ) : blocked ? (
            <button className="btn primary wide big" disabled>
              {blocked}
            </button>
          ) : !enough && cost ? (
            <button className="btn primary wide big" onClick={() => go("/portfolio")}>
              Shield {amt(cost.note - privHype, 18, 4)} more HYPE first
            </button>
          ) : (
            <button className="btn primary wide big" onClick={launch} disabled={s.busy || !ready}>
              {s.busy ? "Launching…" : "Launch privately"}
            </button>
          )}
          <ul className="ticks small">
            <li>One private note pays it all, straight from Cloak's vault. Your wallet never shows.</li>
            <li>{pad === "montra" ? "Montra lists it like any launch, carrying Cloak's builder tag." : "Ascend lists it like any launch."}</li>
            <li>If it doesn't go through, your HYPE comes back to your private balance.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
