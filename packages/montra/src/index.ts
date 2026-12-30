/**
 * Montra (montramarkets.xyz), Elysium's Uniswap v4 launchpad: what our launcher's Montra pad and trading read from it.
 * Its contracts and ABIs (Montra's own, montramarkets.xyz/docs/abis.json, kept in abis.json; every address read from
 * Montra's registry, as its docs ask), its launch terms (launchRows, freshChoice), the launch encoding the Montra pad
 * sends (launchParams, boxRoute, builderSuffix), token cards, and Montra's public market feed.
 *
 * Launching itself lives in @cloak-launchpad/launch (pads/montra.ts), through CloakLauncher.
 */
import { encodeFunctionData, parseAbi, stringToHex, zeroAddress, type Abi, type Address, type Hex, type PublicClient } from "viem";
import { HYPE, vaultTakes } from "@cloak-launchpad/base";
import abis from "./abis.json";

const C = abis.contracts as unknown as Record<string, Abi>;
export const ABI = {
  registry: C.LaunchpadRegistry,
  factory: C.LaunchFactory,
  hook: C.LaunchHook,
  token: C.LaunchToken,
  lens: C.LaunchLens,
  router: C.LaunchRouter,
  splitter: C.FeeSplitter,
  terms: C.LaunchTerms,
};

/** Montra's registry on Elysium mainnet: the one address an integration hard-codes (Montra's docs, Contracts). */
export const MONTRA_REGISTRY = "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7" as Address;
/** In a fee route, address one names the token's holders (Montra's `HOLDERS`). */
export const HOLDERS = "0x0000000000000000000000000000000000000001" as Address;
/** Our Montra Builders code, put on every launch as an ERC-8021 suffix. */
export const BUILDER_CODE = "cloak";

/**
 * ERC-8021 attribution for Montra Builders: the code's ASCII, its length in one byte, schema 0, then the 16-byte
 * marker, appended after the factory call's calldata (montramarkets.xyz/docs/builders). Cloak's launcher appends it
 * to its own factory call, where Montra's indexer finds it.
 */
