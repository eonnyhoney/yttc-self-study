// Shows one top-level section and hides the rest. Shared by the vocab quiz
// (below) and the content quiz (content-app.js) so only one screen is ever up.
window.showSection = function (id) {
  ['mode-select', 'setup', 'content-setup', 'quiz', 'content-quiz', 'results']
    .forEach(function (s) {
      var el = document.getElementById(s);
      if (el) el.hidden = (s !== id);
    });
};

// The end-of-session report, shared by both quizzes. Each one hands over its
// own tally and its own way of explaining a missed question; everything else
// about the screen is the same.
window.Results = (function () {
  var scoreEl = document.getElementById('results-score');
  var breakdownEl = document.getElementById('results-breakdown');
  var missedTitleEl = document.getElementById('results-missed-title');
  var missedEl = document.getElementById('results-missed');
  var retryBtn = document.getElementById('results-retry-btn');
  var againBtn = document.getElementById('results-again-btn');
  var backBtn = document.getElementById('results-back-btn');

  var handlers = { retry: null, again: null, back: null };

  retryBtn.addEventListener('click', function () { if (handlers.retry) handlers.retry(); });
  againBtn.addEventListener('click', function () { if (handlers.again) handlers.again(); });
  backBtn.addEventListener('click', function () { if (handlers.back) handlers.back(); });

  // results: [{ section, correct, prompt, answer, render(container) }]
  function show(results, onRetry, onAgain, onBack) {
    handlers.retry = onRetry;
    handlers.again = onAgain;
    handlers.back = onBack;

    var correct = results.filter(function (r) { return r.correct; }).length;
    var pct = results.length ? Math.round(correct / results.length * 100) : 0;
    scoreEl.textContent = correct + ' of ' + results.length + ' correct (' + pct + '%)';

    var bySection = {};
    var order = [];
    results.forEach(function (r) {
      if (!bySection[r.section]) { bySection[r.section] = { n: 0, ok: 0 }; order.push(r.section); }
      bySection[r.section].n++;
      if (r.correct) bySection[r.section].ok++;
    });
    breakdownEl.innerHTML = '';
    order.forEach(function (name) {
      var s = bySection[name];
      var row = document.createElement('p');
      row.className = 'result-row';
      var label = document.createElement('span');
      label.className = 'section-tag';
      label.textContent = name;
      row.appendChild(label);
      var score = document.createElement('span');
      score.className = 'result-score';
      score.textContent = s.ok + ' / ' + s.n;
      row.appendChild(score);
      breakdownEl.appendChild(row);
    });

    var missed = results.filter(function (r) { return !r.correct; });
    missedEl.innerHTML = '';
    missedTitleEl.hidden = missed.length === 0;
    retryBtn.disabled = missed.length === 0;
    missed.forEach(function (r) {
      var card = document.createElement('div');
      card.className = 'missed-card';

      var head = document.createElement('p');
      head.className = 'missed-prompt';
      head.textContent = r.prompt;
      card.appendChild(head);

      r.render(card);
      missedEl.appendChild(card);
    });

    window.showSection('results');
  }

  return { show: show };
})();

