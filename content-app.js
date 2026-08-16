(function () {
  var SUBJECTS = ['Philosophy', 'Meditation', 'Anatomy', 'Asana'];

  var state = {
    units: [],
    questions: [],
    pool: [],
    progress: {},
    current: null,
    answered: false,
    // Subjects are worked one at a time rather than shuffled together.
    sections: [],
    sectionIndex: 0,
    askedInSection: 0,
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
  var choicesEl = document.getElementById('content-choices');

  var selfCheckEl = document.getElementById('content-selfcheck');
  var noteEl = document.getElementById('content-note');
  var answerEl = document.getElementById('content-answer');
  var revealBtn = document.getElementById('content-reveal-btn');

  var modelEl = document.getElementById('content-model');
  var modelAnswerEl = document.getElementById('content-model-answer');
  var keyPointsEl = document.getElementById('content-keypoints');
  var gotItBtn = document.getElementById('content-got-it-btn');
  var missedBtn = document.getElementById('content-missed-btn');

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
    state.perSection = readPerSection();
    state.sections = SUBJECTS.filter(function (s) {
      return state.pool.some(function (item) { return item.subject === s; });
    });
    state.sectionIndex = 0;
    state.askedInSection = 0;
    window.showSection('content-quiz');
    nextQuestion();
  }

  function readPerSection() {
    var n = parseInt(perSectionInput.value, 10);
    return (isNaN(n) || n < 1) ? 10 : n;
  }

  function currentSectionPool() {
    var section = state.sections[state.sectionIndex];
    return state.pool.filter(function (item) { return item.subject === section; });
  }

  function nextQuestion() {
    state.answered = false;
    feedbackEl.hidden = true;
    nextBtn.hidden = true;
    modelEl.hidden = true;
    selfCheckEl.hidden = true;
    answerEl.value = '';
    revealBtn.disabled = false;
    choicesEl.innerHTML = '';

    if (state.askedInSection >= state.perSection && state.sections.length > 1) {
      state.sectionIndex = (state.sectionIndex + 1) % state.sections.length;
      state.askedInSection = 0;
    }
    var item = Srs.pickWeighted(currentSectionPool(), state.progress);
    state.askedInSection++;
    var streak = Srs.stateFor(state.progress, item.id).streak;

    var q;
    if (item.type === 'mc' || item.type === 'ox' || item.type === 'essay') {
      q = ContentQuiz.fromAuthored(item);
    } else {
      var pool = state.units.filter(function (u) { return u.subject === item.subject; });
      q = ContentQuiz.generate(item, pool.length > 1 ? pool : state.units, Srs.tierFor(streak));
    }
    if (!q) return;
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

  function renderQuestion(q, streak) {
    renderMeta(q);
    var parts = [];
    if (state.sections.length > 1) {
      parts.push('Section ' + (state.sectionIndex + 1) + ' of ' + state.sections.length);
    }
    parts.push(state.askedInSection + ' / ' + state.perSection + ' in this section');
    if (streak > 0) parts.push(streak + ' in a row');
    progressEl.textContent = parts.join('  ·  ');
    labelEl.textContent = FORMAT_LABELS[q.format] ||
      (q.selfCheck ? 'Recall from memory' : 'Choose one');
    promptEl.textContent = q.prompt;

    if (q.selfCheck) {
      noteEl.textContent = q.note || '';
      selfCheckEl.hidden = false;
      return;
    }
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

  function showModelAnswer() {
    modelAnswerEl.textContent = state.current.modelAnswer;
    keyPointsEl.innerHTML = '';
    state.current.keyPoints.forEach(function (point) {
      var label = document.createElement('label');
      var input = document.createElement('input');
      input.type = 'checkbox';
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + point));
      keyPointsEl.appendChild(label);
    });
    modelEl.hidden = false;
    revealBtn.disabled = true;
  }

  function finish(isCorrect, message) {
    state.progress = Srs.record(state.progress, state.current.itemId, isCorrect);
    Storage.save(window.localStorage, state.progress, Storage.CONTENT_KEY);

    var parts = [message];
    if (state.current.explanation) parts.push(state.current.explanation);
    if (state.current.source) parts.push('Source: ' + state.current.source);
    var streak = Srs.stateFor(state.progress, state.current.itemId).streak;
    parts.push(isCorrect ? streak + ' in a row' : 'Streak reset');
    feedbackEl.textContent = parts.join(' / ');
    feedbackEl.hidden = false;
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

  revealBtn.addEventListener('click', showModelAnswer);

  gotItBtn.addEventListener('click', function () {
    if (state.answered) return;
    state.answered = true;
    finish(true, 'Marked as correct');
  });

  missedBtn.addEventListener('click', function () {
    if (state.answered) return;
    state.answered = true;
    finish(false, 'Marked as missed');
  });

  nextBtn.addEventListener('click', nextQuestion);

  quitBtn.addEventListener('click', function () {
    window.showSection('content-setup');
    refreshSetup();
  });

  state.progress = Storage.load(window.localStorage, Storage.CONTENT_KEY);
  renderFilters();
})();
