"""Renders the exam-scope content as bilingual read-through pages: a landing
page linking to one page per subject, each with a GNB (site-wide) and an LNB
(subject switcher + this page's own chapter jumps). Static HTML on purpose:
read before the exam, not clicked through, so it should open instantly and
print cleanly with no JS dependency for its content.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nav import esc, render_nav_shell, render_category_lnb, HEAD_LINKS, BODY_SCRIPT  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'data', 'content-source.json')

# Philosophy's own chapter split mirrors the recap worksheet's page grouping —
# same 4 source pages, same titles, so the two artifacts read consistently.
PHIL_PAGE_TITLES = [
    ('p.214', 'Foundations of Yoga'),
    ('p.215', "Patanjali's Yoga Sutras"),
    ('p.216', 'Hatha Yoga Texts'),
    ('p.217', 'Prana & Kundalini'),
]


def bilingual(en_html, ko_text):
    """EN block plus an optional KO block below it, tagged like the quiz panel."""
    out = '<div class="n-en">' + en_html + '</div>'
    if ko_text:
        out += '<p class="n-ko"><span class="n-tag">KO</span>' + esc(ko_text) + '</p>'
    return out


def unit_body(u):
    t = u['type']
    if t in ('set', 'ordered-list'):
        tag = 'ol' if t == 'ordered-list' else 'ul'
        items = ''.join(
            '<li>' + esc(it['en']) +
            (' <span class="n-note">(' + esc(it['note']) + ')</span>' if it.get('note') else '') +
            '</li>'
            for it in u['items']
        )
        return '<' + tag + ' class="n-list">' + items + '</' + tag + '>'
    if t == 'table':
        head = ''.join('<th>' + esc(c) + '</th>' for c in u['columns'])
        rows = ''.join(
            '<tr>' + ''.join('<td>' + esc(c) + '</td>' for c in r) + '</tr>'
            for r in u['rows']
        )
        return ('<table class="n-table"><thead><tr>' + head + '</tr></thead>'
                '<tbody>' + rows + '</tbody></table>')
    if t == 'fact':
        return ('<p class="n-fact-q">' + esc(u['prompt']) + '</p>'
                '<p class="n-fact-a">' + esc(u['answer']) + '</p>')
    if t == 'pair':
        return ('<p class="n-pair">' + esc(u['left']['en']) + ' <span class="n-arrow">=</span> '
                + esc(u['right']['en']) + '</p>')
    if t == 'cloze':
        return '<p class="n-cloze">“' + esc(u['text']) + '”</p>'
    return ''


def unit_card(u, priority=False):
    body = bilingual(unit_body(u), u.get('explanationKo'))
    badge = '<span class="n-priority">★ Priority</span>' if priority else ''
    card_class = 'n-card n-card-priority' if priority else 'n-card'
    return (
        '<div class="' + card_class + '">'
        '<div class="n-card-head"><h3>' + esc(u['topic']) + badge + '</h3>'
        '<span class="n-source">' + esc(u['source']) + '</span></div>'
        + body + '</div>'
    )


def render_units(units, skip_ids=()):
    return ''.join(unit_card(u) for u in units if u['id'] not in skip_ids)


def render_priority_units(units, ids):
    by_id = {u['id']: u for u in units}
    return ''.join(unit_card(by_id[i], priority=True) for i in ids if i in by_id)


def render_anatomy_essays(questions):
    essays = [q for q in questions if q['subject'] == 'Anatomy' and q['type'] == 'essay']
    out = ''
    for e in essays:
        points = ''.join('<li>' + esc(p) + '</li>' for p in e['keyPoints'])
        en = '<p class="n-essay-q">' + esc(e['question']) + '</p><ul class="n-list">' + points + '</ul>'
        out += (
            '<div class="n-card">'
            '<div class="n-card-head"><h3>' + esc(e['id'].replace('anat.essay.', '').replace('-', ' ').title())
            + '</h3><span class="n-source">' + esc(e['source']) + '</span></div>'
            + bilingual(en, e.get('explanationKo')) + '</div>'
        )
    return out


def render_asana_pose_table(questions, units):
    # The pose classification reference already spells "Sanskrit (English)" for
    # every studied pose; reuse it so the quick-reference table doesn't repeat
    # a second, possibly-drifting name list.
    name_map = {}
    ref = next((u for u in units if u['id'] == 'asana.pose-classification-reference'), None)
    if ref:
        for pose, _cls in ref['rows']:
            base = pose.split(' (')[0].strip()
            name_map[base] = pose
            # "Tadasana/Samasthiti (Mountain Pose)" is filed under either half
            # of the slash elsewhere in the data, so both need to resolve.
            if '/' in base:
                for alt in base.split('/'):
                    name_map.setdefault(alt.strip(), pose)

    grouped = {}
    order = []
    for q in questions:
        topic = q.get('topic') or ''
        if ' — ' not in topic:
            continue
        name, _, area = topic.partition(' — ')
        if name not in grouped:
            grouped[name] = {}
            order.append(name)
        answer = q['choices'][q['answerIndex']]
        grouped[name][area] = (answer, q.get('explanationKo', ''))

    rows = []
    for name in order:
        areas = grouped[name]
        cell = lambda key: (
            '<div class="n-en">' + esc(areas[key][0]) + '</div>'
            + ('<p class="n-ko"><span class="n-tag">KO</span>' + esc(areas[key][1]) + '</p>' if areas[key][1] else '')
        ) if key in areas else '<span class="n-empty">—</span>'
        rows.append(
            '<tr><th>' + esc(name_map.get(name, name)) + '</th>'
            '<td>' + cell('Benefits') + '</td>'
            '<td>' + cell('Contraindications') + '</td>'
            '<td>' + cell('Cueing') + '</td></tr>'
        )
    return (
        '<div class="n-pose-table-wrap"><table class="n-pose-table">'
        '<thead><tr><th>Pose</th><th>Benefits</th><th>Contraindications</th><th>Cueing</th></tr></thead>'
        '<tbody>' + ''.join(rows) + '</tbody></table></div>'
    )


PAGE_SHELL = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="notes.css">
""" + HEAD_LINKS + """
</head>
<body class="notes-page">
{nav}
{body}
""" + BODY_SCRIPT + """
</body>
</html>
"""


