#!/usr/bin/env python3
import json
import re
import sys
from collections import Counter
from pathlib import Path

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parent
PRODUCTS_FILE = ROOT / "products.js"
COMPOSITIONS_FILE = ROOT / "zlozenie.json"
PDF_FILE = ROOT / "data" / "Zloženie produktov.pdf"
PRODUCT_ID = re.compile(r"(?:SB|S|M|P|F|T)\d{3}")
PDF_HEADING = re.compile(r"^\s*((?:S|M|P|F|T)\d{3})\s{2,}")
PDF_ID = re.compile(r"\b(?:SB|S|M|P|F|T)\s*\d{3}\b", re.IGNORECASE)


def read_products():
    source = PRODUCTS_FILE.read_text(encoding="utf-8")
    match = re.search(r"window\.MACACI_PRODUCTS\s*=\s*(\[.*\]);", source, re.DOTALL)
    if not match:
        raise ValueError(f"Could not find product array in {PRODUCTS_FILE.name}")
    products = json.loads(match.group(1))
    if not isinstance(products, list):
        raise ValueError("Product catalog must be a JSON array")
    return products


def normalize_pdf_text(value):
    return " ".join(value.split())


def pdf_records():
    pages = PdfReader(str(PDF_FILE)).pages
    lines = [line.strip() for page in pages for line in (page.extract_text() or "").splitlines()]
    headings = []
    for line_index, line in enumerate(lines):
        match = PDF_HEADING.match(line)
        if match:
            headings.append((match.group(1), line_index))
    records = {}
    for index, (product_id, start) in enumerate(headings):
        if product_id in records:
            raise ValueError(f"Duplicate product heading in PDF: {product_id}")
        end = headings[index + 1][1] if index + 1 < len(headings) else len(lines)
        records[product_id] = lines[start + 1:end]
    all_ids = {match.group(0).replace(" ", "").upper() for match in PDF_ID.finditer("\n".join(lines))}
    return records, all_ids


def record_metadata(lines, product_id):
    for line in lines:
        if "•" in line and re.search(r"\bSB\d{3}\b", line):
            return line
    raise ValueError(f"PDF metadata or trial reference missing for {product_id}")


def record_ingredients(lines, product_id):
    metadata = record_metadata(lines, product_id)
    metadata_index = lines.index(metadata)
    content = []
    for raw_line in lines[metadata_index + 1:]:
        line = normalize_pdf_text(raw_line)
        if not line or re.fullmatch(r"\d{1,3}", line):
            continue
        if (
            line.startswith(("MAČACÍ RAJ", "PODKLAD PRE GITHUB COPILOT", "BEŽNÉ BALENIE"))
            or line.startswith("ÚDAJE Z KATALÓGU")
            or re.match(r"^(?:Suché krmivo|Mokré krmivo|Maškrty|Smart kŕmidlá|Smart toalety)\s*/", line)
        ):
            continue
        if line.startswith("OVERIŤ"):
            return None
        content.append(line)
    ingredients = normalize_pdf_text(" ".join(content))
    return ingredients or None