(function () {
  var CATEGORIES = Array.from(new Set(window.VOCAB.map(function (e) { return e.category; })));

  // The sheet's tab names are the data's own keys; these are how they read on
  // screen.
  var SECTION_LABELS = {
    '철학': 'Philosophy',
    '기법': 'Techniques',
    '아사나': 'Asana',
    '해부생리': 'Anatomy',
    '큐': 'Cueing',
    '티칭': 'Teaching'
  };

  function sectionLabel(category) {
    return SECTION_LABELS[category] || category;
  }

  var state = {
    lastPool: [],
    categoryPool: {},
    progress: {},
    currentQuestion: null,
    answered: false,
    lang: 'ko',
    // A session is a fixed queue rather than an endless stream, so it can end
    // and be scored.
    queue: [],
    index: 0,
    results: [],
    perSection: 10
  };

  var setupEl = document.getElementById('setup');
  var quizEl = document.getElementById('quiz');
  var filtersEl = document.getElementById('category-filters');
  var langToggleEl = document.getElementById('lang-toggle');
  var startBtn = document.getElementById('start-btn');
  var wrongOnlyBtn = document.getElementById('wrong-only-btn');
  var wrongOnlyNoticeEl = document.getElementById('wrong-only-notice');
  var progressEl = document.getElementById('progress-indicator');
  var questionLabelEl = document.getElementById('question-label');
  var promptEl = document.getElementById('prompt');
  var choicesEl = document.getElementById('choices');
  var feedbackEl = document.getElementById('feedback');
  var nextBtn = document.getElementById('next-btn');
  var quitBtn = document.getElementById('quit-btn');
  var modeVocabBtn = document.getElementById('mode-vocab-btn');
  var vocabBackBtn = document.getElementById('vocab-back-btn');
  var metaEl = document.getElementById('question-meta');
  var perSectionInput = document.getElementById('per-section-input');

  function buildCategoryIndex() {
    var idx = {};
    CATEGORIES.forEach(function (c) {
      idx[c] = window.VOCAB.filter(function (e) { return e.category === c; });
    });
    return idx;
  }
  state.categoryPool = buildCategoryIndex();

  function renderFilters() {
    filtersEl.innerHTML = '';
    CATEGORIES.forEach(function (c) {
      var label = document.createElement('label');
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.value = c;
      input.checked = true;
      input.addEventListener('change', updateStartButtonState);
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + sectionLabel(c)));
      filtersEl.appendChild(label);
    });
  }

  function selectedCategories() {
    return Array.from(filtersEl.querySelectorAll('input[type=checkbox]:checked'))
      .map(function (el) { return el.value; });
  }

  function updateStartButtonState() {
    startBtn.disabled = selectedCategories().length === 0;
  }

  function updateWrongOnlyButtonState() {
    var hasWrong = Storage.wrongIds(state.progress).length > 0;
    wrongOnlyBtn.disabled = !hasWrong;
    wrongOnlyNoticeEl.hidden = hasWrong;
  }

  function startQuiz(pool) {
    if (pool.length === 0) {
      // Covers stale wrong-ids: Storage says there are wrong answers, but none of
      // those ids match a current window.VOCAB entry (e.g. vocab data regenerated).
      wrongOnlyNoticeEl.hidden = false;
      return;
    }
    wrongOnlyNoticeEl.hidden = true;
    state.lastPool = pool;
    var checkedLang = langToggleEl.querySelector('input[name=lang]:checked');
    state.lang = checkedLang ? checkedLang.value : 'ko';
    state.perSection = readPerSection();
    state.queue = buildQueue(pool, state.perSection);
    state.index = 0;
    state.results = [];
    if (state.queue.length === 0) return;
    window.showSection('quiz');
    nextQuestion();
  }

  function readPerSection() {
    var n = parseInt(perSectionInput.value, 10);
    return (isNaN(n) || n < 1) ? 10 : n;
  }

  // A session is a fixed list: each section contributes up to `perSection`
  // entries, drawn without replacement so nothing repeats, and sections stay
  // in blocks so one body of material is worked before the next.
  function buildQueue(pool, perSection) {
    var sections = CATEGORIES.filter(function (c) {
      return pool.some(function (e) { return e.category === c; });
    });
    var queue = [];
    sections.forEach(function (section) {
      var remaining = pool.filter(function (e) { return e.category === section; });
      var take = Math.min(perSection, remaining.length);
      for (var i = 0; i < take; i++) {
        var picked = Quiz.pickNextEntry(remaining);
        queue.push({ entry: picked, section: section });
        remaining = remaining.filter(function (e) { return e.id !== picked.id; });
      }
    });
    return queue;
  }

  function nextQuestion() {
    if (state.index >= state.queue.length) {
      showResults();
      return;
    }
    state.answered = false;
    feedbackEl.hidden = true;
    nextBtn.hidden = true;

    var slot = state.queue[state.index];
    var categoryPool = state.categoryPool[slot.entry.category] || state.lastPool;
    state.currentQuestion = Quiz.generateQuestion(
      slot.entry, categoryPool, window.VOCAB, state.lang
    );
    state.currentQuestion.section = slot.section;
    renderQuestion(state.currentQuestion);

    progressEl.textContent = sectionLabel(slot.section) + '  ·  ' +
      (state.index + 1) + ' of ' + state.queue.length;
  }

  function showResults() {
    window.Results.show(
      state.results,
      function () {
        var missedIds = state.results.filter(function (r) { return !r.correct; })
          .map(function (r) { return r.id; });
        startQuiz(Quiz.filterByIds(window.VOCAB, missedIds));
      },
      function () { startQuiz(state.lastPool); },
      function () {
        window.showSection('setup');
        updateWrongOnlyButtonState();
      }
    );
  }

  var QUESTION_LABELS = {
    'term-to-desc': 'What does this term mean?',
    'desc-to-term': 'Which term matches this description?'
  };

  // Exam importance, shown as filled stars out of three.
  var IMPORTANCE_STARS = { core: 3, important: 2, reference: 1 };
  var IMPORTANCE_TITLE = {
    core: 'Named in the exam scope',
    important: 'Concept term in an exam subject',
    reference: 'General reading vocabulary'
  };

  function renderMeta(entry) {
    metaEl.innerHTML = '';

    var mode = document.createElement('span');
    mode.className = 'mode-chip';
    mode.textContent = 'Vocabulary';
    metaEl.appendChild(mode);

    var tag = document.createElement('span');
    tag.className = 'section-tag';
    tag.textContent = sectionLabel(entry.category);
    metaEl.appendChild(tag);

    var filled = IMPORTANCE_STARS[entry.importance] || 1;
    var stars = document.createElement('span');
    stars.className = 'stars';
    stars.title = IMPORTANCE_TITLE[entry.importance] || '';
    for (var i = 1; i <= 3; i++) {
      var s = document.createElement('span');
      s.className = 'star' + (i <= filled ? ' filled' : '');
      s.textContent = '★';
      stars.appendChild(s);
    }
    metaEl.appendChild(stars);
  }

  function renderQuestion(q) {
    renderMeta(q.entry);
    questionLabelEl.textContent = QUESTION_LABELS[q.direction];
    promptEl.textContent = q.prompt;
    promptEl.className = q.direction === 'term-to-desc' ? 'prompt-term' : 'prompt-desc';
    choicesEl.innerHTML = '';
    q.choices.forEach(function (choice) {
      var btn = document.createElement('button');
      btn.textContent = choice.text;
      btn._choice = choice;
      btn.addEventListener('click', function () { onAnswer(choice, btn); });
      choicesEl.appendChild(btn);
    });
  }

  function onAnswer(choice, btnEl) {
    if (state.answered) return;
    state.answered = true;

    var buttons = Array.from(choicesEl.querySelectorAll('button'));
    buttons.forEach(function (b) {
      b.disabled = true;
      if (b._choice.isCorrect) {
        b.classList.add('correct');
      } else if (b === btnEl) {
        b.classList.add('incorrect');
      }
    });

    state.progress = Storage.recordAnswer(state.progress, state.currentQuestion.id, choice.isCorrect);
    Storage.save(window.localStorage, state.progress);
    updateWrongOnlyButtonState();

    recordResult(state.currentQuestion, choice.isCorrect);
    renderExplanation(state.currentQuestion.entry, choice.isCorrect);

    state.index++;
    if (state.index >= state.queue.length) {
      // The queue is finished, so there is no next question to offer.
      showResults();
      return;
    }
    nextBtn.hidden = false;
  }

  function recordResult(q, isCorrect) {
    var entry = q.entry;
    state.results.push({
      id: entry.id,
      section: sectionLabel(entry.category),
      correct: isCorrect,
      prompt: q.prompt,
      render: function (container) { renderExplanationInto(container, entry); }
    });
  }

  // The point of the feedback panel is to teach the term, so it shows the same
  // full explanation whether or not the answer was right: the term, what it
  // means in both languages, and the metadata that helps it stick. The results
  // screen reuses the same rendering for every question it asks you to review.
  function renderExplanationInto(container, entry) {
    var head = document.createElement('p');
    head.className = 'explain-term';
    head.textContent = entry.term;
    if (entry.sanskrit) {
      var sans = document.createElement('span');
      sans.className = 'explain-sanskrit';
      sans.textContent = ' ' + entry.sanskrit;
      head.appendChild(sans);
    }
    if (entry.pronunciation) {
      var pron = document.createElement('span');
      pron.className = 'explain-pron';
      pron.textContent = ' ' + entry.pronunciation;
      head.appendChild(pron);
    }
    container.appendChild(head);

    [
      ['EN', entry.descriptionEn],
      ['KO', entry.description || entry.contextMeaning]
    ].forEach(function (row) {
      if (!row[1]) return;
      var p = document.createElement('p');
      p.className = 'explain-line';
      var tag = document.createElement('span');
      tag.className = 'explain-lang';
      tag.textContent = row[0];
      p.appendChild(tag);
      p.appendChild(document.createTextNode(row[1]));
      container.appendChild(p);
    });

    var meta = [];
    if (entry.contextMeaning && entry.contextMeaning !== entry.description) {
      meta.push(entry.contextMeaning);
    }
    if (entry.synonyms) meta.push('= ' + entry.synonyms);
    if (entry.page) meta.push(entry.page);
    if (meta.length) {
      var metaLine = document.createElement('p');
      metaLine.className = 'explain-meta';
      metaLine.textContent = meta.join('  \u00b7  ');
      container.appendChild(metaLine);
    }
  }

  function renderExplanation(entry, isCorrect) {
    feedbackEl.innerHTML = '';
    var verdict = document.createElement('p');
    verdict.className = 'verdict ' + (isCorrect ? 'is-correct' : 'is-incorrect');
    verdict.textContent = isCorrect ? 'Correct' : 'Incorrect';
    feedbackEl.appendChild(verdict);
    renderExplanationInto(feedbackEl, entry);
    feedbackEl.hidden = false;
  }

  startBtn.addEventListener('click', function () {
    var cats = selectedCategories();
    startQuiz(Quiz.filterByCategories(window.VOCAB, cats));
  });

  wrongOnlyBtn.addEventListener('click', function () {
    var ids = Storage.wrongIds(state.progress);
    startQuiz(Quiz.filterByIds(window.VOCAB, ids));
  });

  nextBtn.addEventListener('click', nextQuestion);

  modeVocabBtn.addEventListener('click', function () {
    window.showSection('setup');
    updateWrongOnlyButtonState();
  });

  vocabBackBtn.addEventListener('click', function () {
    window.showSection('mode-select');
  });

  quitBtn.addEventListener('click', function () {
    updateWrongOnlyButtonState();
    if (state.results.length > 0) {
      showResults();
      return;
    }
    window.showSection('setup');
  });

  state.progress = Storage.load(window.localStorage);
  renderFilters();
  updateStartButtonState();
  updateWrongOnlyButtonState();
  window.showSection('mode-select');
})();
