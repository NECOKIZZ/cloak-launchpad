# Cloakpad SDK for aggregators

`@cloak-launchpad/sdk` (`packages/sdk`) lets an aggregator show, link to, or offer private trading of launchpad tokens
on Elysium (chain 99901). Private means the user's wallet never appears on chain: buys and sales come from a trading
account derived from the user's private Cloak account, and are paid from the private balance.

It wraps `@cloak-launchpad/trade` and changes nothing in it. A user who trades through your app sees the same
balances and holdings on Cloakpad, and the other way round. There is no fee from Cloakpad; the pool's own fee and gas
apply as usual.

## Which tokens

Tokens of **Montra** and **Ascend**, paired with **HYPE, KNTQ or USDC** (the assets Cloak's private vault holds).
More launchpads come through listing (docs/LISTING.md).

## Three ways in

### 1. Link

```ts
import { tradeLink } from "@cloak-launchpad/sdk";

tradeLink("https://<the Cloakpad site>", token); // → https://<the Cloakpad site>/token/0x…
```

### 2. Mark private-ready tokens (read-only, no wallet)

```ts
import { privateSupport, privateSupportMany } from "@cloak-launchpad/sdk";

const s = await privateSupport(publicClient, token);
// { token, private: true, pad: "montra", pay: "0x000…0", paySymbol: "HYPE" }
// or { private: false, reason: "Paired with WETH, which the private vault doesn't hold." }

const marks = await privateSupportMany(publicClient, tokens, { concurrency: 6 }); // same order as `tokens`
```

`private` is true only when a private buy and sale can go through now: the token's launchpad is supported, its
pairing is held by the vault and the vault takes it back, and Cloakpad's router is deployed. Addresses in any letter
case are accepted.

### 3. Private trading in your app

```ts
import { connect, NeedsFunds } from "@cloak-launchpad/sdk";

const pad = await connect({ wallet, publicClient, storage: localStorage }); // one signature, no transaction

await pad.privateBalance();          // { [asset]: amount } in the private balance
await pad.quote(token, "buy", amount);

try {
  await pad.buy(token, { amount, slippageBps: 300 }, (step) => console.log(step));
} catch (e) {
  if (e instanceof NeedsFunds) {
    // the trading account is short: move funds in from the private balance, then buy again
    const plan = await pad.planFunding(e.asset, e.short);
    await pad.fund(plan);
  } else throw e;
}

await pad.sell(token, { shareBps: 10_000 });   // sell it all; proceeds stay in the trading account
await pad.cashOut(HYPE, { all: true });         // back into the private balance
await pad.accounts();                           // every trading account, balances and holdings, from the chain alone
```

- **`wallet`** signs once to open the private account. It never sends a transaction through this SDK, and nothing in
  what the SDK sends names it. A trade's output can't be sent to the wallet itself (`to`), which would link them.
- **`storage`** keeps the private account's records between visits (`localStorage` in a browser). Everything can be
  rebuilt from the chain if it's lost; storage only makes it faster.
- **`relay`** sends private calls so no wallet pays their gas. Cloak's relay is the default (`CLOAK_RELAY`).
- Funding moves standard-size pieces from the private balance into the trading account, spaced out, so the amounts
  don't stand out. `planFunding` shows the pieces first.
- A new trading account is suggested after 10 trades (`accounts()` gives the count). Pass `index` to `connect` to use
  another one.

## Not here

- **Launching** is in `@cloak-launchpad/launch`. It stays separate from trading.
- **Publishing.** The package isn't on npm yet: it depends on the repo's `base` and `trade` packages. Until it is,
  use it from this repository (npm workspaces) or ask us (the aggregator issue form) for a bundled build.

## Check

```bash
npm run test:sdk
```

Read-only calls to Elysium mainnet: links, address handling, and which tokens are marked private-ready.
