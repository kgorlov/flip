from __future__ import annotations

from lightgbm import LGBMClassifier


def train_lightgbm(x_train, y_train):
    model = LGBMClassifier(
        n_estimators=220,
        learning_rate=0.04,
        max_depth=-1,
        num_leaves=31,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=42,
    )
    return model.fit(x_train, y_train)
