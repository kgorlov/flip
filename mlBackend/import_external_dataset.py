from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import pandas as pd

from src.external_data import build_flip_dataset, build_lead_lag_dataset, load_kline_dataset, write_jsonl


def load_manifest(path: str | Path) -> list[dict[str, str]]:
    manifest_path = Path(path)
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifest file not found: {manifest_path}")

    if manifest_path.suffix.lower() == ".json":
        payload = json.loads(manifest_path.read_text(encoding="utf-8"))
        rows = payload["pairs"] if isinstance(payload, dict) and "pairs" in payload else payload
        if not isinstance(rows, list):
            raise ValueError("JSON manifest must be a list or an object with a 'pairs' list")
        return [
            {
                "symbol": str(row["symbol"]),
                "binance": str(row["binance"]),
                "mexc": str(row["mexc"]),
            }
            for row in rows
        ]

    with manifest_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"symbol", "binance", "mexc"}
        if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
            raise ValueError("CSV manifest must have columns: symbol,binance,mexc")
        return [
            {
                "symbol": row["symbol"],
                "binance": row["binance"],
                "mexc": row["mexc"],
            }
            for row in reader
            if row.get("symbol") and row.get("binance") and row.get("mexc")
        ]


def convert_pair(args: argparse.Namespace, symbol: str, binance_path: str, mexc_path: str) -> pd.DataFrame:
    symbol = symbol.upper()
    binance = load_kline_dataset(binance_path, "binance", symbol)
    mexc = load_kline_dataset(mexc_path, "mexc", symbol)
    if args.mode == "lead-lag":
        return build_lead_lag_dataset(
            binance,
            mexc,
            tolerance_ms=args.tolerance_ms,
            horizon_steps=args.horizon_steps,
            catchup_ratio=args.catchup_ratio,
            stop_ratio=args.stop_ratio,
            min_lead_move_percent=args.min_lead_move_percent,
            min_lag_spread_percent=args.min_lag_spread_percent,
        )
    return build_flip_dataset(
        binance,
        mexc,
        tolerance_ms=args.tolerance_ms,
        min_persistence_spread=args.min_persistence_spread,
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Convert one or many external Binance/MEXC kline CSV or ZIP files into FLIP RADAR JSONL training snapshots."
    )
    parser.add_argument("--symbol", help="Shared symbol, for example BTCUSDT")
    parser.add_argument("--binance", help="Binance Data Vision CSV/ZIP file or HTTPS URL")
    parser.add_argument("--mexc", help="MEXC historical CSV/ZIP file or HTTPS URL")
    parser.add_argument("--manifest", help="CSV/JSON file with rows: symbol,binance,mexc")
    parser.add_argument("--output", default="../data/external_flip_dataset.jsonl")
    parser.add_argument("--tolerance-ms", type=int, default=1_000)
    parser.add_argument("--min-persistence-spread", type=float, default=0.05)
    parser.add_argument("--mode", choices=["spread", "lead-lag"], default="lead-lag")
    parser.add_argument("--horizon-steps", type=int, default=3)
    parser.add_argument("--catchup-ratio", type=float, default=0.55)
    parser.add_argument("--stop-ratio", type=float, default=0.45)
    parser.add_argument("--min-lead-move-percent", type=float, default=0.02)
    parser.add_argument("--min-lag-spread-percent", type=float, default=0.015)
    args = parser.parse_args()

    if args.manifest:
        pair_specs = load_manifest(args.manifest)
    else:
        if not args.symbol or not args.binance or not args.mexc:
            parser.error("Provide either --manifest or all of --symbol, --binance and --mexc")
        pair_specs = [{"symbol": args.symbol, "binance": args.binance, "mexc": args.mexc}]

    frames = []
    for index, pair in enumerate(pair_specs, start=1):
        symbol = pair["symbol"].upper()
        print(f"converting={index}/{len(pair_specs)} symbol={symbol}")
        try:
            frame = convert_pair(args, symbol, pair["binance"], pair["mexc"])
        except Exception as error:
            print(f"skipped={symbol} error={error}")
            continue
        frames.append(frame)
        if "target" in frame.columns:
            print(f"pair_rows={len(frame)} pair_target_rate={frame['target'].mean():.6f}")
        else:
            print(f"pair_rows={len(frame)}")

    if not frames:
        raise ValueError("No datasets were converted. Check file paths, symbols and overlapping timestamps.")

    dataset = pd.concat(frames, ignore_index=True).sort_values(["symbol", "timestamp"]).reset_index(drop=True)
    output = write_jsonl(dataset, args.output)

    start = dataset["timestamp"].min()
    end = dataset["timestamp"].max()
    print(f"rows={len(dataset)}")
    print(f"symbols={','.join(sorted(dataset['symbol'].unique()))}")
    print(f"mode={args.mode}")
    if "target" in dataset.columns:
        print(f"target_rate={dataset['target'].mean():.6f}")
    print(f"time_range_ms={start}:{end}")
    print(f"output={Path(output).resolve()}")


if __name__ == "__main__":
    main()
