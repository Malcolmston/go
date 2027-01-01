import json, sys, warnings
import numpy as np
import sklearn, scipy, joblib, threadpoolctl
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LinearRegression
assert (sklearn.__version__, scipy.__version__, np.__version__, joblib.__version__, threadpoolctl.__version__) == ('1.8.0','1.17.0','2.3.5','1.5.3','3.6.0')
warnings.filterwarnings('ignore')
def call(c):
    p=c['input']
    if c['fn']=='scaler':
        s=StandardScaler(with_mean=p['withMean'],with_std=p['withStd'])
        fit=s.fit_transform(p['x']);test=s.transform(p['test'])
        return {'mean':s.mean_, 'variance':s.var_, 'scale':s.scale_, 'fit':fit,'test':test,'inverse':s.inverse_transform(test)}
    if c['fn']=='regression':
        m=LinearRegression(fit_intercept=p['fitIntercept'])
        m.fit(np.array(p['x']).reshape(-1,1),p['y'])
        test=np.array(p['test']).reshape(-1,1)
        return {'coef':m.coef_[0], 'intercept':m.intercept_, 'pred':m.predict(test),'score':m.score(test,p['testY'])}
    raise ValueError(c['fn'])
def normalize(v):
    if isinstance(v,dict):return {k:normalize(x) for k,x in v.items()}
    if isinstance(v,np.ndarray):return [normalize(i) for i in v.tolist()]
    if isinstance(v,(np.floating,float)):return float(v) if np.isfinite(v) else None
    if isinstance(v,np.integer): return int(v)
    return v
for line in sys.stdin:
    c=json.loads(line)
    try: out={'id':c['id'],'ok':True,'value':normalize(call(c))}
    except Exception as e:out={'id':c['id'],'ok':False,'error':str(e)}
    print(json.dumps(out,allow_nan=False),flush=True)
