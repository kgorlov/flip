# FLIP RADAR

Realtime Binance/MEXC crypto spread scanner packaged as a Chrome Extension Manifest V3 app.

FLIP RADAR is not an auto-trading bot, wallet, MetaMask integration, DEX system, withdrawal tool, or custodial product. It is a scanner and analytics dashboard for short-lived spot spread opportunities.

The Sandbox page provides paper trading only. It simulates two-leg flip execution, fees, slippage, partial fills, rejects, and PnL locally. It never sends exchange orders.

## Install

```bash
npm install
```

## Run

```bash
npm run dev
```

The dev script watches and rebuilds the unpacked extension into `dist/`.

## Build

```bash
npm run build
```

## Load In Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select the `dist/` folder.
5. Open FLIP RADAR from the Chrome toolbar.

Chrome 116 or newer is required because the MV3 service worker owns the WebSocket scanner.

## Verification

```bash
npm run typecheck
npm run test
npm run build
```

## Exchange Connectivity

Binance uses public spot WebSocket combined streams for book ticker, aggregate trades, and 24h ticker data. MEXC uses public spot v3 protobuf WebSocket channels for aggregate book ticker, aggregate deals, and limit depth. REST is used only for bootstrap data such as 24h volume and initial depth snapshots.

No private trading endpoints are called. Optional API key fields in Profiles are stored only for profile separation and future scanner context.

## Architecture

The background service worker owns realtime data ingestion and scanning:

- `websocketManager.ts` starts Binance and MEXC connections.
- `heartbeat.ts` keeps WS sessions active inside MV3 constraints.
- `staleConnectionDetector.ts` marks stalled exchange feeds.
- `reconnectManager.ts` applies jittered exponential reconnect throttling.
- `scannerLoop.ts` maintains in-memory normalized market state and emits batched snapshots.
- `messageBus.ts` exposes typed runtime messages to the popup.

The popup is a React HFT-style dashboard. Zustand stores subscribe to background snapshots and keep UI rerenders batched.

## Spread Logic

```ts
spreadPercent = (abs(binancePrice - mexcPrice) / min(binancePrice, mexcPrice)) * 100
```

The spread engine also tracks velocity, acceleration, persistence, and lifetime. Opportunities are rejected until spread persistence exceeds the configured threshold.

## Volatility Logic

The volatility engine uses rolling price points to estimate:

- 1m, 5m, and 15m movement
- ATR-like range percentage
- price velocity
- impulse strength
- volatility expansion

It emits `LOW`, `MEDIUM`, `HIGH`, or `EXTREME`.

## Liquidity And Activity

Liquidity scoring uses orderbook depth, bid/ask gap, estimated slippage, cumulative bid/ask depth, and resilience. Activity scoring uses trades per minute, trade velocity, volume acceleration, orderbook update frequency, and buy/sell pressure.

## Scoring

Final score is clamped to `0..100`:

```ts
finalScore =
  spreadWeight +
  volatilityWeight +
  activityWeight +
  liquidityWeight +
  momentumWeight +
  persistenceWeight -
  riskPenalty
```

Risk penalties include thin books, stale quotes, unstable spreads, weak activity, fake momentum, wide bid/ask gaps, and collapse risk.

## Pro-Grade Decision Layers

FLIP RADAR includes operator tooling commonly expected from stronger arbitrage bot dashboards, but implemented as analytics and paper-trading support:

- 0-fee priority: opportunities with zero taker-fee legs are boosted and shown first.
- Fee profile: each opportunity displays effective two-leg taker fee bps; MEXC spot fees are read from public `exchangeInfo` when available, with conservative defaults as fallback.
- Max leverage view: shows public MEXC contract/default max leverage plus a risk-capped sandbox level based on spread, liquidity, activity, volatility, score, and execution risk.
- Net-edge viability: spread minus two-leg fees, slippage, and risk buffer.
- Breakeven spread: minimum spread needed before a flip is worth watching.
- Confidence score: combines final score, liquidity, activity, persistence, momentum, and risk.
- Reason/blocker lists: explains why an opportunity is executable, watch-only, or rejected.
- Alert center: local in-app alerts based on net edge, confidence, score, liquidity, and risk rules.
- Cooldowns: prevents repeated alerts for the same opportunity.
- Sandbox Auto Flip: optional paper-only loop that refreshes current scanner data, checks net edge/confidence/risk-reward, then records simulated flips.
- Manual sandbox trading: choose any live tracked coin and open/close paper LONG or SHORT positions with margin, leverage, TP/SL and live unrealized PnL.
- Configurable sandbox hotkeys: assign keyboard shortcuts for paper LONG, paper SHORT, close all paper positions, and live chart auto-follow.
- Custom dashboard layout: drag widgets by their handle, hide noisy panels, restore hidden widgets from the Layout bar, and reset the saved layout.
- Sandbox market view: selected manual coin shows Binance/MEXC orderbooks plus a live divergence chart with Binance, MEXC and gap lines.
- TP/SL planner: highlights take-profit and stop-loss spread levels with plus/minus markers for manual review and sandbox execution.
- Exchange orderbooks: Opportunity details show Binance and MEXC bid/ask ladders from the current in-memory depth snapshot.
- Financial result: details include gross spread, execution costs, net edge, expected sandbox PnL, TP/SL result and risk/reward.

These features do not submit real orders.

Fee and leverage data is intentionally configurable. Public fee/leverage data can be incomplete because real fees and maximum leverage may depend on account tier, symbol, contract market, region, and promotions.

## Mock Mode

Mock mode is available in Settings and generates realtime synthetic Binance/MEXC market events through the same scanner pipeline. This is useful for UI checks without live exchange connectivity.

## Sandbox Trading

Sandbox trading is a local paper-trading layer:

- no real orders
- no private API trading calls
- no account balances
- no withdrawals
- no auto execution

Paper trades use the currently visible opportunity, select the buy/sell exchange from the opportunity direction, and simulate:

- notional cap
- execution fees in bps
- slippage in bps
- extra risk slippage
- liquidity-based partial fill ratio
- gross and net PnL
- rejected trades when score/risk rules fail

The Sandbox ledger persists in Chrome/local storage and can be cleared from the UI.

Default sandbox hotkeys:

- `Alt+L` - open paper LONG on the selected coin.
- `Alt+S` - open paper SHORT on the selected coin.
- `Alt+X` - close all open paper positions at current mark prices.
- `Alt+F` - toggle chart auto-follow for the best current live opportunity.

Hotkeys can be changed in Settings. They are local UI controls only and never submit real exchange orders.

## Scripts

- `npm run dev` - watch-build the extension into `dist/`.
- `npm run build` - production extension build.
- `npm run lint` - ESLint check.
- `npm run test` - Vitest engine tests.
- `npm run typecheck` - TypeScript no-emit check.
