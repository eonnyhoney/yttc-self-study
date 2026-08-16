"""The logo's actual destination: a neutral landing with all 3 top-level
destinations as equally-weighted cards and none of them marked active in the
GNB, since being on this page doesn't mean you're "in" any of the three yet.
Kept separate from index.html, which owns the Multiple Choice Quiz flow
(Vocabulary/Content) and so always shows that GNB entry as active.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nav import esc, render_nav_shell, GNB_LINKS, HEAD_LINKS, BODY_SCRIPT  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'home.html')

# Keyed by the same hrefs GNB_LINKS uses, so a card can never point somewhere
# the nav bar doesn't also go.
DESCRIPTIONS = {
    'index.html': '915 vocab terms, plus the exam-scope content bank. Gets harder as you get it right.',
    'recap-worksheet.html': "The 5 recap pages, blanked out. Fill from memory, then check.",
    'notes.html': 'Bilingual read-through of everything above, split by subject.',
}

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>YTTC Study</title>
<link rel="stylesheet" href="style.css">
""" + HEAD_LINKS + """
</head>
<body>
{nav}
<section id="mode-select">
  <h2>What would you like to study?</h2>
  <div class="mode-cards">
{cards}
  </div>
</section>
""" + BODY_SCRIPT + """
</body>
</html>
"""


def main():
    cards = ''.join(
        '<a href="' + href + '" class="mode-card">'
        '<span class="mode-title">' + esc(title) + '</span>'
        '<span class="mode-desc">' + esc(DESCRIPTIONS[href]) + '</span>'
        '</a>'
        for title, href in GNB_LINKS
    )
    # active_href '' matches none of GNB_LINKS' real hrefs, so nothing lights up.
    page = PAGE.format(nav=render_nav_shell(''), cards=cards)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', OUT, '(%d bytes)' % len(page))


if __name__ == '__main__':
    main()
