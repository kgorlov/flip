from __future__ import annotations

import pandas as pd


def build_labels(
    frame: pd.DataFrame,
    horizon_ms: int = 2000,
    min_net_spread: float = 0.3,
    min_liquidity_score: float = 55,
    min_activity_score: float = 55,
    max_risk_score: float = 60,
) -> pd.DataFrame:
    if "target" in frame.columns:
        data = frame.sort_values(["symbol", "timestamp"]).copy()
        data["target"] = data["target"].astype(int)
        if "labelReason" not in data.columns:
            data["labelReason"] = "provided target"
        if "horizonMs" not in data.columns:
            data["horizonMs"] = horizon_ms
        return data.reset_index(drop=True)

    data = frame.sort_values(["symbol", "timestamp"]).copy()
    labels: list[int] = []
    reasons: list[str] = []
    by_symbol = {symbol: group for symbol, group in data.groupby("symbol", sort=False)}

    for _, row in data.iterrows():
        group = by_symbol[row["symbol"]]
        future = group[group["timestamp"] >= row["timestamp"] + horizon_ms].head(1)
        if future.empty:
            labels.append(0)
            reasons.append("missing future")
            continue
        item = future.iloc[0]
        if item["spreadPercent"] < min_net_spread:
            labels.append(0)
            reasons.append("spread below threshold")
        elif item["liquidityScore"] <= min_liquidity_score:
            labels.append(0)
            reasons.append("liquidity below threshold")
        elif item["activityScore"] <= min_activity_score:
            labels.append(0)
            reasons.append("activity below threshold")
        elif item["riskScore"] >= max_risk_score:
            labels.append(0)
            reasons.append("risk too high")
        elif item["spreadPercent"] < row["spreadPercent"] * 0.38:
            labels.append(0)
            reasons.append("spread collapsed")
        else:
            labels.append(1)
            reasons.append("survived horizon")

    data["target"] = labels
    data["labelReason"] = reasons
    data["horizonMs"] = horizon_ms
    return data.reset_index(drop=True)
