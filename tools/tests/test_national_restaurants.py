"""Small integration fixtures for safe, all-period LOCALDATA ingestion."""
import csv
import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

script = Path(__file__).resolve().parents[1] / "collect-national-restaurants.py"
spec = importlib.util.spec_from_file_location("national", script)
national = importlib.util.module_from_spec(spec)
spec.loader.exec_module(national)
HEAD = ("사업장명", "영업상태구분코드", "도로명전체주소", "소재지전체주소", "인허가일자", "업태구분명")

def fixture(path, rows):
    with path.open("w", encoding="cp949", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(HEAD)
        writer.writerows(rows)


class NationalArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_csv_zip_preserves_older_permits_and_uses_land_address(self):
        rows = [
            ("오래된 한식당", "01", "", "서울특별시 마포구 망원동 123", "19990102", "한식"),
            ("영업 종료", "03", "서울특별시 마포구 월드컵로 1", "", "20010304", "한식"),
            ("새 식당", "01", "경기도 성남시 분당구 정자일로 1", "", "20260102", "경양식"),
        ]
        raw = self.root / "fixture.csv"
        fixture(raw, rows)
        archive = self.root / "fixture.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(raw, "fixture.csv")
        groups = national.from_file(archive)
        self.assertEqual(len(groups), 2)
        self.assertEqual(next(iter(groups["서울", "마포구"].values()))[2:], ("1999-01-02", "한식"))
        index = national.save(self.root / "output", groups, 0, "national_csv")
        self.assertEqual((index["window"], index["total"]), (0, 2))
        mapo = index["provinces"][0]["districts"][0]["id"]
        public = json.loads((self.root / "output" / (mapo + ".json")).read_text())
        self.assertEqual(public, [["오래된 한식당", "서울특별시 마포구 망원동 123", "1999-01-02", "한식"]])
        with self.assertRaisesRegex(ValueError, "coverage"):
            national.require_full(groups)

    def test_regional_files_reject_missing_or_wrong_province(self):
        def download(url, target, **options):
            code = parse_qs(urlsplit(url).query)["orgCode"][0]
            province = "서울특별시 마포구" if code == "6110000" else "부산광역시 해운대구"
            fixture(target, [("동네 식당", "01", province + " 가로 1", "", "19990102", "한식")])

        with patch.object(national, "REGIONAL_CODES", {"서울": "6110000", "부산": "6260000"}), \
             patch.object(national, "MIN_DISTRICTS", {"서울": 1, "부산": 1}), \
             patch.object(national, "require_full", side_effect=lambda groups: groups):
            with patch.object(national, "download", side_effect=download):
                groups = national.regional_archive(self.root)
            self.assertEqual(set(groups), {("서울", "마포구"), ("부산", "해운대구")})
            def wrong_region(url, target, **options):
                fixture(target, [("동네 식당", "01", "서울특별시 마포구 가로 1", "", "19990102", "한식")])
            with patch.object(national, "download", side_effect=wrong_region):
                with self.assertRaisesRegex(ValueError, "provincial"):
                    national.regional_archive(self.root)
            self.assertEqual(list(self.root.iterdir()), [])

    def test_full_validation_rejects_large_but_incomplete_dataset(self):
        groups = {(p, str(i)): {0: None} for p, n in national.MIN_DISTRICTS.items() for i in range(n)}
        groups["서울", "0"] = list(range(300_000))
        self.assertIs(national.require_full(groups), groups)
        del groups["광주", "0"]
        with self.assertRaisesRegex(ValueError, "coverage"):
            national.require_full(groups)


if __name__ == "__main__":
    unittest.main()
