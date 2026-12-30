/**
 * What the screens show about tokens, from public sources only (what anyone can read, so reading it says nothing
 * about the reader): Montra's public API (its list, a token's details, its chart and the latest trades), and the
 * chain for Ascend (its launches are the pools Elysium's pool manager opened with Ascend's launchpad as the hook).
 */
import { encodeAbiParameters, keccak256, parseAbi, parseAbiItem, type Address, type PublicClient } from "viem";
import { MONTRA_API, montraCandles, montraTokens, type ListedToken } from "@cloak-launchpad/montra";
import { ASCEND, HYPE, KNTQ, USDC, findMarket, poolIdOf, type Market } from "@cloak-launchpad/trade";
import { UNISWAP } from "@cloak-launchpad/base";
import { lc } from "./fmt";

export type Pad = "montra" | "ascend";
export const PAD_NAME: Record<Pad, string> = { montra: "Montra", ascend: "Ascend" };
export const PAD_SITE: Record<Pad, string> = { montra: "https://montramarkets.xyz", ascend: "https://ascendlaunch.xyz" };
/** Only pairings Gloam's vault holds can be bought and sold from the private balance. */
export const PRIVATE_PAIRS = [HYPE, KNTQ, USDC].map(lc);
const WHYPE = "0xba876237b0f021a6c6d852d6c26e107997cc5e81";
export const privatePair = (quote: string) => PRIVATE_PAIRS.includes(lc(quote)) || lc(quote) === WHYPE;

export interface TokenRow {
  pad: Pad;
  address: Address;
  name: string;
  symbol: string;
  image?: string;
  quoteSymbol: string;
  /** Can be traded from the private balance (pairs with HYPE, KNTQ or USDC). */
  private: boolean;
  priceUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  change24hPct: number | null;
  holders: number | null;
  /** Unix seconds. */
  launchedAt: number | null;
  /** The pairing's price in dollars, when known (Montra's charts are in the pairing). */
  quoteUsd?: number;
}

const fromMontra = (t: ListedToken): TokenRow => ({
  pad: "montra",
  address: t.address,
  name: t.name,
  symbol: t.symbol,
  image: t.imageUrl,
  quoteSymbol: t.quote.symbol,
  private: privatePair(t.quote.address),
  priceUsd: t.priceUsd,
  marketCapUsd: t.marketCapUsd,
  volume24hUsd: t.volume24hUsd,
  change24hPct: t.change24hPct,
  holders: t.holders,
  launchedAt: t.launchedAt ? Math.floor(t.launchedAt > 1e12 ? t.launchedAt / 1000 : t.launchedAt) : null,
});

export type Sort = "trending" | "new" | "mcap" | "volume";
export async function montraList(sort: Sort, search?: string): Promise<TokenRow[]> {
  return (await montraTokens({ sort, search, limit: 50 })).map(fromMontra);
}

/** Montra's details for one token, or null when Montra doesn't know it. */
export async function montraToken(token: Address): Promise<TokenRow | null> {
  const r = await fetch(`${MONTRA_API}/api/tokens/${token}`).catch(() => null);
  if (!r || !r.ok) return null;
  const t = (await r.json()) as Record<string, unknown>;
  if (!t.address) return null;
  const quoteUsd = Number((t.quote as { usd?: number })?.usd ?? NaN);
  const row = fromMontra({
    address: t.address as Address,
    name: String(t.name ?? ""),
    symbol: String(t.symbol ?? ""),
    imageUrl: (t.imageUrl as string | undefined) || undefined,
    quote: { address: (t.quote as { address: Address }).address, symbol: (t.quote as { symbol: string }).symbol },
    priceUsd: Number(t.priceUsd ?? 0),
    marketCapUsd: Number(t.marketCapUsd ?? 0),
    volume24hUsd: Number(t.volume24hUsd ?? 0),
    change24hPct: t.change24hPct === null || t.change24hPct === undefined ? null : Number(t.change24hPct),
    holders: Number(t.holders ?? 0),
    launchedAt: Number(t.launchedAt ?? 0),
  });
  return { ...row, quoteUsd: Number.isFinite(quoteUsd) ? quoteUsd : undefined };
}

export const candles = (token: Address, interval: string) => montraCandles(token, interval);

export interface Trade {
  token: Address;
  isBuy: boolean;
  /** Tokens bought or sold (Montra's tokens all have 18 decimals). */
  amount: number;
  t: number;
  tx: string;
}
/** The latest trades on Montra (public: anyone sees them), newest first. */
export async function latestTrades(limit = 30): Promise<Trade[]> {
  const r = await fetch(`${MONTRA_API}/api/trades?limit=${limit}`);
  if (!r.ok) return [];
  const j = (await r.json()) as { trades: { token: Address; isBuy: boolean; tokenAmount: string; t: number; txHash: string }[] };
  return j.trades.map((x) => ({ token: x.token, isBuy: x.isBuy, amount: Number(x.tokenAmount) / 1e18, t: Math.floor(x.t / 1000), tx: x.txHash }));
}

export async function montraStats(): Promise<{ launched24h: number; volume24hUsd: number; swaps24h: number } | null> {
  const r = await fetch(`${MONTRA_API}/api/stats`).catch(() => null);
  if (!r || !r.ok) return null;
  const j = (await r.json()) as Record<string, number>;
  return { launched24h: Number(j.launched24h ?? 0), volume24hUsd: Number(j.volume24hUsd ?? 0), swaps24h: Number(j.swaps24h ?? 0) };
}

