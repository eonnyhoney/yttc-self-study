"""Renders the 5 recap pages' cloze sentences as a fill-in-the-blank
worksheet: blanks to write on, answers collapsed per page underneath. Reuses
the same cloze data the content quiz draws from, so the worksheet can never
drift out of sync with what the quiz actually asks.
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nav import esc, find_blank, render_nav_shell, render_lnb, HEAD_LINKS, BODY_SCRIPT  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'data', 'content-source.json')
OUT = os.path.join(BASE, 'recap-worksheet.html')

# Fixed seed: the worksheet is a static, reviewable document (unlike the
# quiz's per-session randomization), so option order should stay the same
# across rebuilds rather than reshuffling every time the build runs.
_RNG = random.Random(20260814)


def select_choices(blank, unit):
    """4 shuffled options (blank + its 3 curated distractors) for a
    concept-phrase dropdown. The distractors are hand-picked per blank in
    content-source.json's selectBlanks (sibling facts from the same
    sentence/unit, or precise word-swaps of the real answer) — a
    shape-matched pool from unrelated sentences produced options that were
    obviously wrong by grammar alone, without requiring any real recall."""
    distractors = (unit.get('selectBlanks') or {}).get(blank)
    if not distractors:
        return None
    choices = [blank] + list(distractors)
    _RNG.shuffle(choices)
    return choices

PAGE_ORDER = ['p.214', 'p.215', 'p.216', 'p.217', 'p.218']
PAGE_TITLES = {
    'p.214': 'Foundations of Yoga',
    'p.215': "Patanjali's Yoga Sutras",
    'p.216': 'Hatha Yoga Texts',
    'p.217': 'Prana & Kundalini',
    'p.218': 'Meditation Lab',
}


def render_blank_group(n, answer, blank_id, unit_id, choices=None):
    """One blank, one field, sized to the whole answer. Splitting per word
    (tried and reverted) works for a genuine 2-word term like "TO UNITE" but
    falls apart on a phrase like "3000 BC to 100AD" — four tiny boxes with no
    room to just recall the gist. `unit_id` lets the give-up button record the
    miss against the same id the Content quiz's SRS tracks, so giving up here
    actually resurfaces the concept there.

    `choices`, when given, renders a <select> instead of a typed <input>: for
    a genuine concept phrase ("stopping the thoughts"), recognizing the right
    idea among distractors is the actual skill being tested, not reproducing
    the manual's exact wording from memory."""
    if choices:
        options = ['<option value="">— choose —</option>'] + [
            '<option value="' + esc(c) + '">' + esc(c) + '</option>' for c in choices
        ]
        field = (
            '<select class="blank-input" id="b-' + esc(blank_id) + '" '
            'data-key="' + esc(blank_id) + '" data-answer="' + esc(answer) + '">'
            + ''.join(options) +
            '</select>'
        )
    else:
        field = (
            '<input type="text" class="blank-input" id="b-' + esc(blank_id) + '" '
            'data-key="' + esc(blank_id) + '" data-answer="' + esc(answer) + '" '
            'autocomplete="off" autocapitalize="off" spellcheck="false">'
        )
    return (
        '<span class="blank-wrap" data-unit="' + esc(unit_id) + '" data-blank="' + esc(blank_id) + '">'
        '<span class="blank-n">(' + str(n) + ')</span>'
        + field +
        '<button type="button" class="give-up-btn" title="Give up: reveal this answer and add it to the review queue">&#127987;&#65039;</button>'
        '</span>'
    )


def numbered_blanks(text, blanks, unit=None):
    """Locates each blank's position in the sentence and replaces it with a
    numbered field the reader fills in, numbered by where it actually falls
    in the sentence (not by the order the data happens to list them in).
    `unit` is required to render fields (each needs a stable, page-unique
    key for localStorage, and its own selectBlanks for dropdown lookup);
    pass None to get plain (n) markers for the answer key, which has no
    field to key."""
    spans = []
    for b in blanks:
        idx = find_blank(text, b)
        if idx == -1:
            continue
        spans.append((idx, idx + len(b), b))
    spans.sort()

    out = []
    last = 0
    key = []
    for i, (start, end, b) in enumerate(spans, 1):
        out.append(esc(text[last:start]))
        if unit is None:
            out.append('<span class="blank">(' + str(i) + ')</span>')
        else:
            unit_id = unit['id']
            blank_id = esc(unit_id) + '__' + str(i)
            choices = select_choices(b, unit)
            out.append(render_blank_group(i, b, blank_id, unit_id, choices))
        key.append((i, b))
        last = end
    out.append(esc(text[last:]))
    return ''.join(out), key


def render_item(n, unit):
    sentence, _key = numbered_blanks(unit['text'], unit['blanks'], unit=unit)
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
""" + HEAD_LINKS + """
<link rel="stylesheet" href="worksheet.css">
</head>
<body class="notes-page">
{nav}
<div class="n-header-block">
  <h1>Recap Fill-in-the-Blank</h1>
  <p class="n-sub">The 5 recap pages, blanked out. Fill from memory, then open each page's answers to check.</p>
</div>
{sections}
<script src="storage.js"></script>
<script src="srs.js"></script>
<script src="worksheet.js"></script>
""" + BODY_SCRIPT + """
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

    lnb = render_lnb([
        (PAGE_TITLES[p], '#' + p.replace('.', '-'))
        for p in PAGE_ORDER
    ])
    nav = render_nav_shell('recap-worksheet.html', lnb)
    sections = ''.join(
        '<div id="' + p.replace('.', '-') + '">' + render_page_section(p, by_page.get(p, [])) + '</div>'
        for p in PAGE_ORDER
    )

    page = PAGE_TEMPLATE.format(nav=nav, sections=sections)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', OUT, '(%d bytes, %d sentences)' % (len(page), len(cloze)))


if __name__ == '__main__':
    main()
