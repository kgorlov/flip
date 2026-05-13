from __future__ import annotations

import io
import json
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd


KLINE_COLUMNS = [
    "open_time",
    "open",
    "high",
    "low",
    "close",
    "volume",
    "close_time",
    "quote_volume",
    "trades",
    "taker_buy_base",
    "taker_buy_quote",
    "ignore",
]

DATASET_COLUMNS = [
    "timestamp",
    "symbol",
    "binancePrice",
    "mexcPrice",
    "spreadPercent",
    "spreadVelocity",
    "spreadAcceleration",
    "spreadPersistenceMs",
    "binanceBidAskSpread",
    "mexcBidAskSpread",
    "binanceOrderbookImbalance",
    "mexcOrderbookImbalance",
    "binanceDepthUsd",
    "mexcDepthUsd",
    "binanceTradesPerSecond",
    "mexcTradesPerSecond",
    "binanceVolumeAcceleration",
    "mexcVolumeAcceleration",
    "priceVelocity1s",
    "priceVelocity5s",
    "volatility1m",
    "volatility5m",
    "volatility15m",
    "liquidityScore",
    "activityScore",
    "momentumStrength",
    "riskScore",
    "latencyBinanceMs",
    "latencyMexcMs",
    "finalRuleScore",
]

LEAD_LAG_COLUMNS = [
    *DATASET_COLUMNS,
    "leadLagSide",
    "leadLagSignal",
    "binanceReturn1",
    "binanceReturn3",
    "binanceReturn5",
    "mexcReturn1",
    "mexcReturn3",
    "mexcReturn5",
    "lagSpreadSigned",
    "lagSpreadAbs",
    "lagSpreadVelocity",
    "lagSpreadAcceleration",
    "leadStrength",
    "mexcCatchupVelocity",
    "volumeRatio",
    "tradeCountRatio",
    "volatilityDiff",
    "catchupTargetPercent",
    "stopMovePercent",
    "target",
    "labelReason",
    "horizonMs",
]


def _is_url(value: str) -> bool:
    return value.startswith("http://") or value.startswith("https://")


def _materialize(path_or_url: str | Path) -> Path:
    path_text = str(path_or_url)
    if not _is_url(path_text):
        path = Path(path_text)
        if not path.exists():
            raise FileNotFoundError(f"Dataset file not found: {path}")
        return path

    suffix = Path(path_text.split("?")[0]).suffix or ".csv"
    handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    with urllib.request.urlopen(path_text, timeout=60) as response:
        handle.write(response.read())
    handle.close()
    return Path(handle.name)


def _read_csv_or_zip(path_or_url: str | Path) -> pd.DataFrame:
    path = _materialize(path_or_url)
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as archive:
            csv_names = [name for name in archive.namelist() if name.lower().endswith(".csv")]
            if not csv_names:
                raise ValueError(f"No CSV file found inside {path}")
            with archive.open(csv_names[0]) as raw:
                payload = raw.read()
        return pd.read_csv(io.BytesIO(payload), header=None)
    return pd.read_csv(path)


def _timestamp_to_ms(value: float | int) -> int:
    number = float(value)
    if number > 10**17:
        return int(number / 1_000_000)
    if number > 10**14:
        return int(number / 1_000)
    if number < 10**11:
        return int(number * 1_000)
    return int(number)


def _coerce_kline_columns(frame: pd.DataFrame) -> pd.DataFrame:
    data = frame.copy()
    lower_columns = {str(column).strip().lower().replace(" ", "_"): column for column in data.columns}
    if "open_time" in lower_columns or "timestamp" in lower_columns:
        rename_map = {
            lower_columns.get("open_time", lower_columns.get("timestamp")): "open_time",
            lower_columns.get("open"): "open",
            lower_columns.get("high"): "high",
            lower_columns.get("low"): "low",
            lower_columns.get("close"): "close",
            lower_columns.get("volume"): "volume",
            lower_columns.get("quote_volume", lower_columns.get("quote_asset_volume")): "quote_volume",
            lower_columns.get("trades", lower_columns.get("number_of_trades")): "trades",
        }
        data = data.rename(columns={key: value for key, value in rename_map.items() if key is not None})
    else:
        data = data.iloc[:, : min(len(data.columns), len(KLINE_COLUMNS))]
        data.columns = KLINE_COLUMNS[: len(data.columns)]

    required = ["open_time", "open", "high", "low", "close", "volume"]
    missing = [column for column in required if column not in data.columns]
    if missing:
        raise ValueError(f"Kline dataset is missing columns: {', '.join(missing)}")
    if "quote_volume" not in data.columns:
        data["quote_volume"] = pd.to_numeric(data["close"], errors="coerce") * pd.to_numeric(data["volume"], errors="coerce")
    if "trades" not in data.columns:
        data["trades"] = 0
    return data


