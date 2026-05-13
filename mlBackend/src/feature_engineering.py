from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLUMNS = [
    "spreadPercent",
    "spreadVelocity",
    "spreadAcceleration",
    "spreadPersistenceMs",
    "orderbookImbalanceDiff",
    "depthDiffUsd",
    "bidAskSpreadDiff",
    "tradesPerSecondDiff",
    "volumeAccelerationDiff",
    "volatilityRegime",
    "momentumStrength",
    "liquidityScore",
    "activityScore",
    "riskScore",
    "latencyDiffMs",
    "finalRuleScore",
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
]


def engineer_features(frame: pd.DataFrame) -> pd.DataFrame:
    data = frame.copy()
    for column in [
        "binanceOrderbookImbalance",
        "mexcOrderbookImbalance",
        "binanceDepthUsd",
        "mexcDepthUsd",
        "binanceBidAskSpread",
        "mexcBidAskSpread",
        "binanceTradesPerSecond",
        "mexcTradesPerSecond",
        "binanceVolumeAcceleration",
        "mexcVolumeAcceleration",
        "volatility1m",
        "volatility5m",
        "volatility15m",
        "latencyBinanceMs",
        "latencyMexcMs",
    ]:
        if column not in data.columns:
            data[column] = 0
    data["orderbookImbalanceDiff"] = data.get("binanceOrderbookImbalance", 0) - data.get("mexcOrderbookImbalance", 0)
    data["depthDiffUsd"] = data.get("binanceDepthUsd", 0) - data.get("mexcDepthUsd", 0)
    data["bidAskSpreadDiff"] = data.get("binanceBidAskSpread", 0) - data.get("mexcBidAskSpread", 0)
    data["tradesPerSecondDiff"] = data.get("binanceTradesPerSecond", 0) - data.get("mexcTradesPerSecond", 0)
    data["volumeAccelerationDiff"] = data.get("binanceVolumeAcceleration", 0) - data.get("mexcVolumeAcceleration", 0)
    data["volatilityRegime"] = data[["volatility1m", "volatility5m", "volatility15m"]].max(axis=1)
    data["latencyDiffMs"] = data.get("latencyBinanceMs", 0) - data.get("latencyMexcMs", 0)
    for column in FEATURE_COLUMNS:
        if column not in data.columns:
            data[column] = 0
    data[FEATURE_COLUMNS] = data[FEATURE_COLUMNS].replace([np.inf, -np.inf], 0).fillna(0)
    return data


def feature_dict_to_frame(features: dict) -> pd.DataFrame:
    frame = pd.DataFrame([features])
    for column in FEATURE_COLUMNS:
        if column not in frame.columns:
            frame[column] = 0
    return frame[FEATURE_COLUMNS].replace([np.inf, -np.inf], 0).fillna(0)
