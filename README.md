# cloak-launchpad

Private launching and trading on Elysium's launchpads, around [Cloak](https://oncloak.xyz)'s SDK and
[Gloam](https://gloam.trade)'s shielded vault. Nothing here changes Cloak's code or relay: it uses `@cloakely/sdk`
as a pinned dependency and the vault as it is.

- **Launching** (`packages/launch`): one private note pays for a launch on Montra or Ascend (Kalos is ready, added
  after go-live). Our launcher is the token's creator, so no wallet is named. Creator fees go to a permanent fee box
  that pays only one receive address of the creator's private account. Spec: [docs/SPEC-LAUNCH.md](docs/SPEC-LAUNCH.md).
- **Trading** (`packages/trade`): buy and sell Montra and Ascend tokens from one lasting trading account, derived from
  the private account's seed, paid in HYPE, KNTQ or USDC. A new account is suggested after 10 trades.
  Spec: [docs/SPEC-TRADE.md](docs/SPEC-TRADE.md).

- **For aggregators** (`packages/sdk`): mark which tokens trade privately, link to them, or offer private trading in
  your own app. Guide: [docs/SDK.md](docs/SDK.md).
- **For launchpads**: ask to be listed for private launching. What's needed: [docs/LISTING.md](docs/LISTING.md).

Launching and trading are separate packages: neither imports the other.

## Layout

```
packages/base/     the private account helpers both use (notes, recovery, vault fees, chain addresses)
packages/montra/   Montra's ABIs, launch terms and launch encoding (read by the Montra pad and by trading)
packages/launch/   CloakLauncher, CloakLaunchBox, CloakNoteEscrow, the pads, and the launch client
packages/trade/    CloakTradeRouter and the trading account client
packages/sdk/      the aggregator SDK (wraps trade)
services/keeper/   our keeper: sends one-transaction launches (launchFromNote) when they tip their cost
apps/web/          the site (Cloakpad): explore, token pages with private trading, private launch, portfolio, integrate
scripts/           contract builds (solc 0.8.28, optimizer 200, via IR, cancun)
test/              fork tests on Elysium mainnet, and offline checks
docs/              specs
```

## Run

```bash
npm install
```

```bash
npm run typecheck
```

Offline checks (no network):

```bash
npm run test:trade:account && npm run test:launch:keys && npm run test:keeper-http
```

Read-only checks against Elysium mainnet:

```bash
npm run test:sdk
```

Fork tests (fork Elysium mainnet with anvil if installed, else Hardhat):

```bash
npm run test:launch && npm run test:launch:client && npm run test:launch:note && npm run test:trade && npm run test:lost-device
```

Contracts are rebuilt with `npm run build:launch` and `npm run build:trade` (needs solc 0.8.28; set `SOLC` to its
path if it isn't in Hardhat's cache).

The keeper reads its keys from the environment only (`KEEPER_RELAY_KEY`, `KEEPER_SEAT_KEY`), never from files:

```bash
npm run keeper
```

## Where this came from

Built in [PrivacyonElysium](https://github.com/NECOKIZZ/PrivacyonElysium) and moved here on 30 Dec 2026 (from its
commit `53b8d46`). The move changed package names and import paths only; [docs/SPEC-LAUNCHPAD-REPO.md](docs/SPEC-LAUNCHPAD-REPO.md)
records what moved, the checks, and the derivations that must never change. The first Montra-only launcher
(CloakMontraLauncher and CloakFeeBox) was not brought over: it was never deployed, and its code stays in
PrivacyonElysium's history.

MIT licensed.
