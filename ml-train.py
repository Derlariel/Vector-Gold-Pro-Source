"""Local XGBoost / LightGBM worker. stdin contains only features, labels and fold indexes."""
import json
import sys


def train(payload):
    import numpy as np
    x = np.asarray(payload["x"], dtype=np.float32)
    y = np.asarray(payload["y"], dtype=np.float32)
    if (x.ndim != 2 or x.shape[1] != 23 or len(x) != len(y) or
            not np.isfinite(x).all() or not np.isin(y, [0, 1]).all()):
        raise ValueError("Invalid training data")
    import xgboost as xgb
    import lightgbm as lgb

    models = {}
    for width, suffix in [(13, ""), (23, " + Structure")]:
        preds = compare(x[:, :width], y, payload["folds"], np, xgb, lgb)
        models.update({name + suffix: p for name, p in preds.items()})
    return {"models": models, "versions": {"XGBoost": xgb.__version__, "LightGBM": lgb.__version__}}


def compare(x, y, folds, np, xgb, lgb):
    models = {"XGBoost": [], "LightGBM": []}
    for stop, start, end in folds:
        if not 0 < stop <= start < end <= len(x) or len(np.unique(y[:stop])) < 2:
            raise ValueError("Invalid chronological split")
        # The scoring labels never reach either trainer or an early stopping callback.
        base = xgb.DMatrix(x[:stop], label=y[:stop], nthread=1)
        model = xgb.train({
            "objective": "binary:logistic", "tree_method": "hist",
            "max_depth": 3, "min_child_weight": 12, "lambda": 4,
            "eta": 0.04, "seed": 42, "nthread": 1, "verbosity": 0,
        }, base, num_boost_round=48)
        pred = model.predict(xgb.DMatrix(x[start:end], nthread=1))
        models["XGBoost"].append(pred.tolist())

        dataset = lgb.Dataset(x[:stop], label=y[:stop])
        model = lgb.train({
            "objective": "binary", "learning_rate": 0.04, "num_leaves": 8,
            "max_depth": 3, "min_data_in_leaf": 35, "lambda_l2": 4,
            "num_threads": 1, "seed": 42, "deterministic": True,
            "force_col_wise": True, "verbosity": -1,
        }, dataset, num_boost_round=48)
        pred = model.predict(x[start:end], num_threads=1)
        models["LightGBM"].append(pred.tolist())
    return models


if __name__ == "__main__":
    result = train(json.load(sys.stdin))
    json.dump(result, sys.stdout, allow_nan=False, separators=(",", ":"))