def write_page(path, title, active_href, lnb_html, body):
    page = PAGE_SHELL.format(
        title=esc(title),
        nav=render_nav_shell(active_href, lnb_html),
        body=body,
    )
    with open(path, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', path, '(%d bytes)' % len(page))


def build_landing(out_dir):
    cards = [
        ('Philosophy', 'notes-philosophy.html', 'The 4 recap pages, in full.'),
        ('Meditation', 'notes-meditation.html', 'The 1-page recap, in full.'),
        ('Anatomy', 'notes-anatomy.html', "Instructor's questions, general content, system essays."),
        ('Asana', 'notes-asana.html', 'Classification, plus a benefit/caution/cueing table per pose.'),
    ]
    card_html = ''.join(
        '<a href="' + href + '" class="mode-card">'
        '<span class="mode-title">' + esc(title) + '</span>'
        '<span class="mode-desc">' + esc(desc) + '</span>'
        '</a>'
        for title, href, desc in cards
    )
    body = (
        '<div class="n-header-block">'
        '<h1>Summary Notes</h1>'
        '<p class="n-sub">Everything the exam draws from. English first, Korean underneath. Pick a subject.</p>'
        '</div>'
        '<div class="mode-cards">' + card_html + '</div>'
    )
    write_page(os.path.join(out_dir, 'notes.html'), 'YTTC Summary Notes', 'notes.html', '', body)


def build_philosophy(out_dir, units):
    phil = [u for u in units if u['subject'] == 'Philosophy']
    by_page = {}
    for u in phil:
        by_page.setdefault(u['source'], []).append(u)

    chapters = [(t, '#' + p.replace('.', '-')) for p, t in PHIL_PAGE_TITLES]
    lnb = render_category_lnb('notes-philosophy.html', chapters)

    sections = ''
    for page, title in PHIL_PAGE_TITLES:
        sections += (
            '<section id="' + page.replace('.', '-') + '" class="n-section">'
            '<h2>' + esc(title) + ' <span class="n-source">(' + esc(page) + ')</span></h2>'
            + render_units(by_page.get(page, [])) +
            '</section>'
        )
    body = '<div class="n-header-block"><h1>Philosophy</h1></div>' + sections
    write_page(os.path.join(out_dir, 'notes-philosophy.html'), 'Philosophy — YTTC Notes',
               'notes.html', lnb, body)


def build_meditation(out_dir, units):
    med = [u for u in units if u['subject'] == 'Meditation']
    lnb = render_category_lnb('notes-meditation.html')
    body = (
        '<div class="n-header-block"><h1>Meditation</h1></div>'
        '<section class="n-section">' + render_units(med) + '</section>'
    )
    write_page(os.path.join(out_dir, 'notes-meditation.html'), 'Meditation — YTTC Notes',
               'notes.html', lnb, body)


def build_anatomy(out_dir, units, questions):
    priority_ids = [u['id'] for u in units if u.get('importance') == 'core']
    chapters = [
        ("Instructor's questions", '#priority'),
        ('General content', '#general'),
        ('System summaries', '#essays'),
    ]
    lnb = render_category_lnb('notes-anatomy.html', chapters)
    body = (
        '<div class="n-header-block"><h1>Anatomy</h1></div>'
        '<section id="priority" class="n-section">'
        '<h2>Instructor’s review questions (highest priority)</h2>'
        + render_priority_units(units, priority_ids) +
        '</section>'
        '<section id="general" class="n-section">'
        '<h2>General content</h2>'
        + render_units([u for u in units if u['subject'] == 'Anatomy'], skip_ids=set(priority_ids)) +
        '</section>'
        '<section id="essays" class="n-section">'
        '<h2>System summaries</h2>'
        + render_anatomy_essays(questions) +
        '</section>'
    )
    write_page(os.path.join(out_dir, 'notes-anatomy.html'), 'Anatomy — YTTC Notes',
               'notes.html', lnb, body)


def build_asana(out_dir, units, questions):
    asana_mc = [q for q in questions if q['subject'] == 'Asana' and q['type'] == 'mc']
    chapters = [
        ('Classification', '#classification'),
        ('Pose quick reference', '#poses'),
    ]
    lnb = render_category_lnb('notes-asana.html', chapters)
    body = (
        '<div class="n-header-block"><h1>Asana</h1></div>'
        '<section id="classification" class="n-section">'
        '<h2>Classification</h2>'
        + render_units([u for u in units if u['subject'] == 'Asana']) +
        '</section>'
        '<section id="poses" class="n-section">'
        '<h2>Pose quick reference</h2>'
        + render_asana_pose_table(asana_mc, units) +
        '</section>'
    )
    write_page(os.path.join(out_dir, 'notes-asana.html'), 'Asana — YTTC Notes',
               'notes.html', lnb, body)


def main():
    with open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    units = data['units']
    questions = data['questions']

    build_landing(BASE)
    build_philosophy(BASE, units)
    build_meditation(BASE, units)
    build_anatomy(BASE, units, questions)
    build_asana(BASE, units, questions)


if __name__ == '__main__':
    main()
