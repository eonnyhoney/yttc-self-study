"""Shared GNB/LNB markup for every generated page (build_notes.py,
build_recap_worksheet.py), so the three top-level destinations and the
escaping rules live in exactly one place instead of drifting between
generators.
"""
import html

GNB_LINKS = [
    ('Multiple Choice Quiz', 'index.html'),
    ('Fill-in-the-Blank Quiz', 'recap-worksheet.html'),
    ('Summary Notes', 'notes.html'),
]

CATEGORY_PAGES = [
    ('Philosophy', 'notes-philosophy.html'),
    ('Meditation', 'notes-meditation.html'),
    ('Anatomy', 'notes-anatomy.html'),
    ('Asana', 'notes-asana.html'),
]

HEAD_LINKS = '<link rel="stylesheet" href="gnb.css">'
BODY_SCRIPT = '<script src="gnb.js"></script>'


def esc(s):
    # quote=True (the default) so this is always safe inside a double-quoted
    # HTML attribute, not just in text content.
    return html.escape(str(s if s is not None else ''))


def render_gnb(active_href):
    links = ''.join(
        '<a href="' + href + '"' + (' class="active"' if href == active_href else '') + '>'
        + esc(label) + '</a>'
        for label, href in GNB_LINKS
    )
    return (
        '<nav class="gnb">'
        '<a href="index.html" class="gnb-logo">YTTC Study</a>'
        '<div class="gnb-links">' + links + '</div>'
        '</nav>'
    )


def render_lnb(links):
    """links: list of (label, href) — a flat local nav with no grouping."""
    return '<nav class="lnb">' + ''.join(
        '<a href="' + href + '">' + esc(label) + '</a>' for label, href in links
    ) + '</nav>'


def render_category_lnb(active_page, chapter_links=None):
    """The 4-category switcher, plus this page's own chapter anchors (if it
    has more than one section worth jumping between) in a second group."""
    cat_links = ''.join(
        '<a href="' + href + '"' + (' class="active"' if href == active_page else '') + '>'
        + esc(label) + '</a>'
        for label, href in CATEGORY_PAGES
    )
    groups = '<span class="lnb-group">' + cat_links + '</span>'
    if chapter_links:
        chapters = ''.join('<a href="' + href + '">' + esc(label) + '</a>' for label, href in chapter_links)
        groups += '<span class="lnb-group">' + chapters + '</span>'
    return '<nav class="lnb">' + groups + '</nav>'


def render_nav_shell(active_href, lnb_html=''):
    return '<header id="nav-shell">' + render_gnb(active_href) + lnb_html + '</header>'