export function builderSuffix(code: string = BUILDER_CODE): Hex {
  if (!/^[a-z0-9][a-z0-9-]{2,31}$/.test(code)) throw new Error("Builder codes are 3 to 32 of a-z, 0-9 and dashes.");
  const ascii = Array.from(code, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return `0x${ascii}${code.length.toString(16).padStart(2, "0")}00${"8021".repeat(8)}` as Hex;
}

// ── addresses and reads ──────────────────────────────────────────────────────────────────────────────────────────

export interface MontraAddresses {
  factory: Address;
  router: Address;
  lens: Address;
  poolManager: Address;
}

const cache = new Map<string, Promise<MontraAddresses>>();
/** Montra's addresses, read from its registry (once per client). */
export function montraAddresses(pub: PublicClient, registry: Address = MONTRA_REGISTRY): Promise<MontraAddresses> {
  const k = `${registry}`;
  if (!cache.has(k)) {
    const get = (name: string) => pub.readContract({ address: registry, abi: ABI.registry, functionName: "get", args: [stringToHex(name, { size: 32 })] }) as Promise<Address>;
    const p = Promise.all([get("factory"), get("router"), get("lens"), get("poolManager")]).then(([factory, router, lens, poolManager]) => {
      if ([factory, router, lens].some((a) => !a || a === zeroAddress)) throw new Error("Montra's registry didn't name its contracts.");
      return { factory, router, lens, poolManager };
    });
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return cache.get(k)!;
}

/**
 * The terms a launch picks from Montra's terms book (launchWith's Choice): the pairing, and a fee tier, an anti-snipe
 * window and a shape by the book's ids, with the opening the launch expects and how far it may move (Montra's docs,
 * Moving to launchWith). Launching by a config row's id stopped on 12 Dec 2026.
 */
export interface LaunchChoice {
  quote: Address;
  epoch: number;
  shape: number;
  tier: number;
  window: number;
  openTick: number;
  slackTicks: number;
  ext: Hex;
}

/** What Montra's own site sends: about 2% of movement in the opening before the launch reverts OpeningMoved. */
export const OPENING_SLACK = 200;

export interface LaunchRow {
  /** The term key Montra logs as TokenLaunched's configId: TERM_BASE | epoch << 24 | shape << 16 | tier << 8 | window. */
  id: bigint;
  /** What the token pairs with: HYPE (address zero), MONTRA, KNTQ, or a stock or index token. */
  quote: Address;
  /** The pairing's symbol and decimals, read from its token. */
  quoteSymbol: string;
  quoteDecimals: number;
  totalFeePips: number;
  earlyBuyFeeWindow: number;
  moduleSetId: bigint;
  /** What launchWith takes for these terms (the opening as read now). */
  choice: LaunchChoice;
}

const TERM_BASE = 1n << 40n;
const LINE_ACTIVE = 1;

/** The terms book's menu: every pairing open now, each fee tier and anti-snipe window it offers, read from the chain. */
export async function launchRows(pub: PublicClient): Promise<LaunchRow[]> {
  const { factory } = await montraAddresses(pub);
  const book = (await pub.readContract({ address: factory, abi: ABI.factory, functionName: "terms" })) as Address;
  const [epoch, count] = (await Promise.all([
    pub.readContract({ address: book, abi: ABI.terms, functionName: "EPOCH" }),
    pub.readContract({ address: book, abi: ABI.terms, functionName: "quoteCount" }),
  ])) as [number, bigint];
  const [assets, lines] = (await pub.readContract({ address: book, abi: ABI.terms, functionName: "quotes", args: [0n, count] })) as [Address[], { status: number }[]];
  // only pairings Gloam's vault holds (HYPE, KNTQ, USDC today): a launch's creator fees come in its pairing, and
  // they must be able to come back into the private balance
  const active = assets.filter((_, i) => lines[i].status === LINE_ACTIVE);
  const takes = await Promise.all(active.map((a) => vaultTakes(pub, a)));
  const open = active.filter((_, i) => takes[i]);
  const menus = await pub.multicall({ contracts: open.map((a) => ({ address: book, abi: ABI.terms, functionName: "menuOf", args: [a] }) as const), allowFailure: true });
  const quotes = open.filter((q) => q.toLowerCase() !== HYPE) as Address[];
  const meta = new Map<string, { symbol: string; decimals: number }>([[HYPE, { symbol: "HYPE", decimals: 18 }]]);
  if (quotes.length) {
    const got = await pub.multicall({
      contracts: quotes.flatMap((q) => [{ address: q, abi: ERC20_META, functionName: "symbol" }, { address: q, abi: ERC20_META, functionName: "decimals" }] as const),
      allowFailure: true,
    });
    quotes.forEach((q, i) => meta.set(q.toLowerCase(), { symbol: String(got[2 * i].result ?? "?"), decimals: Number(got[2 * i + 1].result ?? 18) }));
  }
  type Menu = [
    { openTick: number },
    { shapeId: number; exists: boolean },
    { moduleSetId: number },
    { totalFeePips: number }[],
    readonly number[],
    { length: number }[],
    readonly number[],
    boolean,
  ];
  const rows: LaunchRow[] = [];
  open.forEach((quote, i) => {
    const r = menus[i];
    if (r.status !== "success") return;
    const [line, menu, shape, tiers, tierIds, windows, windowIds, plain] = r.result as unknown as Menu;
    if (!menu.exists) return;
    const ws: { id: number; length: number }[] = windowIds.map((id, j) => ({ id, length: windows[j].length }));
    if (plain && !ws.some((w) => w.id === 0)) ws.unshift({ id: 0, length: 0 });
    const m = meta.get(quote.toLowerCase()) ?? { symbol: "?", decimals: 18 };
    tierIds.forEach((tier, j) => {
      for (const w of ws) {
        const choice: LaunchChoice = { quote, epoch, shape: menu.shapeId, tier, window: w.id, openTick: line.openTick, slackTicks: OPENING_SLACK, ext: `0x${"0".repeat(64)}` };
        rows.push({
          id: TERM_BASE | (BigInt(epoch) << 24n) | (BigInt(menu.shapeId) << 16n) | (BigInt(tier) << 8n) | BigInt(w.id),
          quote, quoteSymbol: m.symbol, quoteDecimals: m.decimals,
          totalFeePips: tiers[j].totalFeePips, earlyBuyFeeWindow: w.length, moduleSetId: BigInt(shape.moduleSetId), choice,
        });
      }
    });
  });
  return rows;
}

/** The choice with the pairing's opening as it is now (it moves; a launch refuses an opening more than the slack away). */
export async function freshChoice(pub: PublicClient, c: LaunchChoice): Promise<LaunchChoice> {
  const { factory } = await montraAddresses(pub);
  const book = (await pub.readContract({ address: factory, abi: ABI.factory, functionName: "terms" })) as Address;
  const line = (await pub.readContract({ address: book, abi: ABI.terms, functionName: "quote", args: [c.quote] })) as { openTick: number };
  return { ...c, openTick: line.openTick };
}
const ERC20_META = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)"]);

/** Montra's supply choices, in whole coins (its launch page: one billion to one quadrillion). */
export const SUPPLY_CHOICES = [1_000_000_000n, 10_000_000_000n, 100_000_000_000n, 1_000_000_000_000n] as const;

export interface PoolKey {
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  hooks: Address;
}

export interface TokenInfo {
  token: Address;
  poolId: Hex;
  hook: Address;
  key: PoolKey;
  symbol: string;
  name: string;
  /** What it pairs with (HYPE is address zero). */
  quote: Address;
  /** The swap direction that buys the token with its pairing. */
  buyZeroForOne: boolean;
}

/** A Montra token's pool, read from the token and its hook. */
export async function tokenInfo(pub: PublicClient, token: Address): Promise<TokenInfo> {
  const [poolId, hook, symbol, name] = await Promise.all([
    pub.readContract({ address: token, abi: ABI.token, functionName: "poolId" }) as Promise<Hex>,
    pub.readContract({ address: token, abi: ABI.token, functionName: "hook" }) as Promise<Address>,
    pub.readContract({ address: token, abi: ABI.token, functionName: "symbol" }) as Promise<string>,
    pub.readContract({ address: token, abi: ABI.token, functionName: "name" }) as Promise<string>,
  ]);
  const key = (await pub.readContract({ address: hook, abi: ABI.hook, functionName: "poolKey", args: [poolId] })) as PoolKey;
  const quote = key.currency0.toLowerCase() === token.toLowerCase() ? key.currency1 : key.currency0;
  return { token, poolId, hook, key, symbol, name, quote, buyZeroForOne: key.currency0.toLowerCase() === quote.toLowerCase() };
}

/**
 * The swaps that buy `info`'s token with HYPE: one for a HYPE-paired token, two for a token paired with a HYPE-paired
 * Montra token (MONTRA: HYPE → MONTRA → the token, as Montra's own page routes it). Other pairings (KNTQ, stock
 * tokens) have no HYPE route through Montra's pools, so they can't be bought privately yet.
 */
export async function hypeRoute(pub: PublicClient, info: TokenInfo): Promise<TokenInfo[]> {
  if (info.quote.toLowerCase() === HYPE) return [info];
  const via = await tokenInfo(pub, info.quote).catch(() => null);
  if (via && via.quote.toLowerCase() === HYPE) return [via, info];
  const sym = await pub.readContract({ address: info.quote, abi: ERC20_META, functionName: "symbol" }).catch(() => "its pairing");
  throw new Error(`${info.symbol} is paired with ${sym}, which can't be bought with HYPE through Montra's pools yet.`);
}
/** Tokens out for `hypeIn` (a buy) or HYPE out for `tokenIn` (a sale), as Montra's router quotes them. */
export async function quote(pub: PublicClient, info: TokenInfo, buy: boolean, amountIn: bigint): Promise<bigint> {
  const { router } = await montraAddresses(pub);
  const zeroForOne = buy ? info.buyZeroForOne : !info.buyZeroForOne;
  const r = await pub.simulateContract({ address: router, abi: ABI.router, functionName: "quoteExactIn", args: [info.key, zeroForOne, amountIn] });
  return r.result as bigint;
}

// ── launching ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface LaunchInput {
  name: string;
  symbol: string;
  metadataURI?: string;
  logo?: string;
  description?: string;
  socials?: { telegram?: string; twitter?: string; discord?: string; website?: string };
  /** The terms, from launchRows (a row's `choice`). */
  choice: LaunchChoice;
  /** HYPE spent on the first buy (0 for none). Only a HYPE pairing can have one: the note pays in HYPE. */
  devBuy: bigint;
  /** Total supply in whole coins (Montra's default, one billion, when left out). */
  supply?: bigint;
  /** Where the creator side of the fee goes, in basis points summing to 10,000: the creator (the fee box), the holders, us. */
  split: { creator: number; holders: number; builder?: { to: Address; bps: number } };
}

