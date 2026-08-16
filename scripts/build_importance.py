"""Tags every vocab entry with an exam-importance tier.

The exam scope was given as: philosophy recap (4 pages), meditation recap
(1 page), anatomy overview weighted to bones/muscles, and asana overview plus
cueing. That scope is already captured as knowledge units and authored content
questions, so those files are the ground truth for what "on the exam" means.

Tiers:
  core      - the term actually appears in the exam-scope content
  important - a concept term in an exam subject, just not named in the recap
  reference - plain English reading vocabulary, or subjects outside the scope
"""
import json
import os
import re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOCAB_PATH = os.path.join(BASE, 'data', 'vocab.js')
UNITS_PATH = os.path.join(BASE, 'data', 'knowledge-units.js')
QUESTIONS_PATH = os.path.join(BASE, 'data', 'content-questions.js')

# Subjects the instructor named. Teaching methodology was never mentioned, so
# its terms stay at reference unless they turn up in the scope text itself.
EXAM_SUBJECT_TABS = {'철학', '기법', '아나토미', '해부생리', '아사나', '큐'}

# Cueing is explicitly examined ("어떻게 큐 할지"), but cue phrasing does not
# appear in the recap pages, so it would otherwise score as reference.
ALWAYS_IMPORTANT_TABS = {'큐'}

PLAIN_ENGLISH = re.compile(r"^[a-z][a-z\-' ]*$")


def read_js_global(path, prefix):
    with open(path, encoding='utf-8') as f:
        text = f.read()
    assert text.startswith(prefix), 'unexpected format in %s' % path
    body = text[len(prefix):].rstrip()
    assert body.endswith(';'), 'unexpected format in %s' % path
    return json.loads(body[:-1])


def scope_text(units, questions):
    """Every string a learner would meet inside the exam scope, lowercased."""
    parts = []
    for u in units:
        parts += [u.get('topic', ''), u.get('prompt', ''), u.get('answer', '')]
        for item in u.get('items', []):
            parts += [item.get('en', ''), item.get('ko', '')]
        parts += u.get('columns', [])
        for row in u.get('rows', []):
            parts += [str(c) for c in row]
        for side in ('left', 'right'):
            if u.get(side):
                parts += [u[side].get('en', ''), u[side].get('ko', '')]
    for q in questions:
        parts += [q.get('question', ''), q.get('modelAnswer', ''), q.get('explanation', '')]
        parts += q.get('keyPoints', [])
        parts += q.get('choices', [])
    return '\n'.join(p for p in parts if p).lower()


def appears_in(term, text):
    body = re.escape(term.lower())
    head = r'\b' if re.match(r'\w', term) else ''
    tail = r'\b' if re.search(r'\w$', term) else ''
    return re.search(head + body + tail, text) is not None


def is_concept_term(entry):
    """A named yoga/anatomy concept rather than a plain English reading word."""
    if entry.get('sanskrit', '').strip():
        return True
    term = entry['term']
    if PLAIN_ENGLISH.match(term):
        return False
    return True


MULTIWORD = re.compile(r'[\s/]')


def kind_for(entry):
    """Rough character of the headword, used to keep distractors comparable.

    A question whose answer is a Sanskrit noun surrounded by three English
    verbs can be solved without knowing anything, so choices are drawn from
    the same kind where possible.
    """
    term = entry['term'].strip().strip('"')
    if entry.get('sanskrit', '').strip():
        return 'sanskrit'
    if term.isupper() and len(term) > 2:
        return 'sanskrit'
    if MULTIWORD.search(term):
        return 'phrase'
    return 'english'


def tier_for(entry, text):
    if appears_in(entry['term'], text):
        return 'core'
    if entry['category'] in ALWAYS_IMPORTANT_TABS:
        return 'important'
    # A term the manual gives in Devanagari is a named yoga concept wherever it
    # was filed, so it outranks plain reading vocabulary even off-scope.
    if entry.get('sanskrit', '').strip():
        return 'important'
    if entry['category'] in EXAM_SUBJECT_TABS and is_concept_term(entry):
        return 'important'
    return 'reference'


def main():
    vocab = read_js_global(VOCAB_PATH, 'window.VOCAB = ')
    units = read_js_global(UNITS_PATH, 'window.KNOWLEDGE_UNITS = ')
    questions = read_js_global(QUESTIONS_PATH, 'window.CONTENT_QUESTIONS = ')

    text = scope_text(units, questions)
    assert len(text) > 5000, 'exam-scope text looks too small: %d chars' % len(text)

    for entry in vocab:
        entry['importance'] = tier_for(entry, text)
        entry['kind'] = kind_for(entry)

    with open(VOCAB_PATH, 'w', encoding='utf-8') as f:
        f.write('window.VOCAB = ')
        json.dump(vocab, f, ensure_ascii=False, indent=2)
        f.write(';\n')

    from collections import Counter
    overall = Counter(e['importance'] for e in vocab)
    print('scope text: %d chars' % len(text))
    print('tiers: %s' % dict(overall))
    print('kinds: %s' % dict(Counter(e['kind'] for e in vocab)))
    print()
    print('%-10s %6s %6s %10s %10s' % ('category', 'total', 'core', 'important', 'reference'))
    for cat in sorted({e['category'] for e in vocab}):
        rows = [e for e in vocab if e['category'] == cat]
        c = Counter(e['importance'] for e in rows)
        print('%-10s %6d %6d %10d %10d'
              % (cat, len(rows), c['core'], c['important'], c['reference']))


if __name__ == '__main__':
    main()
