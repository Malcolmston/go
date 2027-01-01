import json, pathlib, tempfile, unittest
from publish import INDEX, LEGACY, PREFIX, canonical, release, validate_index
from source import validate

M="goported.com/example"; V="v1.2.3"; C="1"*40
class Store:
    def __init__(self): self.objects={};self.tick=0;self.race=False;self.fail_blob=False
    def get(self,key,limit=1<<30):
        result=self.objects.get(key)
        if result and len(result[0])>limit: raise ValueError("oversized")
        return result
    def put(self,key,data,etag=None):
        current=self.objects.get(key)
        if self.fail_blob and key.startswith(PREFIX+"blobs/"): raise RuntimeError("upload failed")
        if key==INDEX and self.race:
            self.race=False
            self.tick+=1
            self.objects[INDEX]=(canonical({"schemaVersion":1,"modules":{"goported.com/other":["v0.1.0"]}}),str(self.tick))
            return False
        if current and (etag is None or current[1]!=etag or key.startswith(PREFIX)): return False
        if not current and etag is not None: return False
        self.tick+=1;self.objects[key]=(data,str(self.tick));return True

class PublisherTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.stage=pathlib.Path(self.temp.name);self.s=Store()
        self.source={"module":M,"version":V,"commit":C,"sum":"h1:"+"A"*43+"=","goModSum":"h1:"+"B"*43+"="}
        (self.stage/"source.json").write_bytes(canonical(self.source))
        (self.stage/"release.info").write_bytes(canonical({"Version":V,"Time":"2027-01-01T00:00:00Z"}))
        (self.stage/"release.mod").write_text("module "+M+"\n")
        (self.stage/"release.zip").write_bytes(b"zip test fixture")
    def publish(self): return release(self.s,self.stage,M,V,C)
    def test_repeat_is_safe_and_index_last(self):
        a=self.publish();before=dict(self.s.objects);b=self.publish()
        self.assertEqual(a,b);self.assertEqual(before,self.s.objects)
        self.assertEqual(json.loads(self.s.objects[INDEX][0])["modules"],{M:[V]})
        self.assertTrue(list(self.s.objects)[-1]==INDEX)
    def test_version_cannot_be_replaced(self):
        self.publish();before=dict(self.s.objects)
        (self.stage/"release.zip").write_bytes(b"different bytes")
        with self.assertRaises(ValueError): self.publish()
        self.assertEqual(before,self.s.objects)
    def test_merge_concurrent_update(self):
        self.s.race=True;self.publish()
        self.assertEqual(json.loads(self.s.objects[INDEX][0])["modules"],{"goported.com/other":["v0.1.0"],M:[V]})
    def test_failure_never_exposes_partial_release(self):
        self.s.fail_blob=True
        with self.assertRaises(RuntimeError): self.publish()
        self.assertNotIn(INDEX,self.s.objects)
        self.assertFalse(any("/receipts/" in k for k in self.s.objects))
    def test_old_catalog_and_wrong_commit_protected(self):
        self.s.put(LEGACY,canonical({"schemaVersion":1,"repositories":[{"releases":{M:[V]}}]}))
        with self.assertRaises(ValueError): self.publish()
        self.assertEqual(set(self.s.objects),{LEGACY})
        with self.assertRaises(ValueError): release(self.s,self.stage,M,V,"2"*40)
    def test_invalid_path_or_version(self):
        for m,v in [("goported.com/../x",V),(M,"v2.0.0"),(M,"v1.0.0-01"),("other.com/x",V)]:
            with self.assertRaises(ValueError): validate(m,v,C)
    def test_malformed_index_rejected(self):
        self.s.put(INDEX,canonical({"schemaVersion":1,"modules":{M:[V,V]}}))
        with self.assertRaises(ValueError): self.publish()
        self.assertEqual(set(self.s.objects),{INDEX})

if __name__=="__main__": unittest.main()
