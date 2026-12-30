/**
 * The aggregator SDK: links, and which tokens trade privately (read-only calls to Elysium mainnet, no wallet).
 * Private trading itself is the trade package's, covered by test:trade.
 */
import { createPublicClient, http, type Address, type PublicClient } from "viem";
import { privateSupport, privateSupportMany, tradeLink, payInfo, HYPE } from "../packages/sdk/src/index.js";

let failed = 0;
const ok = (c: boolean, m: string) => (console.log(`${c ? "ok  " : "FAIL"} ${m}`), c || failed++);
const pub = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz", { fetchOptions: { headers: { "User-Agent": "curl/8.5.0" } } }) }) as PublicClient;

const T = "0xBB5629257e6A28fe3dbD8F9eb032129fE238d7b6" as Address; // a Montra token paired with HYPE
ok(tradeLink("https://example.org/", T) === "https://example.org/token/0xbb5629257e6a28fe3dbd8f9eb032129fe238d7b6", "tradeLink: one slash, lower case");
ok(payInfo(HYPE)?.symbol === "HYPE" && payInfo(HYPE)?.decimals === 18, "payInfo(HYPE)");

const s = await privateSupport(pub, T);
ok(s.pad === "montra" && s.paySymbol === "HYPE", `Montra token found, paired with HYPE (${s.pad}, ${s.paySymbol})`);
ok(s.private === false && /router/.test(s.reason ?? ""), `not private until the router is deployed: "${s.reason}"`);
const bad = await privateSupport(pub, "0x12" as Address);
ok(!bad.private && bad.reason === "Not an address.", "a non-address is refused plainly");
const usdc = await privateSupport(pub, "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65");
ok(!usdc.private && /Montra or Ascend/.test(usdc.reason ?? ""), `USDC itself is not a launchpad token: "${usdc.reason}"`);
const many = await privateSupportMany(pub, [T, "0x0000000000000000000000000000000000000001"]);
ok(many.length === 2 && many[0].pad === "montra" && !many[1].private, "privateSupportMany keeps order");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
