from __future__ import annotations

from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .feature_engineering import FEATURE_COLUMNS, feature_dict_to_frame


class PredictRequest(BaseModel):
    features: dict


def _heuristic_probability(features: dict) -> float:
    spread = float(features.get("spreadPercent", 0))
    liquidity = float(features.get("liquidityScore", 0))
    activity = float(features.get("activityScore", 0))
    momentum = float(features.get("momentumStrength", 0))
    risk = float(features.get("riskScore", 80))
    persistence = float(features.get("spreadPersistenceMs", 0))
    score = spread * 0.12 + liquidity * 0.0022 + activity * 0.0018 + momentum * 0.0012 + min(persistence / 3000, 1) * 0.12 - risk * 0.0025
    return float(np.clip(score, 0.01, 0.99))


def create_app(model_path: str = "models/flip_model.joblib") -> FastAPI:
    app = FastAPI(title="FLIP RADAR ML Model Server")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    bundle = None
    path = Path(model_path)
    if path.exists():
        bundle = joblib.load(path)

    @app.get("/health")
    def health():
        if bundle is None:
            return {"ok": True, "modelVersion": "heuristic-fallback-v1", "loaded": False}
        return {"ok": True, "modelVersion": bundle.get("model_version", "unknown"), "loaded": True}

    @app.post("/predict")
    def predict(request: PredictRequest):
        if bundle is None:
            probability = _heuristic_probability(request.features)
            return {"probability": probability, "modelVersion": "heuristic-fallback-v1", "confidence": 0.45}
        frame = feature_dict_to_frame(request.features)
        model = bundle["model"]
        probability = float(model.predict_proba(frame[FEATURE_COLUMNS])[:, 1][0])
        confidence = float(np.clip(abs(probability - 0.5) * 2, 0.05, 0.99))
        return {"probability": probability, "modelVersion": bundle.get("model_version", "unknown"), "confidence": confidence}

    return app
