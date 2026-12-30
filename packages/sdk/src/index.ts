/**
 * Cloakpad for aggregators. Three ways in, smallest first:
 *
 * 1. `tradeLink`: send your users to Cloakpad's token page. Nothing else to run.
 * 2. `privateSupport` / `privateSupportMany`: mark the tokens in your lists that can be traded privately (read-only
 *    calls, no wallet).
 * 3. `connect`: private trading inside your own app. One signature opens the user's private account (no transaction,
 *    no gas); buys and sales are sent from a trading account derived from it, so the user's wallet never appears.
 *
 * It wraps `@cloak-launchpad/trade` and changes nothing in it: the same accounts, the same router, the same recovery.
 * A user who trades through your app sees the same balances and holdings on Cloakpad, and the other way round.
 * Launching is not here: it lives in `@cloak-launchpad/launch`, which stays separate from trading.
 */
import { GloamPrivate, gloamRelaySubmitter, fromJson, toJson } from "@cloakely/sdk";
import { getAddress, type Address, type PublicClient, type WalletClient } from "viem";
import { PRIVACY, deriveNotes, privacyUnlockConfig, recoverNotes, vaultTakes, type Status } from "@cloak-launchpad/base";
import {
  HYPE, NeedsFunds, PAY_ASSETS, PAY_META, TRADE_ROUTER, balancesOf, buyPrivately, cashOut, findAccounts, findMarket, fundTradingAccount, lc, planFunding,
  quote as quoteMarket, recoverTradingAll, sellPrivately, tradingAccount,
  type AccountView, type Balances, type FundingPlan, type Market, type TradeAccount, type TradeSetup,
} from "@cloak-launchpad/trade";

export { HYPE, NeedsFunds, PAY_ASSETS, TRADE_ROUTER };
export type { AccountView, Balances, FundingPlan, Market, Status };

/** Elysium mainnet. */
export const CHAIN_ID = 99901;
/** Cloak's relay: sends the user's private calls (shielded spends) so no wallet pays their gas. Any Cloak-compatible relay works. */
export const CLOAK_RELAY = "https://cloak-mainnet-keeper.onrender.com";

/** Any letter case in, a checksummed address out (aggregators' lists mix cases). Throws on something that isn't one. */
const addr = (a: string): Address => getAddress(lc(a));

// ── 1. links ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The token's page on a Cloakpad site, e.g. tradeLink("https://<cloakpad site>", token). */
export function tradeLink(site: string, token: Address): string {
  return `${site.replace(/\/+$/, "")}/token/${lc(addr(token))}`;
}

// ── 2. which tokens trade privately ──────────────────────────────────────────────────────────────────────────────

export interface Support {
  token: Address;
  /** True when a private buy and sale can go through now. */
  private: boolean;
  pad?: "montra" | "ascend";
  /** What it's bought with and sold for: HYPE (address zero), KNTQ or USDC. */
  pay?: Address;
  paySymbol?: string;
  /** Why not, in plain words, when `private` is false. */
  reason?: string;
}

/**
 * Whether a token can be traded privately right now: its launchpad is one Cloakpad trades (Montra or Ascend), it's
 * paired with an asset the private vault holds (HYPE, KNTQ or USDC), the vault takes that asset back, and the router
 * is deployed. Read-only.
 */
export async function privateSupport(pub: PublicClient, token: Address): Promise<Support> {
  let m: Market;
  try {
    token = addr(token);
  } catch {
    return { token, private: false, reason: "Not an address." };
  }
  try {
    m = await findMarket(pub, token);
  } catch {
    return { token, private: false, reason: "Not a Montra or Ascend token." };
  }
  const base = { token, pad: m.pad === "unknown" ? undefined : m.pad, pay: m.pay, paySymbol: m.paySymbol };
  if (!PAY_ASSETS.some((a) => lc(a) === lc(m.pay))) return { ...base, private: false, reason: `Paired with ${m.paySymbol}, which the private vault doesn't hold.` };
  if (!(await vaultTakes(pub, m.pay))) return { ...base, private: false, reason: `The private vault doesn't take ${m.paySymbol} back right now.` };
  if (!TRADE_ROUTER) return { ...base, private: false, reason: "Private trading opens once Cloakpad's router is deployed." };
  return { ...base, private: true };
}

/** privateSupport for a list, a few at a time. Results come back in the same order. */
export async function privateSupportMany(pub: PublicClient, tokens: Address[], o: { concurrency?: number } = {}): Promise<Support[]> {
  const out: Support[] = new Array(tokens.length);
  let next = 0;
  const worker = async () => {
    while (next < tokens.length) {
      const i = next++;
      out[i] = await privateSupport(pub, tokens[i]).catch(() => ({ token: tokens[i], private: false, reason: "Couldn't be read right now." }));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? 6, tokens.length)) }, worker));
  return out;
}

// ── 3. private trading in your app ───────────────────────────────────────────────────────────────────────────────

/** Where the private account keeps its records between visits (localStorage fits). In memory if none is given. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

export interface ConnectOptions {
  /** The user's wallet. It signs once to open the private account; it never sends a transaction here. */
  wallet: WalletClient;
  /** A client for Elysium (chain 99901). */
  publicClient: PublicClient;
  /** The relay that sends private calls. Cloak's by default. */
  relay?: string;
  storage?: KeyValueStore;
  /** Which trading account to use; the current one (findAccounts) by default. */
  index?: number;
}

