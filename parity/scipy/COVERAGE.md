# scipy — measured parity coverage

- **Upstream oracle:** scipy@1.17.0
- **Go port:** github.com/malcolmston/go/scipy
- **Reproduce:** install pinned oracle dependencies per the [README](../../scipy/README.md), then run `GOWORK=off python parity/run.py`.

This is a bounded tested subset only. See [documented deviations and limitations](../../scipy/API-DEVIATIONS.md).

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `scipy.stats.norm.pdf` | `Normal.PDF` | differs | `pdf-1`, `pdf-2`, `pdf-3`, `pdf-4`, `pdf-5`, `pdf-6`, `pdf-7`, `pdf-8`, `pdf-invalid-scale` |
| `scipy.stats.norm.cdf` | `Normal.CDF` | differs | `cdf-1`, `cdf-2`, `cdf-3`, `cdf-4`, `cdf-5`, `cdf-6`, `cdf-7`, `cdf-8`, `cdf-invalid-scale` |
| `scipy.stats.norm.sf` | `Normal.SF` | differs | `sf-1`, `sf-2`, `sf-3`, `sf-4`, `sf-5`, `sf-6`, `sf-7`, `sf-8`, `sf-invalid-scale` |
| `scipy.special.erf` | `Erf` | match | `erf-1`, `erf-2`, `erf-3`, `erf-4`, `erf-5`, `erf-6`, `erf-7` |
| `scipy.special.erfc` | `Erfc` | match | `erfc-1`, `erfc-2`, `erfc-3`, `erfc-4`, `erfc-5`, `erfc-6`, `erfc-7` |
| `scipy.stats.zscore` | `ZScore` | differs | `zscore-1`, `zscore-2`, `zscore-3`, `zscore-4`, `zscore-5`, `zscore-6`, `zscore-7`, `zscore-constant`, `zscore-empty`, `zscore-negative-ddof` |
| `scipy.integrate.trapezoid` | `Trapezoid` | match | `trap-1`, `trap-2`, `trap-3`, `trap-4`, `trap-5`, `trap-6`, `trap-7`, `trap-8`, `trap-9`, `trap-10` |
| `scipy.integrate.cumulative_trapezoid` | `CumulativeTrapezoid` | match | `cumtrap-1-False`, `cumtrap-1-True`, `cumtrap-2-False`, `cumtrap-2-True`, `cumtrap-3-False`, `cumtrap-3-True`, `cumtrap-4-False`, `cumtrap-4-True`, `cumtrap-5-False`, `cumtrap-5-True`, `cumtrap-6-False`, `cumtrap-6-True`, `cumtrap-7-False`, `cumtrap-7-True`, `cumtrap-8-False`, `cumtrap-8-True`, `cumtrap-9-False`, `cumtrap-9-True`, `cumtrap-empty`, `cumtrap-length-error` |