/** feeRecipients/feeShares for a split: none for the creator alone, one for a single route, two to four for a splitter. */
export function feeRoute(creator: Address, s: LaunchInput["split"]): { recipients: Address[]; shares: number[] } {
  const parts: [Address, number][] = [];
  if (s.creator > 0) parts.push([creator, s.creator]);
  if (s.holders > 0) parts.push([HOLDERS, s.holders]);
  if (s.builder && s.builder.bps > 0) {
    if (s.builder.bps > 2_000) throw new Error("Montra allows our own slot at most 20% of the creator side.");
    parts.push([s.builder.to, s.builder.bps]);
  }
  if (parts.reduce((a, [, b]) => a + b, 0) !== 10_000) throw new Error("The fee split must add up to 100%.");
  if (parts.length === 1 && parts[0][0] === creator) return { recipients: [], shares: [] };
  return { recipients: parts.map(([a]) => a), shares: parts.map(([, b]) => b) };
}

/** The factory's LaunchParams for a launch whose fee route is `route`. */
export function launchParams(route: { recipients: Address[]; shares: number[] }, p: LaunchInput, salt: Hex, firstBuy: bigint = p.devBuy) {
  return {
    name: p.name,
    symbol: p.symbol,
    metadataURI: p.metadataURI ?? "",
    profile: {
      logo: p.logo ?? "",
      description: p.description ?? "",
      socials: { telegram: p.socials?.telegram ?? "", twitter: p.socials?.twitter ?? "", discord: p.socials?.discord ?? "", website: p.socials?.website ?? "", extra: "" },
    },
    configId: 0n,
    supply: p.supply ? p.supply * 10n ** 18n : 0n,
    salt,
    feeRecipients: route.recipients,
    feeShares: route.shares,
    firstBuyAmount: firstBuy,
    firstBuyMinOut: 0n,
    permit: { deadline: 0n, v: 0, r: `0x${"0".repeat(64)}` as Hex, s: `0x${"0".repeat(64)}` as Hex },
  };
}

