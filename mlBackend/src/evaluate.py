from __future__ import annotations

from .metrics import classification_metrics


def evaluate_model(model, x_test, y_test, top_k: float = 0.1) -> dict:
    probabilities = model.predict_proba(x_test)[:, 1]
    predictions = (probabilities >= 0.5).astype(int)
    return classification_metrics(y_test, predictions, probabilities, top_k)
