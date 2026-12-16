#!/usr/bin/env python3
import csv
import json
import re
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader


ROOT = Path(__file__).resolve().parent
XLSX = ROOT / "data" / "Mačací raj_katalóg produktov.xlsx"
PDF = ROOT / "data" / "Macaci_raj_katalog_opisov.pdf"
PRODUCTS_JS = ROOT / "products.js"
PHOTO_CSV = ROOT / "assets" / "Macaci_raj_dizajn" / "prepojenie_fotografii.csv"

def round_money(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def clean_description(value):
    product_id = r"(?:SB|S|M|P|F|T)\s*\d{3}"
    category = (
        r"(?:such[eé]\s+krmivo|mok[rř][eé]\s+krmivo|ma[sš]krty|"
        r"smart\s+k[rŕ]midl[aá]|smart\s+toalet[yý]|"
        r"sk[uú]šobn[eé]\s+balenia(?:\s*[•·/-]\s*"
        r"(?:granul[y]|mok[rř][eé]\s+krmivo|ma[sš]krty))?)"
    )
    section_prefix = r"(?:\d{1,2}(?:[./]\d{1,2})?\s*(?:[/.)-]\s*|\s+))?"
    range_line = re.compile(
        rf"(?i)^\s*(?:{category}\s+)?{section_prefix}{product_id}\s*[–—-]\s*"
        rf"{product_id}[.:;]?\s*$"
    )
    category_header = re.compile(
        rf"(?i)^\s*{section_prefix}{category}(?:\s+\d{{1,3}})?\s*$"
    )
    internal_note = re.compile(
        r"(?i)\b(?:presné zloženie|overiť podľa oficiálneho produktu|"
        r"cenu je potrebné overiť|ide o školský návrh|školský katalóg|"
        r"príprava katalógu|excel|pdf|import(?:\s+(?:údajov|dát|produktov))?|"
        r"výpočet ceny|"
        r"cenová prirážka|podľa katalógu)\b"
    )
    lines = []
    for raw_line in str(value or "").replace("\r", "\n").splitlines():
        line = " ".join(raw_line.split())
        if not line:
            continue
        if (
            range_line.fullmatch(line)
            or re.fullmatch(r"\d{1,3}", line)
            or category_header.fullmatch(line)
            or re.match(r"(?i)^ma[cč]ac[ií]\s+raj\b", line)
            or re.match(r"(?i)^katal[oó]g\s+produktov\b", line)
            or re.match(r"(?i)^opisy\s+pre\s+internetov[yý]\s+obchod\b", line)
            or re.match(r"(?i)^(?:strana|str\.?|page|p\.)\s*(?:č\.?\s*)?#?\s*\d+\b", line)
        ):
            continue
        lines.append(line)

    text = " ".join(lines)
    text = re.sub(
        rf"(?i)\b{product_id}\s*[–—-]\s*{product_id}\b",
        "",
        text,
    )
    text = re.sub(r"(?i)\b(?:strana|page)\s*\d+\b.*$", "", text)
    text = re.sub(r"(?i)\s+podľa\s+katalógu\b", "", text)
    sentences = re.split(r"(?<=[.!?])\s+", text)
    text = " ".join(sentence for sentence in sentences if not internal_note.search(sentence))
    text = re.sub(r"\s+([,.;!?])", r"\1", text)
    text = re.sub(r"([.!?]){2,}", r"\1", text)
    return " ".join(text.split()).strip()


def extract_pdf_descriptions():
    reader = PdfReader(str(PDF))
    id_pattern = re.compile(r"(?i)^\s*((?:SB|S|M|P|F|T)\s*\d{3})(?=\s|$)")
    range_pattern = re.compile(
        r"(?i)^\s*(?:\d{1,2}(?:[./]\d{1,2})?\s*(?:[/.)-]\s*|\s+))?"
        r"(?:SB|S|M|P|F|T)\s*\d{3}\s*[–—-]\s*(?:SB|S|M|P|F|T)\s*\d{3}[.:;]?\s*$"
    )
    lines = [
        line.strip()
        for page in reader.pages
        for line in (page.extract_text() or "").splitlines()
    ]
    records = []
    for line_index, line in enumerate(lines):
        if range_pattern.fullmatch(line):
            continue
        match = id_pattern.match(line)
        if match:
            product_id = re.sub(r"\s+", "", match.group(1)).upper()
            records.append((product_id, line_index))

    descriptions = {}
    for index, (product_id, start) in enumerate(records):
        if product_id in descriptions:
            raise RuntimeError(f"Duplicate product ID in PDF: {product_id}")
        end = records[index + 1][1] if index + 1 < len(records) else len(lines)
        block_lines = [line for line in lines[start + 1:end] if line]
        metadata_index = None
        for line_index, line in enumerate(block_lines):
            if (
                re.match(r"(?i)^(?:250\s*g|1\s*ks)\b", line)
                or "€/kg" in line
                or re.search(r"(?i)\bVzorka\s+", line)
                or re.search(r"(?i)\b(?:Pôvodný produkt|Originál)\s+", line)
                or ("•" in line and re.search(r"\d", line))
            ):
                metadata_index = line_index
                break
        if metadata_index is None:
            raise RuntimeError(f"PDF description metadata not found for {product_id}")
        description = clean_description("\n".join(block_lines[metadata_index + 1:]))
        if not description:
            raise RuntimeError(f"PDF description missing for {product_id}")
        descriptions[product_id] = description
    return descriptions


def photo_path(product_id):
    if product_id.startswith("S"):
        category = "suche-krmivo"
    elif product_id.startswith("M"):
        category = "mokre-krmivo"
    elif product_id.startswith("P"):
        category = "maskrty"
    elif product_id.startswith("F"):
        category = "smart-krmidla"
    elif product_id.startswith("T"):
        category = "smart-toalety"
    else:
        raise RuntimeError(f"Unknown product ID: {product_id}")
    return f"assets/Macaci_raj_foto_produktov/images/{category}/{product_id}.jpg"


def sheet_rows(ws, header_row, id_column=1):
    rows = []
    for row in range(header_row + 1, ws.max_row + 1):
        if ws.cell(row, id_column).value:
            rows.append(row)
    return rows


def main():
    pdf_descriptions = extract_pdf_descriptions()
    workbook_formula = load_workbook(XLSX, data_only=False)
    workbook = load_workbook(XLSX, data_only=True)
    products = []
    originals = {}

    sheet_specs = [
        ("SUCHÉ KRMIVO", "dry", "Suché krmivo", "suché", 4, 12),
        ("MOKRÉ KRMIVO", "wet", "Mokré krmivo", "mokré", 4, 12),
        ("MAŠKRTY", "treats", "Maškrty", None, 4, 12),
    ]
    for sheet_name, category, category_label, default_type, header_row, _ in sheet_specs:
        ws = workbook[sheet_name]
        for row in sheet_rows(ws, header_row):
            product_id = str(ws.cell(row, 1).value).strip()
            name = str(ws.cell(row, 2).value).strip()
            brand = str(ws.cell(row, 3).value).strip() if ws.cell(row, 3).value else None
            type_value = str(ws.cell(row, 4).value).strip() if ws.cell(row, 4).value else default_type
            package = str(ws.cell(row, 5).value).strip() if ws.cell(row, 5).value else None
            weight = ws.cell(row, 6).value
            flavor = str(ws.cell(row, 7).value).strip() if ws.cell(row, 7).value else None
            use = str(ws.cell(row, 8).value).strip() if ws.cell(row, 8).value else None
            price = ws.cell(row, 9).value
            price_per_kg = ws.cell(row, 10).value
            price = round_money(price) if isinstance(price, (int, float)) else None
            price_per_kg = round_money(price_per_kg) if isinstance(price_per_kg, (int, float)) else None
            if price is None or price <= 0:
                raise RuntimeError(f"Missing price for {product_id}")
            photo = photo_path(product_id)
            if not (ROOT / photo).is_file():
                raise RuntimeError(f"Missing photo for {product_id}: {photo}")
            product = {
                "id": product_id,
                "name": name,
                "brand": brand,
                "category": category,
                "categoryLabel": category_label,
                "type": type_value,
                "package": package,
                "weightGrams": int(weight) if isinstance(weight, (int, float)) else None,
                "volumeLitres": None,
                "flavor": flavor,
                "use": use,
                "price": price,
                "pricePerKg": price_per_kg,
                "description": pdf_descriptions[product_id],
                "parameters": None,
                "sourceUrl": None,
                "photoSearchUrl": None,
                "photoUrl": photo,
                "photoStatus": "verified",
                "isTrial": False,
                "priceNote": None,
                "photoContributor": "Ilustrácia z katalógu",
                "photoLicense": "Ilustračný materiál",
                "photoLicenseUrl": None,
            }
            products.append(product)
            originals[product_id] = product

    for sheet_name, category, category_label in (
        ("SMART KŔMIDLÁ", "feeders", "Smart kŕmidlá"),
        ("SMART TOALETY", "toilets", "Smart toalety"),
    ):
        ws = workbook[sheet_name]
        for row in sheet_rows(ws, 4):
            product_id = str(ws.cell(row, 1).value).strip()
            name = str(ws.cell(row, 2).value).strip()
            brand = str(ws.cell(row, 3).value).strip() if ws.cell(row, 3).value else None
            type_value = str(ws.cell(row, 4).value).strip() if ws.cell(row, 4).value else None
            package = str(ws.cell(row, 5).value).strip() if ws.cell(row, 5).value else None
            weight = ws.cell(row, 6).value
            volume = ws.cell(row, 7).value
            flavor = str(ws.cell(row, 8).value).strip() if ws.cell(row, 8).value else None
            use = str(ws.cell(row, 9).value).strip() if ws.cell(row, 9).value else None
            price = round_money(ws.cell(row, 10).value)
            photo = photo_path(product_id)
            if not (ROOT / photo).is_file():
                raise RuntimeError(f"Missing photo for {product_id}: {photo}")
            product = {
                "id": product_id,
                "name": name,
                "brand": brand,
                "category": category,
                "categoryLabel": category_label,
                "type": type_value,
                "package": package,
                "weightGrams": int(weight) if isinstance(weight, (int, float)) else None,
                "volumeLitres": float(volume) if isinstance(volume, (int, float)) else None,
                "flavor": flavor,
                "use": use,
                "price": price,
                "pricePerKg": None,
                "description": pdf_descriptions[product_id],
                "parameters": None,
                "sourceUrl": None,
                "photoSearchUrl": None,
                "photoUrl": photo,
                "photoStatus": "verified",
                "isTrial": False,
                "priceNote": None,
                "photoContributor": "Ilustrácia z katalógu",
                "photoLicense": "Ilustračný materiál",
                "photoLicenseUrl": None,
            }
            products.append(product)

    ws = workbook["SKÚŠOBNÉ BALENIA"]
    for row in sheet_rows(ws, 4):
        trial_id = str(ws.cell(row, 1).value).strip()
        parent_id = str(ws.cell(row, 2).value).strip()
        parent = originals.get(parent_id)
        if parent is None:
            raise RuntimeError(f"Missing parent product {parent_id} for {trial_id}")
        trial_category_label = str(ws.cell(row, 3).value).strip()
        trial_categories = {
            "Suché krmivo": "dry",
            "Mokré krmivo": "wet",
            "Maškrty": "treats",
        }
        trial_category = trial_categories.get(trial_category_label)
        if trial_category is None:
            raise RuntimeError(f"Unknown trial category {trial_category_label} for {trial_id}")
        name = str(ws.cell(row, 4).value).strip()
        brand = str(ws.cell(row, 5).value).strip() if ws.cell(row, 5).value else None
        type_value = str(ws.cell(row, 6).value).strip() if ws.cell(row, 6).value else parent["type"]
        flavor = str(ws.cell(row, 10).value).strip() if ws.cell(row, 10).value else parent["flavor"]
        use = str(ws.cell(row, 11).value).strip() if ws.cell(row, 11).value else parent["use"]
        price = ws.cell(row, 12).value
        price = round_money(price) if isinstance(price, (int, float)) else None
        if price is None:
            raise RuntimeError(f"Missing trial price for {trial_id}")
        if price <= 0:
            raise RuntimeError(f"Missing trial price for {trial_id}")
        weight = ws.cell(row, 9).value
        weight = int(weight) if isinstance(weight, (int, float)) else None
        if weight is None:
            raise RuntimeError(f"Missing trial weight for {trial_id}")
        if weight != (250 if trial_category in ("dry", "wet") else 40):
            raise RuntimeError(f"Unexpected trial weight {weight} g for {trial_id}")
        package = f"{weight} g"
        price_per_kg = round_money(price / (weight / 1000))
        description = parent["description"]
        photo = parent["photoUrl"]
        if not (ROOT / photo).is_file():
            raise RuntimeError(f"Missing trial photo for {trial_id}: {photo}")
        products.append({
            "id": trial_id,
            "name": name,
            "brand": brand,
            "category": "trial",
            "categoryLabel": "Skúšobné balenia",
            "trialCategory": trial_category,
            "trialCategoryLabel": trial_category_label,
            "type": type_value,
            "package": package,
            "weightGrams": weight,
            "originalPackage": str(ws.cell(row, 7).value).strip() if ws.cell(row, 7).value else parent["package"],
            "originalWeightGrams": int(ws.cell(row, 8).value) if isinstance(ws.cell(row, 8).value, (int, float)) else parent["weightGrams"],
            "volumeLitres": None,
            "flavor": flavor,
            "use": use,
            "price": price,
            "pricePerKg": price_per_kg,
            "description": description,
            "parameters": None,
            "sourceUrl": None,
            "photoSearchUrl": None,
            "photoUrl": photo,
            "photoStatus": "verified",
            "isTrial": True,
            "parentId": parent_id,
            "priceNote": None,
            "photoContributor": "Ilustrácia z katalógu",
            "photoLicense": "Ilustračný materiál",
            "photoLicenseUrl": None,
        })

    if len(products) != 470:
        raise RuntimeError(f"Expected 470 products, got {len(products)}")
    ids = [product["id"] for product in products]
    if len(set(ids)) != 470:
        raise RuntimeError("Duplicate product IDs found")
    for product in products:
        description = product.get("description", "")
        if not description or not re.search(r"[.!?…][\"”’)]*$", description):
            raise RuntimeError(f"Incomplete product description for {product['id']}")
        if clean_description(description) != description:
            raise RuntimeError(f"Unclean product description for {product['id']}")
        if product.get("isTrial"):
            parent = originals.get(product["parentId"])
            if parent is None or description != parent["description"]:
                raise RuntimeError(f"Trial description does not match its parent for {product['id']}")

    json_text = json.dumps(products, ensure_ascii=False, indent=2)
    PRODUCTS_JS.write_text(
        "/* Product data imported from the Excel workbook and PDF catalogue. */\n"
        "window.MACACI_PRODUCTS = " + json_text + ";\n",
        encoding="utf-8",
    )

    with PHOTO_CSV.open("r", encoding="utf-8-sig", newline="") as source:
        rows = list(csv.reader(source))
    header = rows[0]
    data = []
    for row in rows[1:]:
        if not row:
            continue
        product_id = row[0].strip()
        if not product_id:
            continue
        if product_id.startswith("SB"):
            parent_id = next((p["parentId"] for p in products if p["id"] == product_id), None)
            if parent_id:
                photo = next(p["photoUrl"] for p in products if p["id"] == parent_id)
                name = next(p["name"] for p in products if p["id"] == parent_id)
                flavor = next(p["flavor"] for p in products if p["id"] == parent_id) or ""
            else:
                photo = ""
                name = row[2]
                flavor = ""
        else:
            product = next((p for p in products if p["id"] == product_id), None)
            photo = product["photoUrl"] if product else ""
            name = product["name"] if product else row[2]
            flavor = product["flavor"] if product and product["flavor"] else ""
        data.append([product_id, row[1], name, flavor, photo, "/" + photo])

    with PHOTO_CSV.open("w", encoding="utf-8", newline="") as target:
        writer = csv.writer(target)
        writer.writerow(header)
        writer.writerows(data)

    print(f"Generated {len(products)} products")
    print(f"Descriptions found: {len(pdf_descriptions)}")


if __name__ == "__main__":
    main()