/** The factory's launch calldata for a public launch by `creator`, with our builder code appended. */
export function launchCalldata(creator: Address, p: LaunchInput, salt: Hex, code: string = BUILDER_CODE, firstBuy: bigint = p.devBuy): Hex {
  const data = encodeFunctionData({ abi: ABI.factory, functionName: "launchWith", args: [launchParams(feeRoute(creator, p.split), p, salt, firstBuy), p.choice] });
  return (data + builderSuffix(code).slice(2)) as Hex;
}

// ── a token's card: profile and market, read from the chain ─────────────────────────────────────────────────────

export interface TokenProfile {
  name: string;
  symbol: string;
  /** The image URI as launched (render only http(s):// and ipfs://; see imageSrc). */
  logo: string;
  description: string;
  socials: { telegram: string; twitter: string; discord: string; website: string };
  metadataURI: string;
}

export interface TokenMarket {
  /** HYPE per whole token, from the pool's current price. */
  priceHype: number;
  /** Price × supply, in HYPE. */
  marketCapHype: number;
  /** HYPE held by the token's locked launch position at the current price (what a seller can actually get out). */
  liquidityHype: number;
  supply: bigint;
  /** "new", "graduated"…: Montra's stage, and progress to the next one in basis points. */
  stage: number;
  graduationBps: number;
}

