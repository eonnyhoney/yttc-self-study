"""Renders a bilingual, printable exam-review page straight from the content
quiz's source data. Static HTML on purpose: this is read before the exam,
not clicked through, so it should open instantly and print cleanly with no
JS dependency for its content.
"""
import html
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'data', 'content-source.json')
OUT = os.path.join(BASE, 'notes.html')

SUBJECT_ORDER = ['Philosophy', 'Meditation', 'Anatomy', 'Asana']


def esc(s):
    # quote=True (the default) so this is always safe to place inside a
    # double-quoted HTML attribute, not just in text content. A blank whose
    # answer contains a literal '"' (e.g. 30") broke data-answer="..." when
    # this used quote=False.
    return html.escape(str(s if s is not None else ''))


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


def render_subject_units(units, subject, skip_ids=()):
    rows = [u for u in units if u['subject'] == subject and u['id'] not in skip_ids]
    return ''.join(unit_card(u) for u in rows)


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

    poses = questions  # list of mc questions with a "Pose — Area" topic
    grouped = {}
    order = []
    for q in poses:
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


PAGE_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>YTTC Exam Notes</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="notes.css">
</head>
<body class="notes-page">
<header class="n-header">
  <nav class="n-toc">
    <a href="index.html" class="n-logo">YTTC Study</a>
    <a href="#philosophy">Philosophy</a>
    <a href="#meditation">Meditation</a>
    <a href="#anatomy">Anatomy</a>
    <a href="#asana">Asana</a>
    <a href="index.html" class="n-back">← Back to quiz</a>
  </nav>
  <h1>YTTC Exam Notes</h1>
  <p class="n-sub">Everything the exam draws from, in one pass. English first, Korean underneath.</p>
</header>

<section id="philosophy" class="n-section">
  <h2>Philosophy</h2>
  {philosophy}
</section>

<section id="meditation" class="n-section">
  <h2>Meditation</h2>
  {meditation}
</section>

<section id="anatomy" class="n-section">
  <h2>Anatomy</h2>
  <h3 class="n-subsection">Instructor's review questions (highest priority)</h3>
  {anatomy_priority}
  <h3 class="n-subsection">General content</h3>
  {anatomy}
  <h3 class="n-subsection">System summaries</h3>
  {anatomy_essays}
</section>

<section id="asana" class="n-section">
  <h2>Asana</h2>
  {asana}
  <h3 class="n-subsection">Pose quick reference</h3>
  {asana_poses}
</section>

</body>
</html>
"""


def main():
    with open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    units = data['units']
    questions = data['questions']

    asana_mc = [q for q in questions if q['subject'] == 'Asana' and q['type'] == 'mc']
    priority_ids = [u['id'] for u in units if u.get('importance') == 'core']

    page = PAGE_TEMPLATE.format(
        philosophy=render_subject_units(units, 'Philosophy'),
        meditation=render_subject_units(units, 'Meditation'),
        anatomy_priority=render_priority_units(units, priority_ids),
        anatomy=render_subject_units(units, 'Anatomy', skip_ids=set(priority_ids)),
        anatomy_essays=render_anatomy_essays(questions),
        asana=render_subject_units(units, 'Asana'),
        asana_poses=render_asana_pose_table(asana_mc, units),
    )
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', OUT, '(%d bytes)' % len(page))


if __name__ == '__main__':
    main()
