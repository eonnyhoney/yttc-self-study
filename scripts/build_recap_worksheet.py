"""Renders the 5 recap pages' cloze sentences as a fill-in-the-blank
worksheet: blanks to write on, answers collapsed per page underneath. Reuses
the same cloze data the content quiz draws from, so the worksheet can never
drift out of sync with what the quiz actually asks.
"""
import html
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'data', 'content-source.json')
OUT = os.path.join(BASE, 'recap-worksheet.html')

PAGE_ORDER = ['p.214', 'p.215', 'p.216', 'p.217', 'p.218']
PAGE_TITLES = {
    'p.214': 'Foundations of Yoga',
    'p.215': "Patanjali's Yoga Sutras",
    'p.216': 'Hatha Yoga Texts',
    'p.217': 'Prana & Kundalini',
    'p.218': 'Meditation Lab',
}


def esc(s):
    # quote=True (the default) so this is always safe to place inside a
    # double-quoted HTML attribute, not just in text content. A blank whose
    # answer contains a literal '"' (e.g. 30") broke data-answer="..." when
    # this used quote=False.
    return html.escape(str(s if s is not None else ''))


def render_blank_group(n, answer, blank_id, unit_id):
    """One blank's input(s). A multi-word answer gets one input per word —
    the classic worksheet convention of a line per word — so the number of
    blanks itself hints how many words are expected. `unit_id` lets the give-up
    button record the miss against the same id the Content quiz's SRS tracks,
    so giving up here actually resurfaces the concept there."""
    words = answer.split()
    inputs = []
    for wi, word in enumerate(words):
        key = blank_id + '_w' + str(wi)
        inputs.append(
            '<input type="text" class="blank-input" id="b-' + esc(key) + '" '
            'data-key="' + esc(key) + '" data-answer="' + esc(word) + '" '
            'autocomplete="off" autocapitalize="off" spellcheck="false">'
        )
    return (
        '<span class="blank-wrap" data-unit="' + esc(unit_id) + '" data-blank="' + esc(blank_id) + '">'
        '<span class="blank-n">(' + str(n) + ')</span>'
        + ''.join(inputs) +
        '<button type="button" class="give-up-btn" title="Give up: reveal this answer and add it to the review queue">&#127987;&#65039;</button>'
        '</span>'
    )


def numbered_blanks(text, blanks, unit_id=None):
    """Locates each blank's position in the sentence and replaces it with a
    numbered input the reader types into, numbered by where it actually falls
    in the sentence (not by the order the data happens to list them in).
    `unit_id` is required to render inputs (each needs a stable, page-unique
    key for localStorage); pass None to get plain (n) markers for the answer
    key, which has no input to key."""
    spans = []
    for b in blanks:
        idx = text.find(b)
        if idx == -1:
            continue
        spans.append((idx, idx + len(b), b))
    spans.sort()

    out = []
    last = 0
    key = []
    for i, (start, end, b) in enumerate(spans, 1):
        out.append(esc(text[last:start]))
        if unit_id is None:
            out.append('<span class="blank">(' + str(i) + ')</span>')
        else:
            blank_id = esc(unit_id) + '__' + str(i)
            out.append(render_blank_group(i, b, blank_id, unit_id))
        key.append((i, b))
        last = end
    out.append(esc(text[last:]))
    return ''.join(out), key


def render_item(n, unit):
    sentence, _key = numbered_blanks(unit['text'], unit['blanks'], unit_id=unit['id'])
    return (
        '<li class="ws-item">'
        '<p class="ws-sentence"><span class="ws-num">' + str(n) + '.</span> ' + sentence + '</p>'
        '</li>'
    )


def render_page_section(page, items):
    lis = ''.join(render_item(i, u) for i, u in enumerate(items, 1))
    return (
        '<section class="ws-page">'
        '<h2>' + esc(PAGE_TITLES.get(page, page)) + ' <span class="ws-src">(' + esc(page) + ')</span></h2>'
        '<ol class="ws-list">' + lis + '</ol>'
        '<details class="ws-answers"><summary>Show answers</summary>'
        '<ol class="ws-answer-list">' +
        ''.join(
            '<li>' + ' '.join(
                '<b>(' + str(i) + ')</b> ' + esc(b)
                for i, b in numbered_blanks(u['text'], u['blanks'])[1]
            ) + '</li>'
            for u in items
        ) +
        '</ol></details>'
        '</section>'
    )


PAGE_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>YTTC Recap Worksheet</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="notes.css">
<link rel="stylesheet" href="worksheet.css">
</head>
<body class="notes-page">
<header class="n-header">
  <nav class="n-toc">
    <a href="index.html" class="n-logo">YTTC Study</a>
    {toc}
    <a href="index.html" class="n-back">← Back to quiz</a>
  </nav>
  <h1>Recap Fill-in-the-Blank</h1>
  <p class="n-sub">The 5 recap pages, blanked out. Fill from memory, then open each page's answers to check.</p>
</header>
{sections}
<script src="storage.js"></script>
<script src="srs.js"></script>
<script src="worksheet.js"></script>
</body>
</html>
"""


def main():
    with open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    cloze = [u for u in data['units'] if u['type'] == 'cloze']

    by_page = {}
    for u in cloze:
        by_page.setdefault(u['source'], []).append(u)

    toc = ''.join(
        '<a href="#' + p.replace('.', '-') + '">' + esc(PAGE_TITLES[p]) + '</a>'
        for p in PAGE_ORDER
    )
    sections = ''.join(
        '<div id="' + p.replace('.', '-') + '">' + render_page_section(p, by_page.get(p, [])) + '</div>'
        for p in PAGE_ORDER
    )

    page = PAGE_TEMPLATE.format(toc=toc, sections=sections)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', OUT, '(%d bytes, %d sentences)' % (len(page), len(cloze)))


if __name__ == '__main__':
    main()
