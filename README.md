# FLIP RADAR

Realtime Binance/MEXC crypto spread scanner packaged as a Chrome Extension Manifest V3 app.

FLIP RADAR currently does not submit real exchange orders, manage wallets, interact with MetaMask, call withdrawals, or custody funds. The live execution surface is intentionally disabled; Auto Flip runs as a sandbox/paper engine over current market data.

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
- Cooldowns: prevents repeated Auto Flip entries on the same symbol.
- Sandbox Auto Flip: optional paper-only loop that refreshes current scanner data, checks net edge, expected profit, confidence, liquidity, activity, persistence, quote age, risk/reward, cooldown, drawdown and loss streak, then records simulated flips.
- Manual sandbox trading: choose any live tracked coin and open/close paper LONG or SHORT positions with margin, leverage, TP/SL and live unrealized PnL.
- Manual block Auto Flip controls: use simple ON/OFF controls for the recurring paper AutoFlip loop.
- App-level Auto Flip runtime: paper AutoFlip is mounted at the app level, not inside the Sandbox page, so it keeps scanning the latest live snapshot while the extension UI is open.
- Market auto-tune: Settings can derive paper AutoFlip rules from current live market conditions, including average spread, activity, liquidity and high-risk rate.
- Rule-based Auto Flip ranking: deterministic candidate scoring prioritizes 0-fee routes, positive net edge, high confidence, healthy liquidity/activity, spread persistence, momentum, and usable leverage.
- Profit guard: Auto Flip forward-testing only accepts candidates above a minimum expected USDT edge and pauses when the paper ledger hits configured drawdown or loss-streak limits.
- Configurable sandbox hotkeys: assign keyboard shortcuts for paper LONG, paper SHORT, close all paper positions, and live chart auto-follow.
- Custom dashboard layout: drag widgets by their handle, hide noisy panels, restore hidden widgets from the Layout bar, and reset the saved layout.
- Sandbox market view: selected manual coin shows Binance/MEXC orderbooks plus a live divergence chart with Binance, MEXC and gap lines.
- TP/SL planner: highlights take-profit and stop-loss spread levels with plus/minus markers for manual review and sandbox execution.
- Exchange orderbooks: the Sandbox market panel shows Binance and MEXC bid/ask ladders from the current in-memory depth snapshot.
- Financial result: Sandbox summary cards show equity, net PnL, AutoFlip PnL, win rate and open positions without showing the old execution queue or trade ledger.

These features do not submit real orders.

Fee and leverage data is intentionally configurable. Public fee/leverage data can be incomplete because real fees and maximum leverage may depend on account tier, symbol, contract market, region, and promotions.

## Mock Mode

Mock mode is available in Settings and generates realtime synthetic Binance/MEXC market events through the same scanner pipeline. This is useful for UI checks without live exchange connectivity.

## ML Scoring

FLIP RADAR includes an optional local ML scoring layer. It predicts opportunity quality only:

- probability that the spread survives another 1-3 seconds
- probability that the opportunity remains executable
- probability that the spread collapses
- short-horizon quality score for ranking

It does not predict buy/sell direction, guaranteed profit, or a trading signal. ML cannot trigger Auto Flip by itself and cannot override Risk Engine rejection. If risk is `HIGH`, orderbook health is `BAD`, or the rule layer rejects the candidate, ML can only lower or annotate the score.

ML scoring is combined as:

```ts
combinedScore = ruleBasedScore * ruleWeight + modelScore * mlWeight - riskPenalty
```

Defaults are `0.7` rule weight and `0.3` ML weight. If the model server is unavailable, FLIP RADAR falls back gracefully to rule/mock scoring and the scanner continues normally.

## Dataset Recording

Dataset recording is explicit and local. Use the `ML` page:

- Start Recording
- Stop Recording
- Export JSONL
- Export CSV
- Clear Dataset
- Test Model Server

Rows are stored locally as market snapshots with spread, orderbook, liquidity, activity, momentum, latency, risk and final rule score fields. JSONL is used for development, CSV export is available, and the record schema is Parquet-ready for a later backend pipeline.

No cloud upload is enabled by default.

## ML Backend

The backend lives in `mlBackend/` and runs locally.

```bash
cd mlBackend
python -m venv .venv
```

Windows:

```bash
.venv\Scripts\activate
```

Linux/macOS:

```bash
source .venv/bin/activate
```

Install and train:

```bash
pip install -r requirements.txt
python train.py --dataset ../data/dataset.jsonl
```

Run model server:

```bash
python model_server.py
```

Server endpoints:

- `GET http://localhost:8765/health`
- `POST http://localhost:8765/predict`

Training uses a time-based train/test split, not random split. This matters because market data is temporal; random split leaks future regimes into train data and creates lookahead bias. The training script builds labels from future horizons, trains Logistic Regression and Random Forest baselines, then trains LightGBM as the main model and XGBoost as an optional model. Metrics include accuracy, precision, recall, F1, ROC-AUC and precision@topK.

