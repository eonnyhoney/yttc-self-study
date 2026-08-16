import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOCAB_PATH = os.path.join(BASE, 'data', 'vocab.js')
EN_PATH = os.path.join(BASE, 'data', 'en-definitions.json')


def main():
    with open(VOCAB_PATH, encoding='utf-8') as f:
        text = f.read()
    prefix = 'window.VOCAB = '
    assert text.startswith(prefix), 'unexpected vocab.js format'
    body = text[len(prefix):].rstrip()
    assert body.endswith(';'), 'unexpected vocab.js format'
    entries = json.loads(body[:-1])

    with open(EN_PATH, encoding='utf-8') as f:
        en = json.load(f)

    missing = [e['id'] for e in entries if e['id'] not in en]
    assert not missing, 'missing English definitions for: %s' % missing

    for e in entries:
        e['descriptionEn'] = en[e['id']]

    with open(VOCAB_PATH, 'w', encoding='utf-8') as f:
        f.write('window.VOCAB = ')
        f.write(json.dumps(entries, ensure_ascii=False, indent=2))
        f.write(';\n')

    print('merged descriptionEn into %d entries' % len(entries))


if __name__ == '__main__':
    main()
