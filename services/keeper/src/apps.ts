/**
 * The apps whose seats this keeper serves. The launchpad's keeper serves none: trading runs from a trading account
 * that sends its own transactions, and launching needs only Cloak's relay code (vault cash-outs, memos, receive
 * addresses) plus our launchers' one-transaction launches (seats.ts, `launchers`). Kept as an extension point: a
 * future app with seats is a new entry here.
 */
import type { PublicClient } from "viem";
import type { SeatApp } from "./seats.js";

export function defaultApps(_pub: PublicClient, ..._unused: unknown[]): SeatApp[] {
  return [];
}