const Q96 = 2 ** 96;
const sqrtAt = (tick: number) => Math.sqrt(1.0001 ** tick) * Q96;

/** HYPE in a position of liquidity `L` between two ticks, at the pool's sqrt price (currency0 = HYPE), in HYPE. */
export function positionHype(L: bigint, sqrtPriceX96: bigint, tickLower: number, tickUpper: number): number {
  const l = Number(L);
  const sp = Number(sqrtPriceX96);
  const sa = sqrtAt(tickLower);
  const sb = sqrtAt(tickUpper);
  const s = Math.min(Math.max(sp, sa), sb);
  if (s >= sb) return 0;
  return (l * (sb - s) * Q96) / (s * sb) / 1e18;
}

/** A Montra token's on-chain profile and market: one multicall to its token and Montra's lens. */
export async function tokenCard(pub: PublicClient, token: Address): Promise<{ profile: TokenProfile; market: TokenMarket }> {
  const { lens } = await montraAddresses(pub);
  const [view, info, name, symbol, supply, meta] = (await pub.multicall({
    contracts: [
      { address: lens, abi: ABI.lens, functionName: "tokenView", args: [token] },
      { address: token, abi: ABI.token, functionName: "getTokenInfo" },
      { address: token, abi: ABI.token, functionName: "name" },
      { address: token, abi: ABI.token, functionName: "symbol" },
      { address: token, abi: ABI.token, functionName: "totalSupply" },
      { address: token, abi: ABI.token, functionName: "metaURI" },
    ],
    allowFailure: false,
  })) as unknown as [Record<string, any>, [Address, string, string, Record<string, string>], string, string, bigint, string];
  const sqrt = view.sqrtPriceX96 as bigint;
  if (view.key.currency0 !== HYPE) throw new Error("Only HYPE-paired Montra tokens are supported.");
  // currency0 is HYPE: the pool's price is tokens per HYPE, so HYPE per token is its inverse
  const priceHype = sqrt > 0n ? (Q96 / Number(sqrt)) ** 2 : 0;
  const cfg = view.config;
  const liquidityHype = positionHype(cfg.seedLiquidity as bigint, sqrt, Number(cfg.seedTickLower), Number(cfg.seedTickUpper));
  const s = info[3] ?? {};
  return {
    profile: {
      name,
      symbol,
      logo: info[1] ?? "",
      description: info[2] ?? "",
      socials: { telegram: s.telegram ?? "", twitter: s.twitter ?? "", discord: s.discord ?? "", website: s.website ?? "" },
      metadataURI: meta ?? "",
    },
    market: {
      priceHype,
      marketCapHype: priceHype * (Number(supply) / 1e18),
      liquidityHype,
      supply,
      stage: Number(cfg.stage),
      graduationBps: Number(view.graduationProgressBps),
    },
  };
}

/**
 * A browser-loadable URL for a token's image, or "" when it can't be shown. Only http(s):// and ipfs:// render
 * (Montra's rule: profiles are whatever the launcher sent). ipfs:// goes through a gateway that serves it.
 */
