"""Immutable content and receipts, followed by an optimistic-CAS discovery index.
No ordinary caller or read-only Worker is given these credentials.
"""
import base64, hashlib, json, os, pathlib, re, sys
from source import validate

INDEX="release-index/v1/catalog.json"
LEGACY="catalog/v1.json"
PREFIX="release-content/v1/"
MAX_INDEX=16*1024*1024
MAX_BLOB=500*1024*1024
SUM=re.compile(r"h1:[A-Za-z0-9+/]{43}=\Z")
SHA=re.compile(r"[a-f0-9]{64}\Z")

def canonical(value):
    return (json.dumps(value,sort_keys=True,separators=(",",":"))+"\n").encode()

def digest(data): return hashlib.sha256(data).hexdigest()

def validate_index(raw):
    if not isinstance(raw,dict) or raw.get("schemaVersion")!=1 or not isinstance(raw.get("modules"),dict) or len(raw["modules"])>5000:
        raise ValueError("Malformed publication index")
    for module,versions in raw["modules"].items():
        if not isinstance(versions,list) or len(versions)>100000 or len(set(versions))!=len(versions):
            raise ValueError("Malformed version index")
        for version in versions: validate(module,version,"0"*40)
    return raw

class S3:
    def __init__(self):
        import boto3
        # Fixed account and bucket. Credentials are injected only in the approved
        # job and do not grant account administration or bucket lock management.
        from botocore.config import Config
        self.bucket="goported-git-registry"
        self.client=boto3.client("s3",endpoint_url="https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.r2.cloudflarestorage.com",region_name="auto",config=Config(retries={"max_attempts":3,"mode":"standard"}))
    def get(self,key,limit=MAX_BLOB):
        from botocore.exceptions import ClientError
        try: r=self.client.get_object(Bucket=self.bucket,Key=key)
        except ClientError as e:
            if e.response["Error"]["Code"] in ("NoSuchKey","404","NotFound"): return None
            raise
        body=r["Body"]
        try:
            if r["ContentLength"]>limit: raise ValueError("Object too large")
            b=body.read(limit+1)
            if len(b)>limit: raise ValueError("Object too large")
            return b,r["ETag"]
        finally: body.close()
    def put(self,key,value,etag=None):
        from botocore.exceptions import ClientError
        condition={"IfNoneMatch":"*"} if etag is None else {"IfMatch":etag}
        try:
            self.client.put_object(Bucket=self.bucket,Key=key,Body=value,**condition)
            return True
        except ClientError as e:
            if e.response["Error"]["Code"] in ("PreconditionFailed","412","ObjectLockedByBucketPolicy","ConditionalRequestConflict","409"): return False
            raise

def immutable(store,key,value):
    if not store.put(key,value):
        old=store.get(key,len(value))
        if old is None or old[0]!=value:
            raise ValueError("Immutable object already exists with different content")
    current=store.get(key,len(value))
    if current is None or current[0]!=value: raise ValueError("Read-back verification failed")

def release(store,stage,module,version,commit):
    validate(module,version,commit)
    stage=pathlib.Path(stage)
    src=json.loads((stage/"source.json").read_bytes())
    if set(src)!={"module","version","commit","sum","goModSum"} or (src["module"],src["version"],src["commit"])!=(module,version,commit) or not all(isinstance(src[k],str) and SUM.fullmatch(src[k]) for k in ("sum","goModSum")):
        raise ValueError("Stage is not bound to the requested release")
    legacy=store.get(LEGACY,MAX_INDEX)
    if legacy:
        data=json.loads(legacy[0])
        if data.get("schemaVersion")!=1 or not isinstance(data.get("repositories"),list): raise ValueError("Invalid legacy catalog")
        if any(version in r.get("releases",{}).get(module,[]) for r in data["repositories"]):
            raise ValueError("Already published in legacy immutable catalog")
    receipt={"schemaVersion":1,**src,"files":{}}
    blobs={}
    for ext in ("info","mod","zip"):
        p=stage/f"release.{ext}"
        if not p.is_file() or p.is_symlink() or p.stat().st_size>MAX_BLOB: raise ValueError("Missing or oversized release artifact")
        b=p.read_bytes()
        if not b: raise ValueError("Empty release artifact")
        if ext=="info" and json.loads(b).get("Version")!=version: raise ValueError("Invalid version metadata")
        h=digest(b)
        receipt["files"][ext]={"sha256":h,"size":len(b)}
        blobs[h]=b
    # Stage all blobs before the immutable per-version commit point. Conflicting
    # attempts can leave unreferenced bytes but never a partial visible version.
    key=f"{PREFIX}receipts/{module}/{version}.json"
    receipt_bytes=canonical(receipt)
    old=store.get(key,MAX_INDEX)
    if old and old[0]!=receipt_bytes: raise ValueError("Version already bound to a different commit or content")
    current_index=store.get(INDEX,MAX_INDEX)
    if current_index: validate_index(json.loads(current_index[0]))
    for h,b in blobs.items(): immutable(store,PREFIX+"blobs/"+h,b)
    immutable(store,key,receipt_bytes)
    # Index update is the public visibility point. CAS preserves concurrent and
    # historical releases. A retry resumes the same immutable receipt safely.
    for _ in range(12):
        old=store.get(INDEX,MAX_INDEX)
        index=validate_index(json.loads(old[0])) if old else {"schemaVersion":1,"modules":{}}
        versions=index["modules"].setdefault(module,[])
        if version in versions: return receipt
        versions.append(version);versions.sort()
        data=canonical(index)
        if len(data)>MAX_INDEX: raise ValueError("Publication index too large")
        if store.put(INDEX,data,old[1] if old else None): return receipt
    raise RuntimeError("Catalog changed concurrently; retry publication without overwriting")

if __name__=="__main__":
    if len(sys.argv)!=5: raise SystemExit("usage: publish.py STAGED MODULE VERSION COMMIT")
    print(json.dumps(release(S3(),*sys.argv[1:]),sort_keys=True))
