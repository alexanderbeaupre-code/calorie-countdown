#!/usr/bin/env python3
"""
Convert USDA FoodData Central JSON downloads into SQL that loads public.foods.

Usage:
  python3 scripts/build_foods.py OUT_DIR foundation.json survey.json sr_legacy.json

Writes OUT_DIR/foods_01.sql, foods_02.sql, ... (each small enough for the Supabase SQL editor).
Data: USDA FoodData Central, public domain (CC0 1.0).
"""
import json
import re
import sys
from pathlib import Path

ENERGY_NUMBERS = ("208", "957", "958")  # kcal; then Atwater general/specific (Foundation foods)
CHUNK_ROWS = 2500


def kcal_of(food):
    by_num = {}
    for n in food.get("foodNutrients", []):
        nut = n.get("nutrient") or {}
        num = str(nut.get("number", ""))
        unit = (nut.get("unitName") or "").lower()
        if num in ENERGY_NUMBERS and unit == "kcal" and n.get("amount") is not None:
            by_num[num] = float(n["amount"])
    for num in ENERGY_NUMBERS:
        if num in by_num:
            return by_num[num]
    return None


def clean_label(text):
    text = re.sub(r"\s+", " ", text or "").strip(" ,")
    text = re.sub(r"\bRACC\b", "standard serving", text)  # USDA jargon: reference amount customarily consumed
    return text[:60]


def portions_of(food, source):
    out = []
    for p in food.get("foodPortions", []):
        grams = p.get("gramWeight")
        if not grams or grams <= 0:
            continue
        if source == "survey":
            desc = p.get("portionDescription") or ""
            if desc.lower().startswith("quantity not specified"):
                desc = "typical serving"
            label = clean_label(desc)
        else:
            amount = p.get("amount") or p.get("value") or 1
            unit = ((p.get("measureUnit") or {}).get("name") or "").strip()
            if unit.lower() == "undetermined":
                unit = ""
            mod = p.get("modifier") or p.get("portionDescription") or ""
            amt = ("%g" % amount) if isinstance(amount, (int, float)) else str(amount)
            label = clean_label(" ".join(x for x in (amt, unit, mod) if x))
        if label and not label.lower().startswith("guide"):
            out.append({"label": label, "grams": round(float(grams), 1)})
    # de-duplicate, keep order, cap
    seen, uniq = set(), []
    for p in out:
        if p["label"] in seen:
            continue
        seen.add(p["label"])
        uniq.append(p)
    return uniq[:6]


def category_of(food, source):
    if source == "survey":
        return ((food.get("wweiaFoodCategory") or {}).get("wweiaFoodCategoryDescription") or "")[:80]
    return ((food.get("foodCategory") or {}).get("description") or "")[:80]


def load(path, key, source):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = []
    for f in data[key]:
        kcal = kcal_of(f)
        name = re.sub(r"\s+", " ", f.get("description") or "").strip()
        if kcal is None or not name:
            continue
        rows.append({
            "id": int(f["fdcId"]),
            "name": name[:200],
            "source": source,
            "category": category_of(f, source),
            "kcal_100g": round(kcal, 2),
            "portions": portions_of(f, source),
        })
    return rows


def sql_literal(s):
    return "'" + s.replace("'", "''") + "'"


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = (
        load(sys.argv[2], "FoundationFoods", "foundation")
        + load(sys.argv[3], "SurveyFoods", "survey")
        + load(sys.argv[4], "SRLegacyFoods", "sr_legacy")
    )
    # One row per id (later sources never override earlier ones)
    seen, uniq = set(), []
    for r in rows:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        uniq.append(r)
    for i in range(0, len(uniq), CHUNK_ROWS):
        chunk = uniq[i : i + CHUNK_ROWS]
        payload = json.dumps(chunk, separators=(",", ":"), ensure_ascii=False)
        sql = (
            "insert into public.foods (id, name, source, category, kcal_100g, portions)\n"
            "select id, name, source, category, kcal_100g, portions\n"
            f"from jsonb_to_recordset({sql_literal(payload)}::jsonb)\n"
            "  as x(id bigint, name text, source text, category text, kcal_100g numeric, portions jsonb)\n"
            "on conflict (id) do update set name = excluded.name, source = excluded.source,\n"
            "  category = excluded.category, kcal_100g = excluded.kcal_100g, portions = excluded.portions;\n"
        )
        (out_dir / f"foods_{i // CHUNK_ROWS + 1:02d}.sql").write_text(sql, encoding="utf-8")
    by_src = {}
    for r in uniq:
        by_src[r["source"]] = by_src.get(r["source"], 0) + 1
    print(json.dumps({"rows": len(uniq), "by_source": by_src, "files": -(-len(uniq) // CHUNK_ROWS)}))


if __name__ == "__main__":
    main()
