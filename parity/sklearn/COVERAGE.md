# sklearn — measured parity coverage

- **Upstream oracle:** scikit-learn@1.8.0
- **Go port:** github.com/malcolmston/go/sklearn
- **Reproduce:** install pinned oracle dependencies per the [README](../../sklearn/README.md), then run `GOWORK=off python parity/run.py`.

This is a bounded tested subset only. See [documented deviations and limitations](../../sklearn/API-DEVIATIONS.md).

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `sklearn.preprocessing.StandardScaler.fit_transform/transform/inverse_transform` | `StandardScaler.FitTransform/Transform/InverseTransform` | match | `scaler-1-1-1`, `scaler-1-1-0`, `scaler-1-0-1`, `scaler-1-0-0`, `scaler-2-1-1`, `scaler-2-1-0`, `scaler-2-0-1`, `scaler-2-0-0`, `scaler-3-1-1`, `scaler-3-1-0`, `scaler-3-0-1`, `scaler-3-0-0`, `scaler-4-1-1`, `scaler-4-1-0`, `scaler-4-0-1`, `scaler-4-0-0`, `scaler-5-1-1`, `scaler-5-1-0`, `scaler-5-0-1`, `scaler-5-0-0`, `scaler-6-1-1`, `scaler-6-1-0`, `scaler-6-0-1`, `scaler-6-0-0` |
| `sklearn.preprocessing.StandardScaler.fit_transform/transform` | `StandardScaler.FitTransform/Transform` | match | `scaler-empty`, `scaler-ragged`, `scaler-dimension`, `scaler-empty-test` |
| `sklearn.linear_model.LinearRegression.fit/predict/score` | `LinearRegression.Fit/Predict/Score` | differs | `linreg-1-1`, `linreg-1-0`, `linreg-2-1`, `linreg-2-0`, `linreg-3-1`, `linreg-3-0`, `linreg-4-1`, `linreg-4-0`, `linreg-5-1`, `linreg-5-0`, `linreg-6-1`, `linreg-6-0`, `linreg-7-1`, `linreg-7-0`, `linreg-8-1`, `linreg-8-0`, `linreg-length`, `linreg-empty`, `linreg-score-length`, `linreg-score-one` |