def check():
    products = read_products()
    by_id = {product["id"]: product for product in products}
    if len(products) != 470 or len(by_id) != len(products):
        raise ValueError(f"Expected 470 products with unique IDs, got {len(products)}")

    data = json.loads(COMPOSITIONS_FILE.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("zlozenie.json must contain an object keyed by product ID")
    if set(data) != set(by_id):
        missing = sorted(set(by_id) - set(data))
        extra = sorted(set(data) - set(by_id))
        raise ValueError(f"JSON ID mismatch; missing={missing}, extra={extra}")

    pdf, pdf_ids = pdf_records()
    if pdf_ids != set(by_id):
        missing = sorted(set(by_id) - pdf_ids)
        extra = sorted(pdf_ids - set(by_id))
        raise ValueError(f"PDF ID mismatch; missing={missing}, extra={extra}")
    primary_ids = {product["id"] for product in products if not product.get("isTrial")}
    if set(pdf) != primary_ids:
        raise ValueError("PDF product headings do not match the non-trial catalog IDs")

    errors = []
    missing_compositions = []
    counts = Counter()
    trial_by_parent = {
        product["parentId"]: product
        for product in products
        if product.get("isTrial")
    }
    for product in products:
        product_id = product["id"]
        record = data[product_id]
        if not isinstance(record, dict):
            errors.append(f"{product_id}: JSON record is not an object")
            continue

        if product.get("isTrial"):
            parent_id = product.get("parentId")
            parent = by_id.get(parent_id)
            parent_record = data.get(parent_id, {})
            if not parent or parent.get("isTrial"):
                errors.append(f"{product_id}: invalid parentId {parent_id!r}")
            if record.get("parentId") != parent_id:
                errors.append(f"{product_id}: JSON parentId does not match product catalog")
            if parent and product.get("trialCategory") != parent.get("category"):
                errors.append(f"{product_id}: trial category does not match its parent")
            if parent:
                try:
                    sample_match = re.search(r"\bSB\d{3}\b", record_metadata(pdf[parent_id], parent_id))
                except (KeyError, ValueError):
                    sample_match = None
                if not sample_match or sample_match.group(0) != product_id:
                    errors.append(f"{product_id}: PDF parent reference does not match product parentId")
            if parent and parent_record.get("mainIngredients"):
                counts["trial"] += 1
                counts[f"trial:{product['trialCategory']}"] += 1
            else:
                missing_compositions.append(product)
            continue

        if product.get("category") in ("dry", "wet", "treats"):
            metadata = record_metadata(pdf[product_id], product_id)
            sample_match = re.search(r"\bSB\d{3}\b", metadata)
            trial = trial_by_parent.get(product_id)
            if not sample_match or not trial or sample_match.group(0) != trial["id"]:
                errors.append(f"{product_id}: PDF sample reference does not match product parentId")
            expected = record_ingredients(pdf[product_id], product_id)
            actual = record.get("mainIngredients")
            if expected:
                if actual != expected:
                    errors.append(f"{product_id}: JSON ingredients differ from PDF")
                if isinstance(actual, str):
                    if PRODUCT_ID.search(actual) or re.search(r"(?i)overiť|strana\s*\d|https?://", actual):
                        errors.append(f"{product_id}: internal PDF metadata leaked into ingredients")
                    counts[product["category"]] += 1
            elif actual:
                errors.append(f"{product_id}: unverified PDF entry must not have ingredients")
            else:
                if not any(line.startswith("OVERIŤ") for line in pdf[product_id]):
                    errors.append(f"{product_id}: PDF composition is empty but not marked for verification")
                missing_compositions.append(product)
            continue

        parameters = record.get("technicalParameters")
        if product.get("category") in ("feeders", "toilets"):
            if not isinstance(parameters, dict) or not any(parameters.values()):
                errors.append(f"{product_id}: technical parameters are missing")
            else:
                counts[product["category"]] += 1

    if errors:
        raise ValueError("\n".join(errors))

    print(f"Kontrola úspešná: {len(products)} produktov, všetky ID sú jedinečné a pokryté v PDF aj JSON.")
    for category, label in (
        ("dry", "Suché krmivo"),
        ("wet", "Mokré krmivo"),
        ("treats", "Maškrty"),
        ("trial", "Skúšobné balenia"),
        ("feeders", "Smart kŕmidlá – technické údaje"),
        ("toilets", "Smart toalety – technické údaje"),
    ):
        total = sum(
            product.get("category") == category
            for product in products
        )
        print(f"{label}: {counts[category]}/{total}")
    for category, label in (("dry", "Suché vzorky"), ("wet", "Mokré vzorky"), ("treats", "Vzorky maškŕt")):
        total = sum(product.get("trialCategory") == category for product in products if product.get("isTrial"))
        print(f"{label}: {counts[f'trial:{category}']}/{total}")

    if missing_compositions:
        print("Zloženie nie je overené pre:")
        for product in missing_compositions:
            print(f"- {product['id']} – {product['name']}")


if __name__ == "__main__":
    try:
        check()
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"Kontrola zložení zlyhala: {error}", file=sys.stderr)
        sys.exit(1)
