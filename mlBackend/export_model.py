from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="models/flip_model.joblib")
    parser.add_argument("--output", default="models/model_metadata.json")
    args = parser.parse_args()

    bundle = joblib.load(args.model)
    metadata = {
        "modelVersion": bundle.get("model_version", "unknown"),
        "modelName": bundle.get("model_name", "unknown"),
        "features": bundle.get("feature_columns", []),
        "metrics": bundle.get("metrics", {}),
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"exported={output}")


if __name__ == "__main__":
    main()
