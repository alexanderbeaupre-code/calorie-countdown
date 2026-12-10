#!/usr/bin/env python3
"""
Convert USDA FoodData Central JSON downloads into CSV files for the Supabase
Table Editor's "Import data from CSV" (each file under ~3.5 MB).

Usage:
  python3 scripts/build_food_csv.py OUT_DIR [--no-foods] SOURCE=FILE [SOURCE=FILE ...]
  SOURCE is foundation, sr_legacy or survey.

Writes OUT_DIR/foods_N.csv  -> public.foods          (id,name,source,category,kcal_100g,portions)
       OUT_DIR/nutrients_N.csv -> public.food_nutrients (id,n)
Import foods first (nutrients reference them). Data: USDA FoodData Central, CC0 1.0.
"""
import csv
import io
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_foods import category_of, kcal_of, portions_of  # noqa: E402

KEYS = {"foundation": "FoundationFoods", "sr_legacy": "SRLegacyFoods", "survey": "SurveyFoods"}

# Our nutrient key -> USDA nutrient numbers, in order of preference. Units match src/core/nutrients.ts.
NUTRIENTS = {
    "protein": ("203",), "fat": ("204", "298"), "carbs": ("205", "205.2"), "fiber": ("291",),
    "sugar": ("269", "269.3"), "satfat": ("606",), "chol": ("601",),
    "sodium": ("307",), "potassium": ("306",), "calcium": ("301",), "iron": ("303",),
    "magnesium": ("304",), "phosphorus": ("305",), "zinc": ("309",), "copper": ("312",), "selenium": ("317",),
    "vitA": ("320",), "vitC": ("401",), "vitD": ("328",), "vitE": ("323",), "vitK": ("430",),
    "b1": ("404",), "b2": ("405",), "b3": ("406",), "b6": ("415",), "folate": ("435", "417"), "b12": ("418",),
}
MAX_BYTES = 3_400_000


def order_portions(portions):
    """Survey foods: make the typical serving the default, named by a real measure when one matches it."""
    typical = next((p for p in portions if p["label"] == "typical serving"), None)
    if not typical:
        return portions
    same = next((p for p in portions if p is not typical and p["grams"] == typical["grams"]), None)
    first = same or typical
    rest = [p for p in portions if p is not first and p is not typical]
    return [first] + rest


def nutrients_of(food):
    by = {}
    for n in food.get("foodNutrients", []):
        num = str((n.get("nutrient") or {}).get("number", ""))
        if n.get("amount") is not None:
            by.setdefault(num, float(n["amount"]))
    out = {}
    for key, nums in NUTRIENTS.items():
        for num in nums:
            if num in by:
                v = by[num]
                if v > 0:
                    out[key] = float("%.3g" % v)
                break
    return out


def write_chunks(out_dir, stem, header, rows):
    files, buf, w, n = [], None, None, 0

    def flush():
        if buf is not None and n:
            path = out_dir / f"{stem}_{len(files) + 1}.csv"
            path.write_text(buf.getvalue(), encoding="utf-8")
            files.append((path, n))

    for r in rows:
        if buf is None or buf.tell() > MAX_BYTES:
            flush()
            buf, n = io.StringIO(), 0
            w = csv.writer(buf, lineterminator="\n")
            w.writerow(header)
        w.writerow(r)
        n += 1
    flush()
    return files


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    args = sys.argv[2:]
    with_foods = "--no-foods" not in args
    foods, nuts, seen = [], [], set()
    for arg in (a for a in args if "=" in a):
        source, path = arg.split("=", 1)
        data = json.loads(Path(path).read_text(encoding="utf-8"))[KEYS[source]]
        for f in data:
            kcal = kcal_of(f)
            name = re.sub(r"\s+", " ", f.get("description") or "").strip()
            fid = int(f["fdcId"])
            if kcal is None or not name or fid in seen:
                continue
            seen.add(fid)
            foods.append([fid, name[:200], source, category_of(f, source), round(kcal, 2),
                          json.dumps(order_portions(portions_of(f, source))[:5], separators=(",", ":"), ensure_ascii=False)])
            n = nutrients_of(f)
            if n:
                nuts.append([fid, json.dumps(n, separators=(",", ":"))])
    if with_foods:
        for p, k in write_chunks(out_dir, "foods", ["id", "name", "source", "category", "kcal_100g", "portions"], foods):
            print(p, k, "rows", p.stat().st_size, "bytes")
    for p, k in write_chunks(out_dir, "nutrients", ["id", "n"], nuts):
        print(p, k, "rows", p.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
