/**
 * Which launchpad a token came from, shown the way people know from launchpad aggregators: the launchpad's own
 * logo on the corner of the token's logo, and a tag with its logo and name. Logos are the launchpads' own marks
 * (public/pads); pairings use their tokens' marks (public/assets).
 *
 * Where they come from: montra.svg is montramarkets.xyz's own icon; kalos.svg is kalos.fun's favicon, fixed to
 * white on dark (the original follows the system theme); ascend.jpg is the copy agoradex.app shows (Ascend's site
 * serves its pages behind a bot check). HYPE, KNTQ and USDC are montramarkets.xyz's asset icons; elysium.svg is
 * the chain's mark as kalos.fun shows it.
 */
import { TokenLogo } from "../lib/tokenui";

export type PadId = "montra" | "ascend" | "kalos";
const PAD: Record<PadId, { name: string; logo: string }> = {
  montra: { name: "Montra", logo: "/pads/montra.svg" },
  ascend: { name: "Ascend", logo: "/pads/ascend.jpg" },
  kalos: { name: "Kalos", logo: "/pads/kalos.svg" },
};
const PAIR: Record<string, string> = { HYPE: "/assets/HYPE.svg", WHYPE: "/assets/HYPE.svg", KNTQ: "/assets/KNTQ.svg", USDC: "/assets/USDC.svg" };

export const padName = (p: PadId) => PAD[p].name;

export function PadLogo({ pad, size = 16 }: { pad: PadId; size?: number }) {
  return <img className="pad-logo" src={PAD[pad].logo} alt="" width={size} height={size} />;
}

/** The launchpad's logo and name. */
export function PadTag({ pad, big }: { pad: PadId; big?: boolean }) {
  return (
    <span className={`pad-tag${big ? " big" : ""}`}>
      <PadLogo pad={pad} size={big ? 18 : 14} />
      {PAD[pad].name}
    </span>
  );
}

/** What a token pairs with: its mark and symbol. */
export function PairTag({ symbol }: { symbol: string }) {
  const icon = PAIR[symbol.toUpperCase()];
  return (
    <span className="pair-tag">
      {icon && <img src={icon} alt="" width={13} height={13} />}
      {symbol}
    </span>
  );
}

/** A token's logo with its launchpad's logo on the corner. */
export function TokenMark({ pad, uri, src, symbol, size = 36 }: { pad?: PadId; uri?: string; src?: string; symbol: string; size?: number }) {
  return (
    <span className="tok-mark" style={{ width: size, height: size }}>
      <TokenLogo uri={uri} src={src} symbol={symbol} size={size} />
      {pad && (
        <span className="tok-mark-pad" style={{ width: Math.max(14, size * 0.42), height: Math.max(14, size * 0.42) }}>
          <PadLogo pad={pad} size={Math.max(14, size * 0.42)} />
        </span>
      )}
    </span>
  );
}
