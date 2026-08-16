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
    lang: 'ko'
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
    window.showSection('quiz');
    nextQuestion();
  }

  function nextQuestion() {
    state.answered = false;
    feedbackEl.hidden = true;
    nextBtn.hidden = true;
    var entry = Quiz.pickNextEntry(state.pool);
    var categoryPool = state.categoryPool[entry.category] || state.pool;
    state.currentQuestion = Quiz.generateQuestion(entry, categoryPool, window.VOCAB, state.lang);
    renderQuestion(state.currentQuestion);
    progressEl.textContent = Storage.wrongIds(state.progress).length + ' in your missed list';
  }

  var QUESTION_LABELS = {
    'term-to-desc': 'What does this term mean?',
    'desc-to-term': 'Which term matches this description?'
  };

  function renderQuestion(q) {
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

    var entry = state.currentQuestion.entry;
    var lines = [
      choice.isCorrect ? 'Correct' : 'Incorrect',
      'Sanskrit: ' + (entry.sanskrit || '-'),
      'Pronunciation: ' + (entry.pronunciation || '-'),
      'Synonyms: ' + (entry.synonyms || '-'),
      'Page: ' + (entry.page || '-')
    ];
    feedbackEl.textContent = lines.join(' / ');
    feedbackEl.hidden = false;
    nextBtn.hidden = false;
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