def load_kline_dataset(path_or_url: str | Path, exchange: str, symbol: str | None = None) -> pd.DataFrame:
    raw = _coerce_kline_columns(_read_csv_or_zip(path_or_url))
    data = pd.DataFrame(
        {
            "timestamp": raw["open_time"].map(_timestamp_to_ms),
            "symbol": (symbol or "UNKNOWN").upper(),
            f"{exchange}Close": pd.to_numeric(raw["close"], errors="coerce"),
            f"{exchange}High": pd.to_numeric(raw["high"], errors="coerce"),
            f"{exchange}Low": pd.to_numeric(raw["low"], errors="coerce"),
            f"{exchange}Volume": pd.to_numeric(raw["volume"], errors="coerce").fillna(0),
            f"{exchange}QuoteVolume": pd.to_numeric(raw["quote_volume"], errors="coerce").fillna(0),
            f"{exchange}Trades": pd.to_numeric(raw["trades"], errors="coerce").fillna(0),
        }
    )
    return data.dropna(subset=[f"{exchange}Close"]).sort_values(["symbol", "timestamp"]).reset_index(drop=True)


def _score(series: pd.Series, low: float, high: float) -> pd.Series:
    return ((series - low) / max(1e-9, high - low) * 100).clip(0, 100)


def _persistence_ms(spread: Iterable[float], timestamps: Iterable[int], threshold: float) -> list[int]:
    persisted: list[int] = []
    start: int | None = None
    previous = 0
    for value, timestamp in zip(spread, timestamps):
        if value >= threshold:
            start = timestamp if start is None else start
            previous = int(timestamp - start)
        else:
            start = None
            previous = 0
        persisted.append(previous)
    return persisted


