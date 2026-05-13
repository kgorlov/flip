# External Datasets

FLIP RADAR can train from locally recorded JSONL snapshots or from public historical exchange data converted into the same JSONL shape.

## Recommended Sources

- Binance Data Vision: official public spot klines, trades and aggTrades archives.
- MEXC Historical Market Data: official market-data downloads for spot/futures files when available.
- Crypto Lake / Tardis-style orderbook vendors: useful for depth-aware research, usually paid or license-restricted.

Do not copy GitHub bot code into this repo unless the license is compatible and attribution is added. Use public projects for architecture ideas only.

## Convert Binance + MEXC Klines

Example with a Binance Data Vision URL and a MEXC CSV you downloaded manually:

```bash
python import_external_dataset.py ^
  --symbol BTCUSDT ^
  --binance "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2025-01.zip" ^
  --mexc "../data/mexc/BTCUSDT-1m-2025-01.csv" ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
```

Then train:

```bash
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

`lead-lag` mode is the recommended mode for the current sandbox AutoFlip. It builds paired rows from both exchanges and adds features like Binance returns, MEXC returns, signed lag spread, lead strength, catch-up target, and stop movement. The label is `1` when MEXC catches up toward the Binance-led gap within the horizon and execution quality remains acceptable.

Use `--mode spread` only when you want the older generic cross-exchange spread-survival dataset.

The converter creates approximated liquidity/activity/risk fields from candles. It is good for pretraining and smoke tests, but live dataset recording is still better for orderbook-sensitive scoring.

## Convert Many Coins

Lead-lag signals are sparse, so a single coin is usually not enough. Put several Binance/MEXC file pairs into a manifest:

```csv
symbol,binance,mexc
BTCUSDT,https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2025-01.zip,../data/mexc/BTCUSDT-1m-2025-01.csv
ETHUSDT,https://data.binance.vision/data/spot/monthly/klines/ETHUSDT/1m/ETHUSDT-1m-2025-01.zip,../data/mexc/ETHUSDT-1m-2025-01.csv
SOLUSDT,https://data.binance.vision/data/spot/monthly/klines/SOLUSDT/1m/SOLUSDT-1m-2025-01.zip,../data/mexc/SOLUSDT-1m-2025-01.csv
```

Then convert everything into one training file:

```bash
python import_external_dataset.py ^
  --manifest datasets_manifest.example.csv ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
```

The importer skips broken/missing pairs and prints per-symbol row counts plus target rate. More symbols and more months generally make the model less overfit to one market regime.
