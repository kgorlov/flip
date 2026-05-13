from __future__ import annotations

import argparse

import joblib
import numpy as np

from src.data_loader import load_config, load_dataset
from src.feature_engineering import FEATURE_COLUMNS, engineer_features
from src.label_builder import build_labels


def summarize(name: str, accepted, target, frame):
    accepted = np.asarray(accepted).astype(bool)
    target = np.asarray(target).astype(int)
    true_positive = int(np.sum(accepted & (target == 1)))
    false_positive = int(np.sum(accepted & (target == 0)))
    false_negative = int(np.sum((~accepted) & (target == 1)))
    precision = true_positive / max(1, true_positive + false_positive)
    selected = frame[accepted]
    return {
        "name": name,
        "total_opportunities": int(len(frame)),
        "accepted_opportunities": int(np.sum(accepted)),
        "rejected_opportunities": int(len(frame) - np.sum(accepted)),
        "precision": precision,
        "false_positives": false_positive,
        "false_negatives": false_negative,
        "average_spread": float(selected["spreadPercent"].mean()) if len(selected) else 0.0,
        "average_opportunity_lifetime": float(selected["spreadPersistenceMs"].mean()) if len(selected) else 0.0,
        "estimated_edge": float((selected["spreadPercent"] - selected["riskScore"] / 100).mean()) if len(selected) else 0.0,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--model", default="models/flip_model.joblib")
    parser.add_argument("--config", default="config.yaml")
    args = parser.parse_args()

    config = load_config(args.config)
    backtest_config = config.get("backtest", {})
    min_rule_score = backtest_config.get("min_rule_score", 60)
    ml_score_threshold = backtest_config.get("ml_score_threshold", 62)
    risk_penalty_threshold = backtest_config.get("risk_penalty_threshold", 60)
    risk_penalty = backtest_config.get("risk_penalty", 35)
    raw = load_dataset(args.dataset)
    frame = engineer_features(build_labels(raw, **config["dataset"]))
    bundle = joblib.load(args.model)
    probabilities = bundle["model"].predict_proba(frame[FEATURE_COLUMNS])[:, 1]

    rule_only = (
        (frame["finalRuleScore"] >= min_rule_score)
        & (frame["spreadPercent"] >= config["dataset"]["min_net_spread"])
        & (frame["liquidityScore"] > config["dataset"]["min_liquidity_score"])
        & (frame["activityScore"] > config["dataset"]["min_activity_score"])
        & (frame["riskScore"] < config["dataset"]["max_risk_score"])
    )
    ml_assisted_score = frame["finalRuleScore"] * 0.7 + probabilities * 100 * 0.3 - np.where(frame["riskScore"] >= risk_penalty_threshold, risk_penalty, 0)
    ml_assisted = rule_only & (ml_assisted_score >= ml_score_threshold)

    for result in [
        summarize("rule_based_only", rule_only, frame["target"], frame),
        summarize("ml_assisted", ml_assisted, frame["target"], frame),
    ]:
        print(result)


if __name__ == "__main__":
    main()
