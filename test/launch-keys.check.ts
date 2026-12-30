/**
 * Launching's derived keys and indexes, pinned (no fork). A launch's address, its fee box's controller, its salt and
 * the receive index its fees go to all come from the private account's seed; a changed tag or base would lose
 * users' launches and fees, so these values must never change. Taken from the launch client as it stood in
 * PrivacyonElysium (commit 53b8d46) before the move.
 *
 *   npm run test:launch:keys
 */
import { ROUTE_BASE, boxController, devAccount, launchSalt, routeIndex } from "../packages/launch/src/index.js";

let failures = 0, checks = 0;
const check = (ok: boolean, what: string) => (checks++, console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}`), ok || failures++);
const core = (noteSeed: bigint) => ({ keys: { noteSeed } }) as never;

// seed, k, launch address, box controller, salt, route index (j = 0), first repoint (j = 1)
const VECTORS: [bigint, number, string, string, string, number, number][] = [
  [0x1234n, 0, "0xD8c002268f5dC14f49DA0895c16b00763646c8d4", "0x3742eB2c79ae421a3cda5D4049CF924F6728Cc1f", "0xd525358fe7e0f6b4c895be9bb3cc97320db8e99fc861a6a7e37fa003a6eaefcd", 2950155943049, 3194413276152],
  [0x1234n, 1, "0x99d53A0E51419010950aE2e75810723Be7EC1c90", "0xBb7FEaC038BF3B8388B8c771762E129f0c3Be982", "0x35476c55aab0993d9037d229b42aa238e0b60ce1cbf5d3a335b5558d193fc089", 2824737185000, 2513081843835],
  [0x1234n, 7, "0xfB5f9DdCa45e80850925c9aa61F5E3250cC9a569", "0x3FA049EFc0AfEE20906669a559D679a446ae6813", "0x435e66fcbd37354a63c165eb4a693d8bd253923ea2ae6c0f1d61474d9c366f1c", 2706153504217, 2286173281590],
  [2n ** 250n + 7n, 0, "0x2531B1e99fe64742e3B5a6b8f9bb5BCFC3e29485", "0xcDA8FEC12f92b6Ec8248F9A9288a349BF8e31a7c", "0x82410bc92087b5b9ec52858b0b09820062f73e32045b2cc4278f9fb5f85b059f", 3166340157723, 3121531530620],
  [2n ** 250n + 7n, 1, "0xdDC03e3a2f9bbcb9DE5ecAc9E257DB1aF4fB0ebB", "0xE6A15D53220b06fdD9848aBD60f0296D490e867a", "0x547308b0d22cbefee6238ea8d716013d7c30ce043bf8c9c351b440ec54583ca1", 2599961288493, 2751396202902],
  [2n ** 250n + 7n, 7, "0xFF27997c87177916ed3430960Fb3217De57B0492", "0x2bfE4E166ff86de0b67d4FE9F1454D10fBe69d3C", "0xc071f243110902d6597b28f814fe550ea954d466e4afb397451708e614be1391", 2796741786157, 2771216922981],
];

console.log("Launch keys (cloak-launch-dev-v2, -controller-v2, -salt-v2, -route-v2)");
check(ROUTE_BASE === 2 ** 41, "fee routes start at receive index 2^41");
for (const [seed, k, dev, controller, salt, r0, r1] of VECTORS) {
  const c = core(seed);
  const s = `seed 0x${seed.toString(16).slice(0, 8)}…, launch ${k}`;
  check(devAccount(c, k).address === dev, `${s}: launch address ${dev}`);
  check(boxController(c, k).address === controller, `${s}: box controller ${controller}`);
  check(launchSalt(c, k) === salt, `${s}: salt ${salt.slice(0, 14)}…`);
  check(routeIndex(c, k) === r0 && routeIndex(c, k, 1) === r1, `${s}: route index ${r0}, first repoint ${r1}`);
  check([r0, r1].every((r) => r >= 2 ** 41 && r < 2 ** 41 + 2 ** 40), `${s}: both in [2^41, 2^41 + 2^40), clear of trading homes (2^42 up)`);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
