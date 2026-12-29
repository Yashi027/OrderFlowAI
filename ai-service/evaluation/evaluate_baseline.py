"""
Tiny smoke evaluation on explicitly synthetic examples; not a business accuracy claim.

Runs the same matcher the service uses, against a throwaway two-product demo catalogue.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.baseline import extract_baseline 

CASES = Path(__file__).with_name('sample_cases.json')
DEMO_CATALOGUE = [
    {'productName': 'Parle-G', 'aliases': ['Parle G'], 'verified': True},
    {'productName': 'Bingo Mad Angles', 'aliases': ['Mad Angles'], 'verified': True},
]


def main():
    cases = json.loads(CASES.read_text(encoding='utf-8'))
    exact = quantity = 0
    for case in cases:
        items, _ = extract_baseline(case['message'], DEMO_CATALOGUE)
        exact += [i['productName'] for i in items] == case['expected_products']
        quantity += [i['quantity'] for i in items] == case['expected_quantities']
    n = len(cases)
    print(f'Dataset: synthetic demo only | cases: {n}')
    print(f'Product-list exact match: {exact}/{n} = {exact / n:.1%}')
    print(f'Quantity-list exact match: {quantity}/{n} = {quantity / n:.1%}')
    print('Do not report this tiny smoke-test score as production or distributor accuracy.')


if __name__ == '__main__':
    main()
