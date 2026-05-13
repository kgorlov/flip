# FLIP RADAR ML Backend

Local-only ML backend for opportunity quality scoring. It predicts whether a spread opportunity is likely to remain executable over a short horizon. It does not place trades and must not override the Risk Engine.

## Setup

```bash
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

Install:

```bash
pip install -r requirements.txt
```

## Train

```bash
python train.py --dataset ../data/dataset.jsonl
```

The split is time-based, not random, to reduce lookahead bias.

For the current MEXC lead-lag AutoFlip logic, prefer a paired Binance + MEXC dataset:

```bash
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

## External Public Datasets

You can pretrain from official exchange files before collecting your own live FLIP RADAR snapshots.

```bash
python import_external_dataset.py ^
  --symbol BTCUSDT ^
  --binance "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2025-01.zip" ^
  --mexc "../data/mexc/BTCUSDT-1m-2025-01.csv" ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

Lead-lag mode labels whether MEXC moved toward the Binance-led price gap after the selected horizon. Binance is used as the reference market; the simulated trade is still only on MEXC. See `DATASETS.md` for source notes. Candle-derived datasets are useful for pretraining and testing, but live FLIP RADAR recordings are still better for orderbook and latency features.

For many coins, use a CSV/JSON manifest and build one combined dataset:

```bash
python import_external_dataset.py ^
  --manifest datasets_manifest.example.csv ^
  --mode lead-lag ^
  --output "../data/external_lead_lag_dataset.jsonl"
python train.py --dataset ../data/external_lead_lag_dataset.jsonl --config config_lead_lag.yaml
```

## Serve

```bash
python model_server.py
```

Endpoints:

- `GET /health`
- `POST /predict`

Request:

```json
{"features":{"spreadPercent":1.2,"liquidityScore":80}}
```

Response:

```json
{"probability":0.74,"modelVersion":"lightgbm-v1","confidence":0.81}
```

## Backtest

```bash
python backtest.py --dataset ../data/dataset.jsonl --model models/flip_model.joblib
```
