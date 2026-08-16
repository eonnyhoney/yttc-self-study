(function () {
  var SUBJECTS = ['Philosophy', 'Meditation', 'Anatomy', 'Asana'];

  var state = {
    units: [],
    questions: [],
    pool: [],
    progress: {},
    current: null,
    answered: false,
    // A session is a fixed queue rather than an endless stream, so it can end
    // and be scored. Subjects stay in blocks rather than interleaving.
    queue: [],
    index: 0,
    results: [],
    lastSubjects: [],
    perSection: 10
  };

  var modeContentBtn = document.getElementById('mode-content-btn');
  var backBtn = document.getElementById('content-back-btn');
  var filtersEl = document.getElementById('subject-filters');
  var masteryEl = document.getElementById('mastery-indicator');
  var startBtn = document.getElementById('content-start-btn');

  var metaEl = document.getElementById('content-meta');
  var perSectionInput = document.getElementById('content-per-section-input');
  var progressEl = document.getElementById('content-progress');
  var labelEl = document.getElementById('content-label');
  var promptEl = document.getElementById('content-prompt');
  var passageEl = document.getElementById('content-passage');
  var choicesEl = document.getElementById('content-choices');


  var feedbackEl = document.getElementById('content-feedback');
  var nextBtn = document.getElementById('content-next-btn');
  var quitBtn = document.getElementById('content-quit-btn');

  // Knowledge units and authored questions are both just study items with an id,
  // so SRS can weight them identically.
  function allItems() {
    return state.units.concat(state.questions);
  }

  function renderFilters() {
    filtersEl.innerHTML = '';
    SUBJECTS.forEach(function (s) {
      var label = document.createElement('label');
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.value = s;
      input.checked = true;
      input.addEventListener('change', refreshSetup);
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + s));
      filtersEl.appendChild(label);
    });
  }

  function selectedSubjects() {
    return Array.from(filtersEl.querySelectorAll('input[type=checkbox]:checked'))
      .map(function (el) { return el.value; });
  }

  function refreshSetup() {
    var subjects = selectedSubjects();
    var picked = ContentQuiz.buildItems(
      window.KNOWLEDGE_UNITS, window.CONTENT_QUESTIONS, subjects
    );
    var items = picked.units.concat(picked.questions);
    startBtn.disabled = items.length === 0;
    if (items.length === 0) {
      masteryEl.textContent = 'Select at least one subject.';
      return;
    }
    var mastered = Srs.masteredCount(items, state.progress);
    masteryEl.textContent = mastered + ' of ' + items.length + ' learned ' +
      '(' + Srs.RECALL_AT_STREAK + ' correct in a row)';
  }

  function startQuiz() {
    var subjects = selectedSubjects();
    var picked = ContentQuiz.buildItems(
      window.KNOWLEDGE_UNITS, window.CONTENT_QUESTIONS, subjects
    );
    state.units = picked.units;
    state.questions = picked.questions;
    state.pool = allItems();
    if (state.pool.length === 0) return;
    state.lastSubjects = subjects;
    state.perSection = readPerSection();
    state.queue = buildQueue(state.pool, state.perSection);
    state.index = 0;
    state.results = [];
    if (state.queue.length === 0) return;
    window.showSection('content-quiz');
    nextQuestion();
  }

  // Each subject contributes up to `perSection` items, drawn without
  // replacement so a small subject (there are only a handful of cue items)
  // cannot repeat the same question back to back.
  function buildQueue(pool, perSection) {
    var sections = SUBJECTS.filter(function (s) {
      return pool.some(function (item) { return item.subject === s; });
    });
    var queue = [];
    sections.forEach(function (section) {
      var remaining = pool.filter(function (item) { return item.subject === section; });
      var take = Math.min(perSection, remaining.length);
      for (var i = 0; i < take; i++) {
        var picked = Srs.pickWeighted(remaining, state.progress);
        queue.push(picked);
        remaining = remaining.filter(function (item) { return item.id !== picked.id; });
      }
    });
    return queue;
  }

  function readPerSection() {
    var n = parseInt(perSectionInput.value, 10);
    return (isNaN(n) || n < 1) ? 10 : n;
  }

  function nextQuestion() {
    if (state.index >= state.queue.length) {
      showResults();
      return;
    }
    state.answered = false;
    feedbackEl.hidden = true;
    nextBtn.hidden = true;
    choicesEl.innerHTML = '';

    var item = state.queue[state.index];
    var streak = Srs.stateFor(state.progress, item.id).streak;

    var q;
    if (item.type === 'mc' || item.type === 'ox') {
      q = ContentQuiz.fromAuthored(item);
    } else {
      var pool = window.KNOWLEDGE_UNITS.filter(function (u) { return u.subject === item.subject; });
      q = ContentQuiz.generate(item, pool, window.KNOWLEDGE_UNITS, Srs.tierFor(streak));
    }
    if (!q) {
      // ContentQuiz.generate() can only fail if a unit's own pool can't fill
      // 4 distinct choices (e.g. a future data edit narrows it below the
      // generators' minimums) — returning here would leave the previous
      // question's prompt on screen with no way to advance. Skip it instead;
      // the index bound at the top of this function still stops the
      // recursion once the queue is exhausted.
      state.index++;
      nextQuestion();
      return;
    }
    state.current = q;
    renderQuestion(q, streak);
  }

  var FORMAT_LABELS = {
    'position-to-item': 'Which one comes at this position?',
    'item-to-position': 'Where does this come in the order?',
    'count': 'How many?',
    'which-belongs': 'Which one belongs?',
    'odd-one-out': 'Which one does not belong?',
    'full-recall-ordered': 'List them all, in order',
    'full-recall-set': 'List them all',
    'cell-lookup': 'Look up the value',
    'reverse-lookup': 'Work back to the row',
    'row-recall': 'Recall the whole row',
    'fact-mc': 'Pick the correct fact',
    'fact-recall': 'Answer from memory',
    'pair-forward': 'What does this mean?',
    'pair-forward-recall': 'What does this mean?',
    'pair-backward-recall': 'Which term means this?',
    'cloze-mc': 'Fill in the blank',
    'cloze-recall': 'Fill in the blank from memory',
    mc: 'Choose the correct answer',
    ox: 'True or false?',
    essay: 'Write your answer'
  };

  function renderMeta(q) {
    metaEl.innerHTML = '';
    var mode = document.createElement('span');
    mode.className = 'mode-chip';
    mode.textContent = 'Content';
    metaEl.appendChild(mode);
    var tag = document.createElement('span');
    tag.className = 'section-tag';
    tag.textContent = q.subject;
    metaEl.appendChild(tag);
    if (q.source) {
      var src = document.createElement('span');
      src.className = 'source-tag';
      src.textContent = q.source;
      metaEl.appendChild(src);
    }
  }

  // A shared passage (long-paragraph fact questions only) is shown once
  // above the choices, with {1}/{2}/... replaced by numbered blank markers
  // — each choice then only has to show its own blank values, not repeat
  // the whole paragraph. Built with text nodes + spans rather than
  // innerHTML since the passage text comes from data, not a fixed template.
  function renderPassage(passage) {
    passageEl.textContent = '';
    if (!passage) {
      passageEl.hidden = true;
      return;
    }
    passageEl.hidden = false;
    var re = /\{(\d+)\}/g;
    var last = 0;
    var m;
    while ((m = re.exec(passage))) {
      if (m.index > last) passageEl.appendChild(document.createTextNode(passage.slice(last, m.index)));
      var mark = document.createElement('span');
      mark.className = 'passage-blank';
      mark.textContent = '(' + m[1] + ')';
      passageEl.appendChild(mark);
      last = re.lastIndex;
    }
    if (last < passage.length) passageEl.appendChild(document.createTextNode(passage.slice(last)));
  }

  function renderQuestion(q, streak) {
    renderMeta(q);
    var parts = [(state.index + 1) + ' of ' + state.queue.length];
    if (streak > 0) parts.push(streak + ' in a row');
    progressEl.textContent = parts.join('  ·  ');
    labelEl.textContent = FORMAT_LABELS[q.format] || 'Choose one';
    promptEl.textContent = q.prompt;
    renderPassage(q.passage);

    q.choices.forEach(function (choice) {
      var btn = document.createElement('button');
      btn.textContent = choice.text;
      btn._choice = choice;
      btn.addEventListener('click', function () { onChoice(choice, btn); });
      choicesEl.appendChild(btn);
    });
  }

  function onChoice(choice, btnEl) {
    if (state.answered) return;
    state.answered = true;
    Array.from(choicesEl.querySelectorAll('button')).forEach(function (b) {
      b.disabled = true;
      if (b._choice.isCorrect) {
        b.classList.add('correct');
      } else if (b === btnEl) {
        b.classList.add('incorrect');
      }
    });
    finish(choice.isCorrect, choice.isCorrect ? 'Correct' : 'Incorrect');
  }

  // A table unit's flattened `explanation` string (topic + pipe-joined rows)
  // reads fine as plain text but collapses into an unreadable single line
  // once it's textContent inside a <p> — an actual <table> keeps the rows
  // and columns a table unit already has, instead of re-parsing them back
  // out of the flattened string.
  function renderTableInto(container, table) {
    var wrap = document.createElement('div');
    wrap.className = 'explain-table-wrap';
    var el = document.createElement('table');
    el.className = 'explain-table';

    var caption = document.createElement('caption');
    caption.textContent = table.topic;
    el.appendChild(caption);

    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    table.columns.forEach(function (col) {
      var th = document.createElement('th');
      th.textContent = col;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    el.appendChild(thead);

    var tbody = document.createElement('tbody');
    table.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      row.forEach(function (cell) {
        var td = document.createElement('td');
        td.textContent = cell;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    el.appendChild(tbody);

    wrap.appendChild(el);
    container.appendChild(wrap);
  }

  function renderLangLine(container, lang, text) {
    var p = document.createElement('p');
    p.className = 'explain-line';
    var tag = document.createElement('span');
    tag.className = 'explain-lang';
    tag.textContent = lang;
    p.appendChild(tag);
    if (text) p.appendChild(document.createTextNode(text));
    container.appendChild(p);
    return p;
  }

  function renderExplanationInto(container, q) {
    if (q.table) {
      renderLangLine(container, 'EN', '');
      renderTableInto(container, q.table);
    } else if (q.explanation) {
      renderLangLine(container, 'EN', q.explanation);
    }
    if (q.explanationKo) renderLangLine(container, 'KO', q.explanationKo);
    var meta = [];
    if (q.topic) meta.push(q.topic);
    if (q.source) meta.push(q.source);
    if (meta.length) {
      var m = document.createElement('p');
      m.className = 'explain-meta';
      m.textContent = meta.join('  \u00b7  ');
      container.appendChild(m);
    }
  }

  function recordResult(q, isCorrect) {
    var correct = null;
    (q.choices || []).forEach(function (c) { if (c.isCorrect) correct = c.text; });
    state.results.push({
      id: q.itemId,
      section: q.subject,
      correct: isCorrect,
      prompt: q.prompt,
      render: function (container) {
        if (correct) {
          var a = document.createElement('p');
          a.className = 'missed-answer';
          a.textContent = 'Answer: ' + correct;
          container.appendChild(a);
        }
        renderExplanationInto(container, q);
      }
    });
  }

  function showResults() {
    window.Results.show(
      state.results,
      function () {
        var missed = {};
        state.results.forEach(function (r) { if (!r.correct) missed[r.id] = true; });
        state.queue = state.pool.filter(function (item) { return missed[item.id]; });
        state.index = 0;
        state.results = [];
        if (state.queue.length === 0) return;
        window.showSection('content-quiz');
        nextQuestion();
      },
      function () { startQuiz(); },
      function () {
        window.showSection('content-setup');
        refreshSetup();
      }
    );
  }

  function finish(isCorrect, message) {
    state.progress = Srs.record(state.progress, state.current.itemId, isCorrect);
    Storage.save(window.localStorage, state.progress, Storage.CONTENT_KEY);

    feedbackEl.innerHTML = '';
    var verdict = document.createElement('p');
    verdict.className = 'verdict ' + (isCorrect ? 'is-correct' : 'is-incorrect');
    var streak = Srs.stateFor(state.progress, state.current.itemId).streak;
    verdict.textContent = message +
      (isCorrect ? '  \u00b7  ' + streak + ' in a row' : '  \u00b7  streak reset');
    feedbackEl.appendChild(verdict);
    renderExplanationInto(feedbackEl, state.current);
    feedbackEl.hidden = false;

    recordResult(state.current, isCorrect);
    state.index++;
    if (state.index >= state.queue.length) {
      showResults();
      return;
    }
    nextBtn.hidden = false;
  }

  modeContentBtn.addEventListener('click', function () {
    window.showSection('content-setup');
    refreshSetup();
  });

  backBtn.addEventListener('click', function () {
    window.showSection('mode-select');
  });

  startBtn.addEventListener('click', startQuiz);

  nextBtn.addEventListener('click', nextQuestion);

  quitBtn.addEventListener('click', function () {
    if (state.results.length > 0) {
      showResults();
      return;
    }
    window.showSection('content-setup');
    refreshSetup();
  });

  state.progress = Storage.load(window.localStorage, Storage.CONTENT_KEY);
  renderFilters();
})();