export function imageSrc(uri: string): string {
  const u = (uri ?? "").trim();
  if (/^ipfs:\/\//i.test(u)) return `https://ipfs.filebase.io/ipfs/${u.replace(/^ipfs:\/\/(ipfs\/)?/i, "")}`;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
  return "";
}

/** The image types Montra stores, and its size limit. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** When a mine's token launched (seconds), from its launch transaction's block. */
export async function launchTime(pub: PublicClient, launchTx: Hex): Promise<number> {
  const rc = await pub.getTransactionReceipt({ hash: launchTx });
  return Number((await pub.getBlock({ blockNumber: rc.blockNumber })).timestamp);
}

// ── Montra's public API: its token list and charts (montramarkets.xyz's own data; it allows any site) ─────────────

export const MONTRA_API = "https://api.montramarkets.xyz";

export interface ListedToken {
  address: Address;
  name: string;
  symbol: string;
  imageUrl?: string;
  /** What it pairs with. Only HYPE-paired tokens can be held privately. */
  quote: { address: Address; symbol: string };
  priceUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
  change24hPct: number | null;
  holders: number;
  launchedAt: number;
}

/** Montra's tokens, as its Explore page lists them: sorted by "trending", "new", "mcap" or "volume", or searched. */
export async function montraTokens(p: { sort?: "trending" | "new" | "mcap" | "volume"; search?: string; limit?: number } = {}, api = MONTRA_API): Promise<ListedToken[]> {
  const q = new URLSearchParams({ limit: String(p.limit ?? 30), ...(p.search ? { search: p.search } : { sort: p.sort ?? "trending" }) });
  const r = await fetch(`${api}/api/tokens?${q}`);
  if (!r.ok) throw new Error(`Montra's token list answered ${r.status}.`);
  const j = (await r.json()) as { tokens: Record<string, unknown>[] };
  return j.tokens.map((t) => ({
    address: t.address as Address,
    name: String(t.name),
    symbol: String(t.symbol),
    imageUrl: (t.imageUrl as string | undefined) || undefined,
    quote: { address: (t.quote as { address: Address }).address, symbol: (t.quote as { symbol: string }).symbol },
    priceUsd: Number(t.priceUsd ?? 0),
    marketCapUsd: Number(t.marketCapUsd ?? 0),
    volume24hUsd: Number(t.volume24hUsd ?? 0),
    change24hPct: t.change24hPct === null || t.change24hPct === undefined ? null : Number(t.change24hPct),
    holders: Number(t.holders ?? 0),
    launchedAt: Number(t.launchedAt ?? 0),
  }));
}

/** A Montra token's candles (prices in its pairing, e.g. HYPE), oldest first; interval 1m, 5m, 15m, 1h, 4h or 1d. */
export async function montraCandles(token: Address, interval: string, api = MONTRA_API): Promise<{ t: number; o: number; h: number; l: number; c: number }[]> {
  const r = await fetch(`${api}/api/tokens/${token}/candles?interval=${interval}`);
  if (!r.ok) throw new Error(`Montra's chart answered ${r.status}.`);
  const j = (await r.json()) as { candles: { t: number; open: string; high: string; low: string; close: string }[] };
  return j.candles.map((k) => ({ t: Math.floor(k.t / 1000), o: Number(k.open), h: Number(k.high), l: Number(k.low), c: Number(k.close) }));
}

/** The fee route for a launch through our launcher: the creator share goes to the launch's fee box. */
export function boxRoute(box: Address, s: LaunchInput["split"]): { recipients: Address[]; shares: number[] } {
  if (s.creator <= 0) throw new Error("A private launch through the launcher needs a creator share: that's what the fee box is for.");
  const r = feeRoute(box, s);
  return r.recipients.length ? r : { recipients: [box], shares: [10_000] };
}
