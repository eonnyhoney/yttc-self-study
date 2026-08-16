// Shows one top-level section and hides the rest. Shared by the vocab quiz
// (below) and the content quiz (content-app.js) so only one screen is ever up.
window.showSection = function (id) {
  ['mode-select', 'setup', 'content-setup', 'quiz', 'content-quiz'].forEach(function (s) {
    var el = document.getElementById(s);
    if (el) el.hidden = (s !== id);
  });
};

(function () {
  var CATEGORIES = Array.from(new Set(window.VOCAB.map(function (e) { return e.category; })));

  var state = {
    pool: [],
    categoryPool: {},
    progress: {},
    currentQuestion: null,
    answered: false,
    lang: 'ko',
    // Sections are worked one at a time rather than shuffled together, so a
    // sitting stays inside one body of material before moving on.
    sections: [],
    sectionIndex: 0,
    askedInSection: 0,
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
      label.appendChild(document.createTextNode(' ' + c));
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
    state.pool = pool;
    var checkedLang = langToggleEl.querySelector('input[name=lang]:checked');
    state.lang = checkedLang ? checkedLang.value : 'ko';
    state.perSection = readPerSection();
    // Sections come from the pool itself, so "review missed only" groups by
    // section too instead of jumping between them.
    state.sections = CATEGORIES.filter(function (c) {
      return pool.some(function (e) { return e.category === c; });
    });
    state.sectionIndex = 0;
    state.askedInSection = 0;
    window.showSection('quiz');
    nextQuestion();
  }

  function readPerSection() {
    var n = parseInt(perSectionInput.value, 10);
    return (isNaN(n) || n < 1) ? 10 : n;
  }

  function currentSectionPool() {
    var section = state.sections[state.sectionIndex];
    return state.pool.filter(function (e) { return e.category === section; });
  }

  function nextQuestion() {
    state.answered = false;
    feedbackEl.hidden = true;
    nextBtn.hidden = true;

    if (state.askedInSection >= state.perSection && state.sections.length > 1) {
      state.sectionIndex = (state.sectionIndex + 1) % state.sections.length;
      state.askedInSection = 0;
    }
    var entry = Quiz.pickNextEntry(currentSectionPool());
    state.askedInSection++;

    var categoryPool = state.categoryPool[entry.category] || state.pool;
    state.currentQuestion = Quiz.generateQuestion(entry, categoryPool, window.VOCAB, state.lang);
    renderQuestion(state.currentQuestion);

    var parts = [];
    if (state.sections.length > 1) {
      parts.push('Section ' + (state.sectionIndex + 1) + ' of ' + state.sections.length);
    }
    parts.push(state.askedInSection + ' / ' + state.perSection + ' in this section');
    parts.push(Storage.wrongIds(state.progress).length + ' missed');
    progressEl.textContent = parts.join('  ·  ');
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

    var tag = document.createElement('span');
    tag.className = 'section-tag';
    tag.textContent = entry.category;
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

    renderExplanation(state.currentQuestion.entry, choice.isCorrect);
    nextBtn.hidden = false;
  }

  // The point of the feedback panel is to teach the term, so it shows the same
  // full explanation whether or not the answer was right: the term, what it
  // means in both languages, and the metadata that helps it stick.
  function renderExplanation(entry, isCorrect) {
    feedbackEl.innerHTML = '';

    var verdict = document.createElement('p');
    verdict.className = 'verdict ' + (isCorrect ? 'is-correct' : 'is-incorrect');
    verdict.textContent = isCorrect ? 'Correct' : 'Incorrect';
    feedbackEl.appendChild(verdict);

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
    feedbackEl.appendChild(head);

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
      feedbackEl.appendChild(p);
    });

    var meta = [];
    if (entry.contextMeaning && entry.contextMeaning !== entry.description) {
      meta.push(entry.contextMeaning);
    }
    if (entry.synonyms) meta.push('= ' + entry.synonyms);
    if (entry.page) meta.push(entry.page);
    if (meta.length) {
      var metaEl = document.createElement('p');
      metaEl.className = 'explain-meta';
      metaEl.textContent = meta.join('  ·  ');
      feedbackEl.appendChild(metaEl);
    }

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
    window.showSection('setup');
    updateWrongOnlyButtonState();
  });

  state.progress = Storage.load(window.localStorage);
  renderFilters();
  updateStartButtonState();
  updateWrongOnlyButtonState();
  window.showSection('mode-select');
})();