export interface Cloakpad {
  /** The connected wallet (lower case). It never appears on chain in what this client sends. */
  owner: Address;
  /** The trading account trades are sent from: a fresh address derived from the private account. */
  tradingAddress: Address;
  index: number;
  /** The private balance per pay asset (lower-case address). */
  privateBalance(): Promise<Record<string, bigint>>;
  /** What the trading account holds of HYPE, KNTQ and USDC. */
  tradingBalance(): Promise<Balances>;
  /** Expected output: buy spends `amount` of the pairing, sell spends `amount` of the token. */
  quote(token: Address, side: "buy" | "sell", amount: bigint): Promise<bigint>;
  /** How to move `amount` of a pay asset from the private balance into the trading account (in standard pieces). */
  planFunding(asset: Address, amount: bigint): Promise<FundingPlan>;
  fund(plan: FundingPlan, onStatus?: Status): Promise<{ sent: number }>;
  /** Throws NeedsFunds (asset, amount) when the trading account is short: plan and fund, then buy again. */
  buy(token: Address, p: { amount: bigint; slippageBps?: number; to?: Address }, onStatus?: Status): Promise<{ got: bigint; txs: `0x${string}`[] }>;
  /** shareBps: 10,000 sells the whole holding. */
  sell(token: Address, p?: { shareBps?: number; slippageBps?: number; to?: Address }, onStatus?: Status): Promise<{ sold: bigint; got: bigint; txs: `0x${string}`[] }>;
  /** Move HYPE, KNTQ or USDC from the trading account back into the private balance. */
  cashOut(asset: Address, p?: { amount?: bigint; all?: boolean }, onStatus?: Status): Promise<{ sent: bigint }>;
  /** Every trading account with its balances and holdings, from the chain alone (works on any device). */
  accounts(): Promise<{ current: number; accounts: AccountView[] }>;
}

/** Open the user's private account and return a trading client. One signature, no gas. */
export async function connect(o: ConnectOptions): Promise<Cloakpad> {
  if (!TRADE_ROUTER) throw new Error("Private trading opens once Cloakpad's router is deployed.");
  const router = TRADE_ROUTER;
  const pub = o.publicClient;
  const owner = lc(o.wallet.account!.address) as Address;
  const store = o.storage ?? memoryStore();
  const recs = `cloakpad.records.v1.${CHAIN_ID}.${owner}`;
  const priv = await GloamPrivate.unlock(o.wallet, {
    publicClient: pub,
    chainId: CHAIN_ID,
    ...privacyUnlockConfig(),
    submit: gloamRelaySubmitter(o.relay ?? CLOAK_RELAY),
    logChunk: 5_000_000n,
    pendingStore: (vault: string) => {
      const k = `cloakpad.notes.v1.${CHAIN_ID}.${owner}.${vault.toLowerCase()}`;
      return { load: () => store.getItem(k), save: (v: string) => store.setItem(k, v) };
    },
    records: {
      load: () => {
        const s = store.getItem(recs);
        return s ? (fromJson(s) as never) : [];
      },
      save: (r: unknown) => store.setItem(recs, toJson(r as never)),
    },
  });
  const acct = priv as unknown as TradeAccount;
  deriveNotes(acct);
  void recoverNotes(acct).catch(() => 0);
  const index = o.index ?? (await findAccounts(acct)).current;
  const setup: TradeSetup = { router, owner, index };
  const ta = tradingAccount(acct, index);
  const core = acct.cores.find((c) => lc(c.config.pool) === lc(PRIVACY.gloamVault)) ?? acct.cores[0];
  const marketOf = (t: Address) => findMarket(pub, addr(t));

  return {
    owner,
    tradingAddress: ta.address,
    index,
    async privateBalance() {
      await core.sync();
      return Object.fromEntries(PAY_ASSETS.map((a) => [lc(a), core.ownNotes(a).reduce((s: bigint, n: { amount: bigint }) => s + n.amount, 0n)]));
    },
    tradingBalance: () => balancesOf(pub, ta.address),
    async quote(token, side, amount) {
      return quoteMarket(pub, router, await marketOf(token), side, amount);
    },
    planFunding: (asset, amount) => planFunding(acct, asset, amount, index),
    fund: (plan, onStatus) => fundTradingAccount(acct, plan, {}, onStatus),
    async buy(token, p, onStatus) {
      return buyPrivately(acct, setup, await marketOf(token), p, onStatus);
    },
    async sell(token, p = {}, onStatus) {
      return sellPrivately(acct, setup, await marketOf(token), p, onStatus);
    },
    async cashOut(asset, p = {}, onStatus) {
      const r = await cashOut(acct, asset, { ...p, index }, onStatus);
      return { sent: r.sent };
    },
    async accounts() {
      const r = await recoverTradingAll(acct, setup);
      return { current: r.current, accounts: r.accounts };
    },
  };
}

/** The symbol and decimals of a pay asset (HYPE, KNTQ or USDC). */
export const payInfo = (asset: Address): { symbol: string; decimals: number } | undefined => {
  const m = PAY_META[lc(asset)];
  return m ? { symbol: m[0], decimals: m[1] } : undefined;
};
