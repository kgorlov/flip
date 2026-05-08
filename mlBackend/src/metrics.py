from __future__ import annotations

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score


def precision_at_top_k(y_true, probabilities, top_k: float = 0.1) -> float:
    y_true = np.asarray(y_true)
    probabilities = np.asarray(probabilities)
    if len(y_true) == 0:
        return 0.0
    count = max(1, int(len(y_true) * top_k))
    indices = np.argsort(probabilities)[::-1][:count]
    return float(np.mean(y_true[indices]))


def classification_metrics(y_true, y_pred, probabilities, top_k: float = 0.1) -> dict:
    roc_auc = 0.0
    if len(set(y_true)) > 1:
        roc_auc = float(roc_auc_score(y_true, probabilities))
    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision": float(precision_score(y_true, y_pred, zero_division=0)),
        "recall": float(recall_score(y_true, y_pred, zero_division=0)),
        "f1": float(f1_score(y_true, y_pred, zero_division=0)),
        "roc_auc": roc_auc,
        "precision_at_top_k": precision_at_top_k(y_true, probabilities, top_k),
    }
