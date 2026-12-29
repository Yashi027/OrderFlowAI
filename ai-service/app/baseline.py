"""Deterministic catalogue matcher. No third-party imports, so evaluation scripts can reuse it.

Guiding rule: when in doubt, return quantity=None and flag it. A missing quantity is
caught by the reviewer; a wrong one may be shipped.
"""
import re

UNIT_WORDS = {
    'case': 'case', 'cases': 'case', 'carton': 'carton', 'cartons': 'carton', 'ctn': 'carton',
    'box': 'box', 'boxes': 'box', 'packet': 'packet', 'packets': 'packet', 'pkt': 'packet',
    'pkts': 'packet', 'pack': 'packet', 'packs': 'packet', 'piece': 'piece', 'pieces': 'piece',
    'pc': 'piece', 'pcs': 'piece', 'bag': 'bag', 'bags': 'bag', 'peti': 'peti', 'bori': 'bori',
    'dozen': 'dozen', 'jar': 'jar', 'jars': 'jar',
}

NOT_A_QUANTITY = re.compile(
    r'(?:₹|\brs\.?|\binr)\s*\d+(?:\.\d+)?'
    r'|\d+(?:\.\d+)?\s*(?:kg|gms|gm|g|ml|ltr|litre|liter|l|rs|rupees?|rupaye|wala|wali|wale|baje)\b',
    re.I)
SEPARATORS = re.compile(r'[,;\n+&|]|(?<!\d)\.|\.(?!\d)|\b(?:aur|and)\b', re.I)
NUMBER = re.compile(r'(?<![\w.])(\d+(?:\.\d+)?)(?![\w.]*\d)')


def _alias_pattern(alias):
    """Match 'Parle-G', 'parle g' and 'parleg', but never inside a longer word."""
    parts = [re.escape(p) for p in re.split(r'[\s\-]+', alias.strip()) if p]
    if not parts:
        return None
    return re.compile(r'(?<!\w)' + r'[\s\-]*'.join(parts) + r'(?!\w)', re.I)


def find_mentions(message, catalogue):
    """Return (mentions, ambiguous_texts). Longest alias wins; spans never overlap."""
    candidates = {}
    for index, product in enumerate(catalogue):
        if not product.get('verified') or product.get('active') is False:
            continue
        for alias in [product.get('productName', '')] + list(product.get('aliases') or []):
            pattern = _alias_pattern(str(alias or ''))
            if pattern:
                for match in pattern.finditer(message):
                    candidates.setdefault(match.span(), set()).add(index)
    mentions, ambiguous, taken = [], [], []
    for (start, end), products in sorted(candidates.items(), key=lambda c: (c[0][0] - c[0][1], c[0][0])):
        if any(start < e and end > s for s, e in taken):
            continue
        taken.append((start, end))
        if len(products) > 1:
            ambiguous.append(message[start:end])
        else:
            mentions.append((start, end, catalogue[next(iter(products))]))
    return sorted(mentions, key=lambda m: m[0]), ambiguous


def _quantity_in(window):
    cleaned = NOT_A_QUANTITY.sub(' ', window)
    cleaned = re.sub(r'(\d)(?=(?:' + '|'.join(UNIT_WORDS) + r')\b)', r'\1 ', cleaned, flags=re.I)
    numbers = NUMBER.findall(cleaned)
    unit = next((UNIT_WORDS[w] for w in re.findall(r'[a-z]+', cleaned.lower()) if w in UNIT_WORDS), None)
    value = float(numbers[0]) if len(numbers) == 1 else None
    return (value if value and value > 0 else None), unit, len(numbers)


def extract_baseline(message, catalogue):
    """Return (items as dicts, flags)."""
    items, flags = [], []
    mentions, ambiguous = find_mentions(message, catalogue)
    boundaries = [m.span() for m in SEPARATORS.finditer(message)
                  if not any(s <= m.start() < e for s, e, _ in mentions)]
    segments, previous = [], 0
    for start, end in boundaries + [(len(message), len(message))]:
        segments.append((previous, start))
        previous = end

    for seg_start, seg_end in segments:
        inside = [m for m in mentions if seg_start <= m[0] < seg_end]
        if not inside:
            continue
        
        prefix_style = _quantity_in(message[seg_start:inside[0][0]])[2] > 0
        for i, (start, end, product) in enumerate(inside):
            if prefix_style:
                window = message[inside[i - 1][1] if i else seg_start:start]
            else:
                window = message[end:inside[i + 1][0] if i + 1 < len(inside) else seg_end]
            quantity, unit, _ = _quantity_in(window)
            catalogue_unit = product.get('orderUnit')
            if unit and catalogue_unit and UNIT_WORDS.get(catalogue_unit.lower(), catalogue_unit.lower()) != unit:
                flags.append(f"Message says '{unit}' but the catalogue order unit for "
                             f"{product['productName']} is '{catalogue_unit}'.")
            items.append({
                'productName': product.get('productName', ''), 'company': product.get('company'),
                'brand': product.get('brand'), 'quantity': quantity,
                'unit': unit or catalogue_unit or 'unspecified',
                'confidence': 0.78 if quantity else 0.35, 'catalogueMatch': True,
            })

    for text in ambiguous:
        flags.append(f"'{text}' matches more than one catalogue product; add it manually.")
    if not items:
        flags.append('No known catalogue item recognised; manual identification required.')
    if any(item['quantity'] is None for item in items):
        flags.append('Quantity is missing or ambiguous.')
    flags.append('Verify units, pack sizes and every extracted field before approval.')
    return items, flags
