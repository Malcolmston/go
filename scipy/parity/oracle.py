import json, sys, warnings
import scipy, numpy as np
from scipy import stats, integrate, special
assert scipy.__version__ == '1.17.0'
assert np.__version__ == '2.3.5'
warnings.filterwarnings('ignore', category=RuntimeWarning)
def call(c):
    p = c['input']; f = c['fn']
    if f in ('pdf','cdf','sf'): return getattr(stats.norm, f)(p['x'], loc=p['loc'], scale=p['scale'])
    if f in ('erf','erfc'): return getattr(special, f)(p['x'])
    if f == 'zscore': return stats.zscore(p['y'], ddof=p['ddof'])
    if f == 'trap': return integrate.trapezoid(p['y'], x=p.get('grid'), dx=p['dx'])
    if f == 'cumtrap': return integrate.cumulative_trapezoid(p['y'], x=p.get('grid'), dx=p['dx'], initial=0 if p['initialZero'] else None)
    raise ValueError(f)
def normalize(v):
    if isinstance(v, np.ndarray): return [normalize(i) for i in v.tolist()]
    if isinstance(v, (np.floating,float)): return float(v) if np.isfinite(v) else None
    return v
for line in sys.stdin:
    c=json.loads(line)
    try: out={'id':c['id'],'ok':True,'value':normalize(call(c))}
    except Exception as e: out={'id':c['id'],'ok':False,'error':str(e)}
    print(json.dumps(out, allow_nan=False),flush=True)
