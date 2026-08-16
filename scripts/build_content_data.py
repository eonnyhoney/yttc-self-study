import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nav import find_blank  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'data', 'content-source.json')
UNITS_OUT = os.path.join(BASE, 'data', 'knowledge-units.js')
QUESTIONS_OUT = os.path.join(BASE, 'data', 'content-questions.js')

SUBJECTS = {'Philosophy', 'Meditation', 'Anatomy', 'Asana'}
UNIT_TYPES = {'ordered-list', 'set', 'table', 'fact', 'pair', 'cloze'}
QUESTION_TYPES = {'mc', 'ox', 'essay'}
IMPORTANCE_TIERS = {'core', 'important', 'reference'}


def validate(units, questions):
    errors = []
    seen = set()

    def unique(entry_id, where):
        if entry_id in seen:
            errors.append('duplicate id %r (%s)' % (entry_id, where))
        seen.add(entry_id)

    for u in units:
        if not u.get('explanationKo'):
            errors.append('%s: missing explanationKo' % u.get('id'))
        if 'importance' in u and u['importance'] not in IMPORTANCE_TIERS:
            errors.append('%s: bad importance %r' % (u['id'], u['importance']))
        for key in ('id', 'subject', 'topic', 'source', 'type'):
            if not u.get(key):
                errors.append('unit missing %s: %r' % (key, u.get('id')))
        unique(u.get('id'), 'unit')
        if u.get('subject') not in SUBJECTS:
            errors.append('%s: unknown subject %r' % (u.get('id'), u.get('subject')))
        t = u.get('type')
        if t not in UNIT_TYPES:
            errors.append('%s: unknown type %r' % (u.get('id'), t))
        elif t in ('set', 'ordered-list'):
            items = u.get('items') or []
            if len(items) < 3:
                errors.append('%s: %s needs >=3 items, has %d' % (u['id'], t, len(items)))
            for item in items:
                if not isinstance(item, dict) or not item.get('en'):
                    errors.append('%s: item needs en: %r' % (u['id'], item))
        elif t == 'table':
            cols = u.get('columns') or []
            rows = u.get('rows') or []
            if len(cols) < 2:
                errors.append('%s: table needs >=2 columns' % u['id'])
            if len(rows) < 2:
                errors.append('%s: table needs >=2 rows' % u['id'])
            for row in rows:
                if len(row) != len(cols):
                    errors.append('%s: row %r has %d cells, expected %d'
                                  % (u['id'], row[:1], len(row), len(cols)))
        elif t == 'fact':
            if not u.get('prompt') or not u.get('answer'):
                errors.append('%s: fact needs prompt and answer' % u['id'])
            distractors = u.get('distractors') or []
            if len(distractors) != 3:
                errors.append('%s: fact needs exactly 3 distractors, has %d'
                              % (u['id'], len(distractors)))
            if u.get('answer') in distractors:
                errors.append('%s: a distractor equals the correct answer' % u['id'])
            if len(set(distractors)) != len(distractors):
                errors.append('%s: duplicate distractors' % u['id'])
            # blankTemplate/blankValues let a long-paragraph fact (answer +
            # near-identical distractors) render as one shared passage with
            # numbered blanks instead of repeating the whole paragraph once
            # per choice. Each values tuple must reconstruct, verbatim, its
            # corresponding text in [answer, *distractors] — a wrong hand-
            # authored split would otherwise ship a choice with silently
            # different wording than what it's supposed to represent.
            template = u.get('blankTemplate')
            values = u.get('blankValues')
            if template or values:
                if not template or not values:
                    errors.append('%s: blankTemplate and blankValues must both be present' % u['id'])
                else:
                    originals = [u.get('answer')] + distractors
                    if len(values) != len(originals):
                        errors.append('%s: blankValues has %d tuples, need %d (answer + distractors)'
                                      % (u['id'], len(values), len(originals)))
                    else:
                        for i, (orig, tup) in enumerate(zip(originals, values)):
                            rebuilt = template
                            for j, val in enumerate(tup):
                                rebuilt = rebuilt.replace('{%d}' % (j + 1), val)
                            if rebuilt != orig:
                                errors.append('%s: blankValues[%d] does not reconstruct its source text'
                                              % (u['id'], i))
        elif t == 'pair':
            for side in ('left', 'right'):
                v = u.get(side)
                if not isinstance(v, dict) or not v.get('en'):
                    errors.append('%s: %s needs en' % (u['id'], side))
        elif t == 'cloze':
            text = u.get('text') or ''
            blanks = u.get('blanks') or []
            if not text:
                errors.append('%s: cloze needs text' % u['id'])
            if not 1 <= len(blanks) <= 6:
                errors.append('%s: cloze needs 1-6 blanks, has %d' % (u['id'], len(blanks)))
            for b in blanks:
                # find_blank matches on word boundaries, same as the
                # generator (content-quiz.js's maskBlank) actually does at
                # render time — a plain `b not in text` containment check
                # would pass a blank that's really a substring collision
                # (e.g. "1" silently matching inside "15") and let it ship.
                if find_blank(text, b) == -1:
                    errors.append('%s: blank %r not found in text' % (u['id'], b))
                elif len(b) > len(text) * 0.6:
                    errors.append('%s: blank %r covers most of the sentence' % (u['id'], b))
            # selectBlanks marks which blanks the worksheet renders as a
            # multiple-choice dropdown instead of a typed input (concept
            # phrases, where the gist matters more than exact wording), and
            # carries the 3 hand-picked distractors for each — each key must
            # be one of this unit's own blanks, and each distractor list
            # must be exactly 3 distinct strings that don't include the
            # answer itself (a generic shape-matched pool made the dropdown
            # trivially easy to solve by grammar alone; these are curated to
            # be genuinely confusable).
            for b, distractors in (u.get('selectBlanks') or {}).items():
                if b not in blanks:
                    errors.append('%s: selectBlanks key %r not in blanks' % (u['id'], b))
                if len(distractors) != 3 or len(set(distractors)) != 3:
                    errors.append('%s: selectBlanks %r needs exactly 3 distinct distractors, has %r'
                                  % (u['id'], b, distractors))
                if b in distractors:
                    errors.append('%s: selectBlanks %r lists itself as a distractor' % (u['id'], b))

    for q in questions:
        if not q.get('explanationKo'):
            errors.append('%s: missing explanationKo' % q.get('id'))
        if 'importance' in q and q['importance'] not in IMPORTANCE_TIERS:
            errors.append('%s: bad importance %r' % (q['id'], q['importance']))
        for key in ('id', 'subject', 'source', 'type', 'question'):
            if not q.get(key):
                errors.append('question missing %s: %r' % (key, q.get('id')))
        unique(q.get('id'), 'question')
        t = q.get('type')
        if t not in QUESTION_TYPES:
            errors.append('%s: unknown question type %r' % (q.get('id'), t))
        elif t == 'mc':
            choices = q.get('choices') or []
            idx = q.get('answerIndex')
            if len(choices) != 4:
                errors.append('%s: mc needs 4 choices, has %d' % (q['id'], len(choices)))
            if not isinstance(idx, int) or not (0 <= idx < len(choices)):
                errors.append('%s: bad answerIndex %r' % (q['id'], idx))
        elif t == 'ox':
            if not isinstance(q.get('answer'), bool):
                errors.append('%s: ox answer must be true/false' % q['id'])
        elif t == 'essay':
            if not q.get('modelAnswer'):
                errors.append('%s: essay needs modelAnswer' % q['id'])
            if len(q.get('keyPoints') or []) < 3:
                errors.append('%s: essay needs >=3 keyPoints' % q['id'])

    return errors


def write_js(path, global_name, payload):
    with open(path, 'w', encoding='utf-8') as f:
        f.write('window.%s = ' % global_name)
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write(';\n')


def main():
    with open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    units = data['units']
    questions = data['questions']

    errors = validate(units, questions)
    if errors:
        for e in errors:
            print('ERROR:', e)
        raise SystemExit('validation failed with %d error(s)' % len(errors))

    write_js(UNITS_OUT, 'KNOWLEDGE_UNITS', units)
    # Essays need a grader the site does not have yet, so they are kept in the
    # source but not shipped to the quiz. Removing the filter re-enables them.
    askable = [q for q in questions if q['type'] != 'essay']
    write_js(QUESTIONS_OUT, 'CONTENT_QUESTIONS', askable)

    from collections import Counter
    print('units: %d %s' % (len(units), dict(Counter(u['type'] for u in units))))
    print('by subject: %s' % dict(Counter(u['subject'] for u in units)))
    print('questions: %d in source %s' % (len(questions), dict(Counter(q['type'] for q in questions))))
    print('questions: %d shipped %s' % (len(askable), dict(Counter(q['type'] for q in askable))))


if __name__ == '__main__':
    main()
