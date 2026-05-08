from __future__ import annotations

import argparse
import json

import joblib
import numpy as np

from src.feature_engineering import FEATURE_COLUMNS, feature_dict_to_frame


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="models/flip_model.joblib")
    parser.add_argument("--features", required=True, help="JSON object with ML features")
    args = parser.parse_args()

    bundle = joblib.load(args.model)
    features = json.loads(args.features)
    frame = feature_dict_to_frame(features)
    probability = float(bundle["model"].predict_proba(frame[FEATURE_COLUMNS])[:, 1][0])
    confidence = float(np.clip(abs(probability - 0.5) * 2, 0.05, 0.99))
    print(json.dumps({
        "probability": probability,
        "modelVersion": bundle.get("model_version", "unknown"),
        "confidence": confidence,
    }))


if __name__ == "__main__":
    main()
