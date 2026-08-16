(function () {
  var SUBJECTS = ['철학', '명상', '아나토미', '아사나'];

  var state = {
    units: [],
    questions: [],
    pool: [],
    progress: {},
    current: null,
    answered: false
  };

  var modeContentBtn = document.getElementById('mode-content-btn');
  var backBtn = document.getElementById('content-back-btn');
  var filtersEl = document.getElementById('subject-filters');
  var masteryEl = document.getElementById('mastery-indicator');
  var startBtn = document.getElementById('content-start-btn');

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
      masteryEl.textContent = '과목을 하나 이상 선택하세요.';
      return;
    }
    var mastered = Srs.masteredCount(items, state.progress);
    masteryEl.textContent = '학습 항목 ' + items.length + '개 중 ' + mastered + '개 익힘 ' +
      '(연속 ' + Srs.RECALL_AT_STREAK + '회 정답 기준)';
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
    window.showSection('content-quiz');
    nextQuestion();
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

    var item = Srs.pickWeighted(state.pool, state.progress);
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

  function renderQuestion(q, streak) {
    var mastered = Srs.masteredCount(state.pool, state.progress);
    progressEl.textContent = q.subject + ' · ' + state.pool.length + '개 중 ' + mastered + '개 익힘';
    labelEl.textContent = (q.selfCheck ? '떠올려서 답하기' : '고르기') +
      (streak > 0 ? ' · 연속 ' + streak + '회 정답' : '');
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
    finish(choice.isCorrect, choice.isCorrect ? '정답!' : '오답');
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
    if (state.current.source) parts.push('출처: ' + state.current.source);
    var streak = Srs.stateFor(state.progress, state.current.itemId).streak;
    parts.push(isCorrect ? '연속 ' + streak + '회 정답' : '연속 기록 초기화');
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
    finish(true, '스스로 맞혔다고 표시함');
  });

  missedBtn.addEventListener('click', function () {
    if (state.answered) return;
    state.answered = true;
    finish(false, '스스로 놓쳤다고 표시함');
  });

  nextBtn.addEventListener('click', nextQuestion);

  quitBtn.addEventListener('click', function () {
    window.showSection('content-setup');
    refreshSetup();
  });

  state.progress = Storage.load(window.localStorage, Storage.CONTENT_KEY);
  renderFilters();
})();
