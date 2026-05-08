from __future__ import annotations

from pathlib import Path

import pandas as pd
import yaml


def load_config(path: str | Path = "config.yaml") -> dict:
    with Path(path).open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def load_dataset(path: str | Path) -> pd.DataFrame:
    dataset_path = Path(path)
    if not dataset_path.exists():
        raise FileNotFoundError(f"Dataset not found: {dataset_path}")
    if dataset_path.suffix.lower() == ".csv":
        frame = pd.read_csv(dataset_path)
    else:
        frame = pd.read_json(dataset_path, lines=True)
    if "timestamp" not in frame.columns:
        raise ValueError("Dataset must contain timestamp")
    return frame.sort_values(["timestamp", "symbol"]).reset_index(drop=True)
