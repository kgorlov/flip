from __future__ import annotations

from xgboost import XGBClassifier


def train_xgboost(x_train, y_train):
    model = XGBClassifier(
        n_estimators=180,
        learning_rate=0.05,
        max_depth=4,
        subsample=0.9,
        colsample_bytree=0.9,
        objective="binary:logistic",
        eval_metric="logloss",
        random_state=42,
    )
    return model.fit(x_train, y_train)
