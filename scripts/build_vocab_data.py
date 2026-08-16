import json
import re
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_PATH = os.path.join(BASE, 'data', 'raw-sheet-export.md')
OUT_PATH = os.path.join(BASE, 'data', 'vocab.js')
TAB_NAMES = ['철학', '기법', '아사나', '해부생리', '큐', '티칭']


# The sheet arrives as markdown, so characters that are markdown syntax come
# through backslash-escaped ("2\~4회"). Nothing downstream renders markdown.
MD_ESCAPE = re.compile(r'\\([~*_`\[\]()#+\-.!])')

# A handful of headwords carry a Korean part-of-speech note from the sheet.
# The exam is in English, so the note is given in English.
TERM_NOTES = {
    '큐 동사': 'cue verb',
}


def clean_text(value):
    if not value:
        return value
    out = MD_ESCAPE.sub(r'\1', value)
    for ko, en in TERM_NOTES.items():
        out = out.replace('(' + ko + ')', '(' + en + ')')
    return out


def parse_row(line):
    line = line.strip()
    assert line.startswith('|') and line.endswith('|'), 'not a table row: %r' % line
    cells = line[1:-1].split('|')
    return [c.strip() for c in cells]


def split_into_tables(text):
    tables = []
    current = []
    for line in text.split('\n'):
        if line.strip() == '':
            if current:
                tables.append(current)
                current = []
            continue
        current.append(line)
    if current:
        tables.append(current)
    return tables


def build_entries(tab_name, block, seen_ids):
    rows = [parse_row(l) for l in block]
    header = rows[2]
    data_rows = rows[3:]
    has_sanskrit = '산스크리트' in header[1]
    entries = []
    for cells in data_rows:
        if has_sanskrit:
            padded = (cells + [''] * 7)[:7]
            term, sanskrit, pron, ctx, desc, syn, page = padded
        else:
            padded = (cells + [''] * 6)[:6]
            term, pron, ctx, desc, syn, page = padded
            sanskrit = ''
        term = clean_text(term)
        if not term:
            continue
        base_id = tab_name + '::' + term
        n = seen_ids.get(base_id, 0)
        seen_ids[base_id] = n + 1
        entry_id = base_id if n == 0 else base_id + '#' + str(n + 1)
        entries.append({
            'id': entry_id,
            'category': tab_name,
            'term': term,
            'sanskrit': clean_text(sanskrit),
            'pronunciation': clean_text(pron),
            'contextMeaning': clean_text(ctx),
            'description': clean_text(desc),
            'synonyms': clean_text(syn),
            'page': clean_text(page),
        })
    return entries


def main():
    with open(RAW_PATH, encoding='utf-8') as f:
        text = f.read()

    tables = split_into_tables(text)
    assert len(tables) == len(TAB_NAMES), \
        'expected %d tables, got %d' % (len(TAB_NAMES), len(tables))

    seen_ids = {}
    all_entries = []
    for tab_name, block in zip(TAB_NAMES, tables):
        all_entries.extend(build_entries(tab_name, block, seen_ids))

    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write('window.VOCAB = ')
        f.write(json.dumps(all_entries, ensure_ascii=False, indent=2))
        f.write(';\n')

    counts = {t: sum(1 for e in all_entries if e['category'] == t) for t in TAB_NAMES}
    print('counts:', counts)
    print('total:', len(all_entries))
    assert len(all_entries) > 800, 'suspiciously low entry count: %d' % len(all_entries)
    for t in TAB_NAMES:
        assert counts[t] > 0, 'category %s has zero entries' % t


if __name__ == '__main__':
    main()
