/**
 * One session for every screen: the connected wallet, the private account it opens (one signature, no gas), the
 * private balance, and the trading account with its holdings. The trading logic is the trade package's
 * (docs/SPEC-TRADE.md); this only holds its state and runs one action at a time, with its progress shown.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { parseEther, type Address, type WalletClient } from "viem";
import {
  HYPE, KNTQ, NeedsFunds, PAY_ASSETS, TRADE_ROUTER, USDC, balanceOf, balancesOf, cashOut, finishCashOut, fundTradingAccount, planFunding,
  recoverTradingAll, sellPrivately, suggestNewAccount, tradingAccount, worthOf,
  type AccountView, type Balances, type FundingPlan, type Holding, type TradeAccount, type TradeSetup, type Waiting,
} from "@cloak-launchpad/trade";
import { KEEPER_URL, RELAY_URL, connectWallet, publicClient, visible } from "../wallet";
import { unlockPrivate, type Private } from "../privacy";
import { amt, lc, msg } from "./fmt";

export const ROUTER = (import.meta.env.VITE_TRADE_ROUTER as Address | undefined) ?? TRADE_ROUTER;
export const ASSETS: { addr: Address; symbol: string; decimals: number }[] = [
  { addr: HYPE, symbol: "HYPE", decimals: 18 },
  { addr: KNTQ, symbol: "KNTQ", decimals: 18 },
  { addr: USDC, symbol: "USDC", decimals: 6 },
];
export const assetOf = (a: Address) => ASSETS.find((x) => lc(x.addr) === lc(a)) ?? ASSETS[0];

export type Row = Holding & { worth: bigint };

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
const seenKey = (w: string) => `clp.trade.account.seen.v1.${lc(w)}`;
const dismissKey = (w: string, i: number) => `clp.trade.newaccount.dismissed.v1.${lc(w)}.${i}`;

export interface Session {
  wallet: WalletClient | null;
  p: Private | null;
  busy: boolean;
  status: string;
  error: string;
  clearNote(): void;
  connect(): Promise<void>;
  disconnect(): void;
  /** Runs one action: busy while it runs, its steps in `status`, its failure in `error`; then refreshes. */
  run(label: string, f: (step: (s: string) => void) => Promise<string | void>): Promise<boolean>;
  /** Private balance per asset (lower-case address), null until read. */
  priv: Record<string, bigint> | null;
  privOf(a: Address): bigint;
  // trading
  acct: TradeAccount | null;
  setup: TradeSetup | null;
  active: number;
  tradingAddress: Address | null;
  acctBal: Balances | null;
  accOf(a: Address): bigint;
  rows: Row[];
  waiting: Waiting[];
  accounts: AccountView[];
  view: AccountView | undefined;
  older: AccountView[];
  nextIdx: number;
  suggestNew: boolean;
  dismissSuggestion(): void;
  firstVisit: boolean;
  okFirstVisit(): void;
  /** A shortfall a buy hit (the trading balance is short of `short`). */
  shortfall: NeedsFunds | null;
  setShortfall(n: NeedsFunds | null): void;
  refresh(): Promise<void>;
  // actions
  plan(a: Address, want: bigint): Promise<FundingPlan | null>;
  fund(pl: FundingPlan): Promise<boolean>;
  cashOutAsset(a: Address, all: boolean, amount?: bigint): Promise<boolean>;
  finish(index?: number): Promise<boolean>;
  sell(h: Holding, shareBps: number, slippageBps: number, index?: number): Promise<boolean>;
  cashOutAccount(a: AccountView): Promise<boolean>;
  startNewAccount(): void;
  shield(a: Address, amount: bigint): Promise<boolean>;
  withdraw(a: Address, to: Address, amount: bigint): Promise<boolean>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<WalletClient | null>(null);
  const [p, setP] = useState<Private | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [priv, setPriv] = useState<Record<string, bigint> | null>(null);
  const [acctBal, setAcctBal] = useState<Balances | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [current, setCurrent] = useState(0);
  const [nextIdx, setNextIdx] = useState(0);
  const [fresh, setFresh] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [shortfall, setShortfall] = useState<NeedsFunds | null>(null);
  const [firstVisit, setFirstVisit] = useState(false);
  const [hintTick, setHintTick] = useState(0);

  const acct = p ? (p.priv as unknown as TradeAccount) : null;
  const active = fresh ?? current;
  const setup = useMemo<TradeSetup | null>(() => (p && ROUTER ? { router: ROUTER, owner: p.address as Address, index: active } : null), [p, active]);
  const ta = useMemo(() => (acct ? tradingAccount(acct, active) : null), [acct, active]);
  const view = accounts.find((a) => a.index === active);
  const older = accounts.filter((a) => a.index !== active && !a.empty);

  const readBalances = useCallback(async () => {
    if (!p || !visible()) return;
    try {
      await p.core.sync();
      setPriv(Object.fromEntries(PAY_ASSETS.map((a) => [lc(a), p.core.ownNotes(a).reduce((s, n) => s + n.amount, 0n)])));
      if (ta) setAcctBal(await balancesOf(publicClient, ta.address));
    } catch (e) {
      console.warn("balance:", e);
    }
  }, [p, ta]);

  // every trading account, its holdings and any unfinished cash-out, always from the chain (a new device sees the same)
  const findAll = useCallback(async () => {
    if (!acct || !setup) return;
    const r = await recoverTradingAll(acct, setup);
    setCurrent(r.current);
    setNextIdx(r.next);
    setAccounts(r.accounts);
    setFresh((f) => (f !== null && f <= r.current ? null : f));
    const mine = r.accounts.find((a) => a.index === (fresh ?? r.current));
    setAcctBal(mine?.balances ?? null);
    setWaiting(mine?.waiting ?? []);
    setRows(await Promise.all((mine?.holdings ?? []).map(async (h) => ({ ...h, worth: await worthOf(publicClient, h) }))));
  }, [acct, setup, fresh]);

  const refresh = useCallback(async () => {
    await readBalances();
    await findAll().catch((e) => console.warn("holdings:", e));
  }, [readBalances, findAll]);

  useEffect(() => {
    readBalances();
    const t = setInterval(readBalances, 30_000);
    return () => clearInterval(t);
  }, [readBalances]);
  useEffect(() => {
    findAll().catch((e) => console.warn("holdings:", e));
  }, [findAll]);

  const run: Session["run"] = async (label, f) => {
    setBusy(true);
    setError("");
    setStatus(label);
    try {
      const done = await f(setStatus);
      setStatus(done ?? "");
      await refresh();
      return true;
    } catch (e) {
      if (e instanceof NeedsFunds) setShortfall(e);
      setError(msg(e));
      setStatus("");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    await run("Connecting your wallet", async (step) => {
      const w = wallet ?? (await connectWallet());
      setWallet(w);
      step("Sign once to open your private account. No transaction, no gas.");
      // funding, cash-outs and launches go through our keeper when it's set, else Cloak's relay
      const u = await unlockPrivate(w, KEEPER_URL ?? RELAY_URL);
      setP(u);
      if (store.get(seenKey(u.address)) !== "1") setFirstVisit(true);
    });
  };
  const disconnect = () => {
    setP(null);
    setWallet(null);
    setPriv(null);
    setAcctBal(null);
    setRows([]);
    setWaiting([]);
    setAccounts([]);
    setFresh(null);
    setCurrent(0);
    setShortfall(null);
  };

  const dismissed = p ? Number(store.get(dismissKey(p.address, active)) ?? "0") || 0 : 0;
  void hintTick;
  const suggestNew = !!view && suggestNewAccount(view.trades, dismissed) && fresh === null;

  const value: Session = {
    wallet, p, busy, status, error,
    clearNote: () => (setStatus(""), setError("")),
    connect, disconnect, run,
    priv,
    privOf: (a) => priv?.[lc(a)] ?? 0n,
    acct, setup, active,
    tradingAddress: ta?.address ?? null,
    acctBal,
    accOf: (a) => (acctBal ? balanceOf(acctBal, a) : 0n),
    rows, waiting, accounts, view, older, nextIdx,
    suggestNew,
    dismissSuggestion: () => {
      if (p) store.set(dismissKey(p.address, active), String(view?.trades ?? 0));
      setHintTick((n) => n + 1);
    },
    firstVisit,
    okFirstVisit: () => {
      if (p) store.set(seenKey(p.address), "1");
      setFirstVisit(false);
    },
    shortfall, setShortfall,
    refresh,
    plan: async (a, want) => {
      let out: FundingPlan | null = null;
      await run("Working out the pieces", async () => {
        out = await planFunding(acct!, a, want, active);
      });
      return out;
    },
    fund: (pl) =>
      run(`Adding ${assetOf(pl.asset).symbol}`, async (step) => {
        await fundTradingAccount(acct!, pl, {}, step);
        setShortfall(null);
        return "Added. Your trading balance is ready.";
      }),
    cashOutAsset: (a, all, amount) =>
      run(`Cashing out ${assetOf(a).symbol}`, async (step) => {
        const x = assetOf(a);
        const r = await cashOut(acct!, a, all ? { all: true, index: active } : { amount: amount ?? 0n, index: active }, step);
        return `${amt(r.sent, x.decimals)} ${x.symbol} is back in your private balance.`;
      }),
    finish: (index = active) =>
      run("Finishing the cash out", async (step) => {
        const left = await finishCashOut(acct!, index, step);
        return left.length ? "Part of it is still waiting. Try again in a little while." : "Done. It's in your private balance.";
      }),
    sell: (h, shareBps, slippageBps, index = active) =>
      run(`Selling ${h.market.symbol}`, async (step) => {
        const r = await sellPrivately(acct!, { ...setup!, index }, h.market, { shareBps, slippageBps }, step);
        return `Sold for ${amt(r.got, h.market.payDecimals)} ${h.market.paySymbol}. It's in your trading balance.`;
      }),
    cashOutAccount: (a) =>
      run(`Cashing out account ${a.index + 1}`, async (step) => {
        for (const x of ASSETS.filter((x) => x.addr !== HYPE)) if (balanceOf(a.balances, x.addr) > 0n) await cashOut(acct!, x.addr, { all: true, index: a.index }, step);
        if (a.balances.hype > parseEther("0.0005")) await cashOut(acct!, HYPE, { all: true, index: a.index }, step);
        return `Account ${a.index + 1} is cashed out to your private balance.`;
      }),
    startNewAccount: () => {
      setFresh(nextIdx);
      setAcctBal(null);
      setRows([]);
      setWaiting([]);
      setStatus(`Account ${nextIdx + 1} is ready. It starts once you add funds.`);
    },
    shield: (a, amount) =>
      run(`Shielding ${assetOf(a).symbol}`, async (step) => {
        await p!.core.shield(wallet!, a, amount, step);
        return "Shielded. It's in your private balance.";
      }),
    withdraw: (a, to, amount) =>
      run(`Withdrawing ${assetOf(a).symbol}`, async (step) => {
        await p!.core.withdraw(a, to, amount, step);
        return "Withdrawn.";
      }),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
