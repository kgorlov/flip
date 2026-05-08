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
