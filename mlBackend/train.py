from __future__ import annotations

import argparse
from pathlib import Path

import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from src.data_loader import load_config, load_dataset
from src.evaluate import evaluate_model
from src.feature_engineering import FEATURE_COLUMNS, engineer_features
from src.label_builder import build_labels
from src.train_lightgbm import train_lightgbm
from src.train_xgboost import train_xgboost


def time_split(frame, test_ratio: float):
    frame = frame.sort_values("timestamp").reset_index(drop=True)
    split_index = max(1, int(len(frame) * (1 - test_ratio)))
    split_index = min(split_index, len(frame) - 1)
    return frame.iloc[:split_index], frame.iloc[split_index:]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--config", default="config.yaml")
    parser.add_argument("--output", default=None)
    parser.add_argument("--skip-xgboost", action="store_true")
    args = parser.parse_args()

    config = load_config(args.config)
    raw = load_dataset(args.dataset)
    labeled = build_labels(raw, **config["dataset"])
    frame = engineer_features(labeled)
    if frame["target"].nunique() < 2:
        raise ValueError("Dataset contains only one target class. Record more live snapshots before training.")

    train_frame, test_frame = time_split(frame, config["training"]["test_ratio"])
    x_train = train_frame[FEATURE_COLUMNS]
    y_train = train_frame["target"]
    x_test = test_frame[FEATURE_COLUMNS]
    y_test = test_frame["target"]

    models = {
        "logistic_regression": make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, class_weight="balanced")),
        "random_forest": RandomForestClassifier(n_estimators=200, min_samples_leaf=4, class_weight="balanced", random_state=42),
    }
    fitted = {}
    metrics = {}

    for name, model in models.items():
        fitted[name] = model.fit(x_train, y_train)
        metrics[name] = evaluate_model(fitted[name], x_test, y_test, config["training"]["precision_top_k"])

    fitted["lightgbm"] = train_lightgbm(x_train, y_train)
    metrics["lightgbm"] = evaluate_model(fitted["lightgbm"], x_test, y_test, config["training"]["precision_top_k"])

    if not args.skip_xgboost:
        fitted["xgboost"] = train_xgboost(x_train, y_train)
        metrics["xgboost"] = evaluate_model(fitted["xgboost"], x_test, y_test, config["training"]["precision_top_k"])

    best_name = max(metrics, key=lambda name: (metrics[name]["precision_at_top_k"], metrics[name]["roc_auc"], metrics[name]["f1"]))
    output = Path(args.output or config["training"]["model_output"])
    output.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "model": fitted[best_name],
        "model_name": best_name,
        "model_version": f"{best_name}-v1",
        "feature_columns": FEATURE_COLUMNS,
        "metrics": metrics,
        "config": config,
    }
    joblib.dump(bundle, output)

    print(f"saved={output}")
    print(f"best_model={best_name}")
    for name, values in metrics.items():
        print(name, values)


if __name__ == "__main__":
    main()
