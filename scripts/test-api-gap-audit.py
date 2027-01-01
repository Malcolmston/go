import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("api-gap-audit.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

class InventoryTests(unittest.TestCase):
    def test_table_and_summary(self):
        table = """| status | count |
| --- | --- |
| missing | 99 |

| Upstream | Go | Status |
| --- | --- | --- |
| foo | Foo | match |
| bar | — | missing |
| bar | — | missing |
| baz | Baz | partial |
| quux | Quux | untested |
| extra | Extra | extra |
"""
        counts, sample = audit.inventory(table)
        self.assertEqual(counts, dict(match=1, differs=1, missing=1, untested=1, extra=1))
        self.assertEqual(sample["missing"], ["bar"])
    def test_unmeasured(self):
        self.assertIsNone(audit.inventory("| Upstream | Go |\n| foo | Foo |")[0])
    def test_count(self):
        self.assertEqual(audit.count({"differ": 42}, "mismatch", "differ"), 42)
        self.assertIsNone(audit.count({"mismatches": []}, "mismatches"))

if __name__ == "__main__":
    unittest.main()
