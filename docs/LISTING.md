# Listing a launchpad on Cloakpad

Cloakpad lets creators launch on a launchpad from their private balance (their wallet never appears), and lets anyone
buy and sell its tokens privately. Montra and Ascend are live; Kalos is next.

## Ask

Use **Integrate → List your launchpad** on the site, or open the "List a launchpad" issue form in this repository.
The request is a public GitHub issue: include nothing private.

## What a launchpad needs

For **private trading**:

1. Its pools trade on a contract anyone can call (a Uniswap v4 pool on Elysium's PoolManager is ideal: our router
   already trades it).
2. No allowlist on who swaps.
3. Its tokens are ordinary ERC-20s (no transfer tax that breaks a swap).
4. Tokens are paired with HYPE, KNTQ or USDC, the assets Cloak's private vault holds, so a sale can go back to the
   private balance.

For **private launching**, also:

5. Anyone can launch, and the creator (or fee recipient) can be a contract: our launcher, and a fee box that pays the
   creator's private account.

A launchpad missing 5 can still be traded privately.

## What happens next

1. We read the contracts on chain (verified source helps) and answer on the issue.
2. We write an adapter (about 100 lines) and a module in `packages/launch/src/pads/`, and test both on a fork of
   Elysium mainnet.
3. The adapter is queued on the launcher in public and added after 48 hours (docs/SPEC-LAUNCH.md, A.3). Trading
   support is added to `packages/trade` the same way, with its own fork test.

Nothing is asked of the launchpad's own contracts or team beyond answering questions: it works with the launchpad as it
is.