def build_flip_dataset(
    binance: pd.DataFrame,
    mexc: pd.DataFrame,
    tolerance_ms: int = 1_000,
    min_persistence_spread: float = 0.05,
) -> pd.DataFrame:
    left = binance.sort_values("timestamp")
    right = mexc.sort_values("timestamp")
    symbols = sorted(set(left["symbol"]).intersection(set(right["symbol"])))
    merged_frames = []

    for symbol in symbols:
        symbol_left = left[left["symbol"] == symbol]
        symbol_right = right[right["symbol"] == symbol]
        merged = pd.merge_asof(
            symbol_left,
            symbol_right,
            on="timestamp",
            by="symbol",
            tolerance=tolerance_ms,
            direction="nearest",
        ).dropna(subset=["binanceClose", "mexcClose"])
        if not merged.empty:
            merged_frames.append(merged)

    if not merged_frames:
        raise ValueError("No overlapping Binance/MEXC rows found. Check symbol, interval and timestamps.")

    data = pd.concat(merged_frames, ignore_index=True).sort_values(["symbol", "timestamp"]).reset_index(drop=True)
    min_price = data[["binanceClose", "mexcClose"]].min(axis=1).clip(lower=1e-12)
    data["spreadPercent"] = (data["binanceClose"] - data["mexcClose"]).abs() / min_price * 100
    data["dtSeconds"] = data.groupby("symbol")["timestamp"].diff().fillna(60_000).clip(lower=1) / 1000
    data["spreadVelocity"] = data.groupby("symbol")["spreadPercent"].diff().fillna(0) / data["dtSeconds"]
    data["spreadAcceleration"] = data.groupby("symbol")["spreadVelocity"].diff().fillna(0) / data["dtSeconds"]
    persistence = pd.Series(0, index=data.index, dtype="int64")
    for _, frame in data.groupby("symbol", sort=False):
        persistence.loc[frame.index] = _persistence_ms(
            frame["spreadPercent"],
            frame["timestamp"],
            min_persistence_spread,
        )
    data["spreadPersistenceMs"] = persistence

    data["binanceBidAskSpread"] = ((data["binanceHigh"] - data["binanceLow"]).abs() / data["binanceClose"].clip(lower=1e-12) * 100 * 0.12).clip(0, 2)
    data["mexcBidAskSpread"] = ((data["mexcHigh"] - data["mexcLow"]).abs() / data["mexcClose"].clip(lower=1e-12) * 100 * 0.16).clip(0, 2.5)
    data["binanceDepthUsd"] = data.groupby("symbol")["binanceQuoteVolume"].transform(lambda series: series.rolling(5, min_periods=1).mean())
    data["mexcDepthUsd"] = data.groupby("symbol")["mexcQuoteVolume"].transform(lambda series: series.rolling(5, min_periods=1).mean())
    data["binanceTradesPerSecond"] = data["binanceTrades"] / data["dtSeconds"]
    data["mexcTradesPerSecond"] = data["mexcTrades"] / data["dtSeconds"]
    data["binanceVolumeAcceleration"] = data.groupby("symbol")["binanceQuoteVolume"].pct_change().replace([np.inf, -np.inf], 0).fillna(0)
    data["mexcVolumeAcceleration"] = data.groupby("symbol")["mexcQuoteVolume"].pct_change().replace([np.inf, -np.inf], 0).fillna(0)
    mid = (data["binanceClose"] + data["mexcClose"]) / 2
    data["priceVelocity1s"] = mid.groupby(data["symbol"]).pct_change().fillna(0) * 100
    data["priceVelocity5s"] = mid.groupby(data["symbol"]).pct_change(5).fillna(0) * 100
    candle_range = (
        ((data["binanceHigh"] - data["binanceLow"]).abs() / data["binanceClose"].clip(lower=1e-12))
        + ((data["mexcHigh"] - data["mexcLow"]).abs() / data["mexcClose"].clip(lower=1e-12))
    ) * 50
    data["volatility1m"] = candle_range.clip(0, 100)
    data["volatility5m"] = candle_range.groupby(data["symbol"]).transform(lambda series: series.rolling(5, min_periods=1).mean()).clip(0, 100)
    data["volatility15m"] = candle_range.groupby(data["symbol"]).transform(lambda series: series.rolling(15, min_periods=1).mean()).clip(0, 100)
    depth_min = data[["binanceDepthUsd", "mexcDepthUsd"]].min(axis=1)
    activity = (data["binanceTradesPerSecond"] + data["mexcTradesPerSecond"]) / 2
    data["liquidityScore"] = _score(np.log1p(depth_min), 6.5, 13.5)
    data["activityScore"] = _score(np.log1p(activity), 0.1, 4.0)
    data["momentumStrength"] = (
        data["spreadVelocity"].abs() * 14
        + data["priceVelocity5s"].abs() * 8
        + data["activityScore"] * 0.28
    ).clip(0, 100)
    data["riskScore"] = (
        100
        - data["liquidityScore"] * 0.45
        - data["activityScore"] * 0.25
        + data["spreadPercent"].clip(0, 5) * 4
        + data[["binanceBidAskSpread", "mexcBidAskSpread"]].max(axis=1) * 8
    ).clip(0, 100)
    data["finalRuleScore"] = (
        data["spreadPercent"].clip(0, 3) / 3 * 35
        + data["liquidityScore"] * 0.22
        + data["activityScore"] * 0.18
        + data["momentumStrength"] * 0.15
        + (100 - data["riskScore"]) * 0.1
    ).clip(0, 100)
    data["binanceOrderbookImbalance"] = 0
    data["mexcOrderbookImbalance"] = 0
    data["latencyBinanceMs"] = 0
    data["latencyMexcMs"] = 0

    output = data.rename(columns={"binanceClose": "binancePrice", "mexcClose": "mexcPrice"})
    return output[DATASET_COLUMNS].replace([np.inf, -np.inf], 0).fillna(0).reset_index(drop=True)


def _forward_value(group: pd.DataFrame, column: str, horizon_steps: int) -> pd.Series:
    return group[column].shift(-horizon_steps)