// ── Ascend, from the chain ──────────────────────────────────────────────────────────────────────────────────

const INITIALIZE = parseAbiItem("event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)");
const ERC20 = parseAbi(["function name() view returns (string)", "function symbol() view returns (string)", "function decimals() view returns (uint8)", "function totalSupply() view returns (uint256)"]);
const STEP = 500_000n;
let ascendCache: Promise<TokenRow[]> | null = null;

/** Ascend's launches in about the last `blocks` blocks, newest first (read once per visit). */
export function ascendList(pub: PublicClient, blocks = 3_000_000n): Promise<TokenRow[]> {
  ascendCache ??= (async () => {
    const head = await pub.getBlockNumber();
    const found: { token: Address; quote: Address; block: bigint }[] = [];
    for (let to = head; to > head - blocks && to > 0n; to -= STEP) {
      const from = to - STEP + 1n > 0n ? to - STEP + 1n : 0n;
      const logs = await pub.getLogs({ address: UNISWAP.poolManager, event: INITIALIZE, fromBlock: from, toBlock: to }).catch(() => []);
      for (const l of logs) {
        if (lc(l.args.hooks ?? "") !== lc(ASCEND.launchpad)) continue;
        const [c0, c1] = [l.args.currency0!, l.args.currency1!];
        const quoteIs0 = privatePair(c0) || lc(c0) === lc(HYPE);
        found.push({ token: quoteIs0 ? c1 : c0, quote: quoteIs0 ? c0 : c1, block: l.blockNumber });
      }
    }
    found.sort((a, b) => (a.block < b.block ? 1 : -1));
    const rows = await Promise.all(
      found.slice(0, 40).map(async (f) => {
        const [name, symbol, blk] = await Promise.all([
          pub.readContract({ address: f.token, abi: ERC20, functionName: "name" }).catch(() => "?"),
          pub.readContract({ address: f.token, abi: ERC20, functionName: "symbol" }).catch(() => "?"),
          pub.getBlock({ blockNumber: f.block }).catch(() => null),
        ]);
        const q = lc(f.quote);
        return {
          pad: "ascend" as const,
          address: f.token,
          name,
          symbol,
          quoteSymbol: q === lc(USDC) ? "USDC" : q === WHYPE || q === lc(HYPE) ? "HYPE" : "other",
          private: privatePair(f.quote),
          priceUsd: null,
          marketCapUsd: null,
          volume24hUsd: null,
          change24hPct: null,
          holders: null,
          launchedAt: blk ? Number(blk.timestamp) : null,
        };
      }),
    );
    return rows;
  })().catch((e) => {
    ascendCache = null;
    throw e;
  });
  return ascendCache;
}

/**
 * The token's price in its pairing now, from each pool's own price (slot0 in the pool manager), not a quote: a new
 * Ascend pool holds only the token until someone buys, so selling into it quotes nothing while it still has a price.
 */
const EXTSLOAD = parseAbi(["function extsload(bytes32) view returns (bytes32)"]);
export async function spotPrice(pub: PublicClient, m: Market): Promise<number | null> {
  let rate = 1;
  for (const h of m.sell) {
    const slot = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [poolIdOf(h.key), 6n]));
    const word = await pub.readContract({ address: UNISWAP.poolManager, abi: EXTSLOAD, functionName: "extsload", args: [slot] });
    const sqrtP = BigInt(word) & ((1n << 160n) - 1n);
    if (sqrtP === 0n) return null;
    const p = (Number(sqrtP) / 2 ** 96) ** 2; // currency1 per currency0, in raw units
    rate *= h.zeroForOne ? p : 1 / p;
  }
  return rate * 10 ** (m.decimals - m.payDecimals);
}

// ── one token, wherever it launched ─────────────────────────────────────────────────────────────────────────

export interface TokenDetail {
  row: TokenRow;
  /** Its private market (null when it can't be traded privately). */
  market: Market | null;
  decimals: number;
  supply: bigint;
  /** Price in the pairing, from the pool now. */
  pricePay: number | null;
}

/** A token's details: Montra's API when it's a Montra token, the chain otherwise, and its private market. */
export async function tokenDetail(pub: PublicClient, token: Address): Promise<TokenDetail> {
  const [mon, market, decimals, supply, name, symbol] = await Promise.all([
    montraToken(token),
    findMarket(pub, token).catch(() => null),
    pub.readContract({ address: token, abi: ERC20, functionName: "decimals" }).catch(() => 18),
    pub.readContract({ address: token, abi: ERC20, functionName: "totalSupply" }).catch(() => 0n),
    pub.readContract({ address: token, abi: ERC20, functionName: "name" }).catch(() => ""),
    pub.readContract({ address: token, abi: ERC20, functionName: "symbol" }).catch(() => ""),
  ]);
  if (!mon && !market && !name) throw new Error("That address isn't a token on Elysium.");
  const pricePay = market && market.sell.length ? await spotPrice(pub, market).catch(() => null) : null;
  const row: TokenRow = mon ?? {
    pad: market?.pad === "montra" ? "montra" : "ascend",
    address: token,
    name: String(name),
    symbol: String(symbol),
    quoteSymbol: market?.paySymbol ?? "?",
    private: !!market,
    priceUsd: null,
    marketCapUsd: null,
    volume24hUsd: null,
    change24hPct: null,
    holders: null,
    launchedAt: null,
  };
  return { row, market, decimals: Number(decimals), supply: supply as bigint, pricePay };
}
