from __future__ import annotations

import argparse

import uvicorn

from src.data_loader import load_config
from src.model_server import create_app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="models/flip_model.joblib")
    parser.add_argument("--config", default="config.yaml")
    args = parser.parse_args()

    config = load_config(args.config)
    server = config["server"]
    app = create_app(args.model)
    uvicorn.run(app, host=server["host"], port=int(server["port"]))


if __name__ == "__main__":
    main()