def build_lead_lag_dataset(
    binance: pd.DataFrame,
    mexc: pd.DataFrame,
    tolerance_ms: int = 1_000,
    horizon_steps: int = 3,
    catchup_ratio: float = 0.55,
    stop_ratio: float = 0.45,
    min_lead_move_percent: float = 0.02,
    min_lag_spread_percent: float = 0.015,
) -> pd.DataFrame:
    base = build_flip_dataset(
        binance,
        mexc,
        tolerance_ms=tolerance_ms,
        min_persistence_spread=min_lag_spread_percent,
    )
    data = base.sort_values(["symbol", "timestamp"]).reset_index(drop=True)
    group = data.groupby("symbol", sort=False)

    data["binanceReturn1"] = group["binancePrice"].pct_change(1).fillna(0) * 100
    data["binanceReturn3"] = group["binancePrice"].pct_change(3).fillna(0) * 100
    data["binanceReturn5"] = group["binancePrice"].pct_change(5).fillna(0) * 100
    data["mexcReturn1"] = group["mexcPrice"].pct_change(1).fillna(0) * 100
    data["mexcReturn3"] = group["mexcPrice"].pct_change(3).fillna(0) * 100
    data["mexcReturn5"] = group["mexcPrice"].pct_change(5).fillna(0) * 100
    data["lagSpreadSigned"] = (data["binancePrice"] - data["mexcPrice"]) / data["mexcPrice"].clip(lower=1e-12) * 100
    data["lagSpreadAbs"] = data["lagSpreadSigned"].abs()
    data["lagSpreadVelocity"] = group["lagSpreadSigned"].diff().fillna(0)
    data["lagSpreadAcceleration"] = group["lagSpreadVelocity"].diff().fillna(0)
    data["leadLagSignal"] = np.where(data["lagSpreadSigned"] >= 0, 1, -1)
    data["leadLagSide"] = np.where(data["leadLagSignal"] >= 0, "MEXC_LONG", "MEXC_SHORT")
    data["leadStrength"] = (
        data["binanceReturn1"].abs() * 28
        + data["binanceReturn3"].abs() * 18
        + (data["binanceReturn3"].abs() - data["mexcReturn3"].abs()).clip(lower=0) * 25
        + data["lagSpreadAbs"] * 12
    ).clip(0, 100)
    data["mexcCatchupVelocity"] = (
        data["mexcReturn1"] * data["leadLagSignal"]
        - data["binanceReturn1"] * data["leadLagSignal"]
    )
    data["volumeRatio"] = data["binanceDepthUsd"] / data["mexcDepthUsd"].clip(lower=1)
    data["tradeCountRatio"] = data["binanceTradesPerSecond"] / data["mexcTradesPerSecond"].clip(lower=1e-9)
    data["volatilityDiff"] = data["volatility1m"] - data["volatility5m"]
    data["catchupTargetPercent"] = data["lagSpreadAbs"] * catchup_ratio
    data["stopMovePercent"] = data["lagSpreadAbs"] * stop_ratio

    future_mexc = group["mexcPrice"].shift(-horizon_steps)
    future_binance = group["binancePrice"].shift(-horizon_steps)
    entry_mexc = data["mexcPrice"]
    side = data["leadLagSignal"]
    mexc_move_percent = ((future_mexc - entry_mexc) / entry_mexc.clip(lower=1e-12) * 100) * side
    binance_followthrough_percent = ((future_binance - data["binancePrice"]) / data["binancePrice"].clip(lower=1e-12) * 100) * side
    spread_after = ((future_binance - future_mexc) / future_mexc.clip(lower=1e-12) * 100).abs()
    caught_up = mexc_move_percent >= data["catchupTargetPercent"]
    stopped = mexc_move_percent <= -data["stopMovePercent"]
    has_signal = (
        (data["lagSpreadAbs"] >= min_lag_spread_percent)
        & ((data["binanceReturn1"].abs() >= min_lead_move_percent) | (data["binanceReturn3"].abs() >= min_lead_move_percent))
    )
    healthy = (data["liquidityScore"] >= 10) & (data["activityScore"] >= 10) & (data["riskScore"] < 98)
    target = has_signal & healthy & caught_up & (~stopped) & (spread_after <= data["lagSpreadAbs"] * 0.85)
    data["target"] = target.fillna(False).astype(int)
    data["labelReason"] = np.select(
        [
            future_mexc.isna(),
            ~has_signal,
            ~healthy,
            stopped,
            caught_up & target,
            caught_up,
        ],
        [
            "missing future",
            "weak lead-lag signal",
            "execution quality too weak",
            "mexc moved against signal",
            "mexc caught up to binance",
            "catchup without enough spread compression",
        ],
        default="mexc did not catch up",
    )
    data["horizonMs"] = horizon_steps * data.groupby("symbol")["timestamp"].diff().fillna(60_000).clip(lower=1).astype(int)
    data["spreadVelocity"] = data["lagSpreadVelocity"]
    data["spreadAcceleration"] = data["lagSpreadAcceleration"]
    data["momentumStrength"] = data[["momentumStrength", "leadStrength"]].max(axis=1)
    data["finalRuleScore"] = (
        data["leadStrength"] * 0.32
        + data["lagSpreadAbs"].clip(0, 1.5) / 1.5 * 26
        + data["liquidityScore"] * 0.16
        + data["activityScore"] * 0.14
        + (100 - data["riskScore"]) * 0.12
    ).clip(0, 100)

    return data[LEAD_LAG_COLUMNS].replace([np.inf, -np.inf], 0).fillna(0).reset_index(drop=True)


def write_jsonl(frame: pd.DataFrame, path: str | Path) -> Path:
    output = Path(path)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8") as handle:
        for record in frame.to_dict(orient="records"):
            handle.write(json.dumps(record, separators=(",", ":")) + "\n")
    return output
