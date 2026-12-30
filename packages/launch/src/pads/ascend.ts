/**
 * Ascend: a launch through Ascend's EscrowFactory, whose creator escrow pays the box. Pairings the private balance
 * can take back: WHYPE (fees come out as HYPE; a first buy is paid in HYPE and wrapped by the pad) and USDC (no first
 * buy). The factory's extra arguments are the ones Ascend's launches send (read from them on chain).
 *
 * Dec 2026: Ascend replaced its factory call. The new one (0xc254d9d4) takes no rule set and no opening tick, and
 * carries no metadata URI on chain; the old one (0x01c2cec9) is refused (error 0x18a64f93). Ascend's launches now end
 * the call with a short tag of the app that sent it; ours sends none.
 */
import { encodeAbiParameters, parseAbiParameters, zeroAddress, type Address } from "viem";
import type { PadLaunch } from "../types.js";

export const ASCEND = {
  launchpad: "0xe0def4221b9840a610d4e7d55812a79a6431a8ec" as Address,
  factory: "0x63f6a8A8d0257c0363251a50cdE8A8b1046e4d19" as Address,
  whype: "0xba876237b0f021a6c6d852d6c26e107997cc5e81" as Address,
  usdc: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65" as Address,
  /** What Ascend's launches send today (the two words after the box and payer). */
  w3: 0n,
  w4: 1n,
  /** The creator fee Ascend's site starts at: 1% (in pips, 10_000 = 1%). */
  fee: 10_000,
  /** Ascend's factory takes a creator fee of 1% to 10% (it refuses less, including 0). Read by eth_call, Dec 2026. */
  feeRange: { min: 10_000, max: 100_000 },
};

const PARAMS = "(string name,string symbol,address quote,uint256 devBuyQuote,uint256 minDevOut,bytes32 salt,address creator,uint24 fee,uint24 builderFee)";
export const ASCEND_PARAMS = parseAbiParameters(`${PARAMS} p, uint256 w3, uint256 w4, bytes suffix`);
/** Appended to the factory call as is: an app's launch tag. Ours is empty. */
export const ASCEND_SUFFIX = "0x" as const;

/** Ascend's launch with a first buy: 5.5M gas measured. */
export const ASCEND_LAUNCH_GAS = 7_000_000n;

export interface AscendInput {
  name: string;
  symbol: string;
  /**
   * ipfs:// URI of the token's metadata (image, description, links). Ascend's new factory call carries none on chain:
   * kept for the launch screen, which hands it to Ascend's site, and not sent to the factory.
   */
  metadataURI?: string;
  pairing: "HYPE" | "USDC";
  /** HYPE spent on the first buy (HYPE pairing only). */
  devBuy: bigint;
  /**
   * The creator fee on every buy and sell, in pips (10_000 = 1%), 1% to 10%, fixed at launch. Ascend's own share is
   * inside it. 1% when not given, as on Ascend's site.
   */
  fee?: number;
}

export function ascendLaunch(p: AscendInput): PadLaunch {
  const hype = p.pairing === "HYPE";
  if (!hype && p.devBuy > 0n) throw new Error("A first buy at launch needs a HYPE pairing; buy it privately right after the launch instead.");
  const quote = hype ? ASCEND.whype : ASCEND.usdc;
  const fee = p.fee ?? ASCEND.fee;
  if (!Number.isInteger(fee) || fee < ASCEND.feeRange.min || fee > ASCEND.feeRange.max) throw new Error("Ascend's creator fee is 1% to 10%.");
  return {
    pad: "Ascend",
    params: (_box: Address) =>
      encodeAbiParameters(ASCEND_PARAMS, [
        { name: p.name, symbol: p.symbol, quote, devBuyQuote: p.devBuy, minDevOut: 0n, salt: `0x${"0".repeat(64)}`, creator: zeroAddress, fee, builderFee: 0 },
        ASCEND.w3, ASCEND.w4, ASCEND_SUFFIX,
      ]),
    value: hype ? p.devBuy : 0n,
    feeAsset: hype ? zeroAddress : ASCEND.usdc,
    gas: ASCEND_LAUNCH_GAS,
    symbol: p.symbol,
    name: p.name,
  };
}
