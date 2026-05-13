# GitHub Research Notes

This project borrows architecture patterns, not source code, from mature open-source crypto systems:

- Freqtrade: dry-run first, data download, time-based backtesting and explicit risk controls.
- Hummingbot: exchange connectors, cross-exchange strategy separation and connector health as first-class runtime state.
- Arbitradar-style scanners: spread confidence, trade history and replayable scanner output.

Adopted in FLIP RADAR:

- Paper-only AutoFlip runtime that never submits exchange orders.
- Exploratory warmup that records both wins and losses instead of silently waiting forever.
- External dataset import for Binance/MEXC historical candles.
- Time-based ML train/test split to avoid lookahead bias.
- Visible runtime status: warmup, exploring, trading and blocker reasons.

Rejected for now:

- Copying bot execution adapters.
- Using third-party code without license review.
- Live account order placement.
- Cloud dataset upload.