Backtest:

```bash
python backtest.py --dataset ../data/dataset.jsonl --model models/flip_model.joblib
```

Backtest compares rule-only ranking with ML-assisted ranking and prints accepted/rejected opportunities, precision, false positives, false negatives, average spread, average opportunity lifetime and estimated edge.

Why not real auto trading yet: before any live execution, the system needs execution adapters, exchange-specific order validation, kill switch, idempotency keys, balance/risk limits, account-tier fee validation, reconciliation, and a long paper-forward test. The current ML layer is only a ranking and quality-prediction layer.

### External datasets

The ML backend can also pretrain from public exchange files, so you do not have to start with an empty local recorder:

- Binance Data Vision: official public spot klines/trades/aggTrades archives.
- MEXC Historical Market Data: official downloadable market-data CSV files when available.
- Paid depth vendors such as Crypto Lake/Tardis-style feeds can be used later for orderbook-grade labels if their license allows it.

Convert Binance + MEXC candle files into FLIP RADAR JSONL:

```bash
cd mlBackend
python import_external_dataset.py ^
  --symbol BTCUSDT ^
  --binance "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2025-01.zip" ^
  --mexc "../data/mexc/BTCUSDT-1m-2025-01.csv" ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

Lead-lag datasets are built from two synchronized files: one Binance file and one MEXC file for the same symbol and interval. Binance is treated as the reference market; the label is positive when MEXC catches up toward the Binance-led gap within the training horizon. These converted files approximate liquidity, activity and risk from candles. They are useful for pretraining and smoke tests; live FLIP RADAR recording is still the better source for orderbook imbalance, latency and execution-quality labels.

For a stronger dataset, use several coins in one manifest:

```bash
cd mlBackend
python import_external_dataset.py ^
  --manifest datasets_manifest.example.csv ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

## Sandbox Trading

Sandbox trading is a local paper-trading layer:

- no real orders
- no private API trading calls
- no account balances
- no withdrawals
- no real exchange execution

AutoFlip paper trades use current live scanner candidates, select the buy/sell exchange from the opportunity direction, and simulate:

- notional cap
- execution fees in bps
- slippage in bps
- extra risk slippage
- liquidity-based partial fill ratio
- gross and net PnL
- rejected trades when score/risk rules fail

Paper results persist in Chrome/local storage for PnL, guard state and training, but the old Paper execution queue and Paper trade ledger are hidden from the Sandbox UI.

Auto Flip can run against the live market feed while still remaining paper-only. The current MEXC lead-lag mode trades only on MEXC while using Binance as the faster reference market. When Binance is above MEXC it simulates a MEXC long; when Binance is below MEXC it simulates a MEXC short. The ML layer can rank these paper candidates by lead-lag quality, but it cannot place real orders or guarantee real or simulated profit. Profit guard pauses the loop on configured drawdown or loss streak.

Sandbox rules live in Settings, not on the Sandbox trading surface. Use Settings -> Sandbox rules to adjust notional, fees, slippage, cooldown, minimum net edge, confidence, liquidity/activity thresholds, persistence, quote age and profit guard. The `Auto-tune market` button reads the current live scanner snapshot and updates both scanner filters and paper AutoFlip rules: min spread, activity, liquidity, trades/min, volume, scan interval, persistence, slippage, notional sizing, cooldown and profit guard. Auto-tune applies a defensive, balanced or aggressive paper profile. It never enables real exchange execution.

When AutoFlip is switched `ON`, FLIP RADAR starts a fresh paper session, applies an exploratory profit-seeking sandbox profile, and immediately runs a warmup scan. Old AutoFlip losses no longer block a new session. The profile lowers soft gates such as final score, confidence, liquidity/activity, persistence and cooldown so the sandbox can open paper flips. In warmup it may also paper-trade risky candidates to learn from both profit and loss. Hard gates remain only for invalid prices, zero spread and strongly stale quotes.

Manual LONG/SHORT paper positions do not charge fees by default, so opening and closing at the same mark price leaves equity unchanged. Enable `Manual fees` in Settings when you want manual positions to include entry and exit fee simulation. AutoFlip/two-leg flip simulations still include their configured execution costs.

The `Train AutoFlip` button learns from filled AutoFlip paper trades. It adjusts paper notional, cooldown, minimum edge, confidence, liquidity, activity, persistence, expected profit and profit-guard limits from actual sandbox PnL, win rate, profit factor, drawdown and loss streak. It also ranks symbols as HOT/NEUTRAL/COLD, boosts hot symbols and blocks repeatedly losing symbols from automatic paper ranking. This is still paper-only optimization and does not promise profit.

When `Start auto` is pressed in Sandbox, FLIP RADAR now applies a live market auto-tune before enabling the loop. AutoFlip reads both filtered scanner opportunities and live market rows, so paper mode can still diagnose and trade a candidate when the main opportunity table is empty because scanner filters are too strict. Blocked candidates show their main blocker reason in the AutoFlip panel.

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
