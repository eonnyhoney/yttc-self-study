// Lets the blanks be typed into directly instead of just marking a spot to
// write on. Autosaves to localStorage per input so a refresh (or coming back
// after checking answers) doesn't lose what was filled in.
(function () {
  var STORAGE_KEY = 'ttc-recap-worksheet-v1';
  var REVEALED_KEY = 'ttc-recap-worksheet-revealed-v1';

  function loadJSON(key) {
    try {
      var raw = window.localStorage.getItem(key);
      var parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function saveJSON(key, obj) {
    try {
      window.localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {
      // Best-effort; typing still works without persistence.
    }
  }

  var load = function () { return loadJSON(STORAGE_KEY); };
  var save = function (values) { saveJSON(STORAGE_KEY, values); };

  function autoGrow(input) {
    // A hidden mirror measures the text's rendered width so the box grows
    // with what's typed instead of staying a fixed guessed size.
    var mirror = autoGrow._mirror;
    if (!mirror) {
      mirror = document.createElement('span');
      mirror.style.position = 'absolute';
      mirror.style.visibility = 'hidden';
      mirror.style.whiteSpace = 'pre';
      document.body.appendChild(mirror);
      autoGrow._mirror = mirror;
    }
    var cs = window.getComputedStyle(input);
    mirror.style.font = cs.font;
    mirror.textContent = input.value || input.placeholder || '';
    var measured = mirror.offsetWidth || 0; // breathing room for padding/caret
    input.style.width = Math.max(measured + 24, 88) + 'px';
  }

  // Case/whitespace-insensitive: this is a recall check, not a spelling test,
  // and several answers are transcribed in the manual's own ALL-CAPS style
  // ("TO UNITE") that a typed answer shouldn't be marked wrong for missing.
  function normalize(s) {
    return (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  // '' means nothing attempted yet — kept distinct from 'incorrect' so an
  // empty field never counts as a wrong answer.
  function computeGrade(input) {
    if (!input.value.trim()) return '';
    return normalize(input.value) === normalize(input.dataset.answer) ? 'correct' : 'incorrect';
  }

  function applyGrade(input, result) {
    input.classList.toggle('is-correct', result === 'correct');
    input.classList.toggle('is-incorrect', result === 'incorrect');
  }

  // Disables give-up once every word in its blank is correct, so a stray
  // click can't overwrite a right answer and record it as wrong in the
  // shared SRS store. Re-enabled if the learner starts editing again and
  // it's no longer definitively correct.
  function syncGiveUpButton(input) {
    var wrap = input.closest && input.closest('.blank-wrap');
    if (!wrap) return;
    var btn = wrap.querySelector('.give-up-btn');
    if (!btn || btn.dataset.revealed) return;
    var words = wrap.querySelectorAll('.blank-input');
    var allCorrect = Array.prototype.every.call(words, function (w) {
      return w.classList.contains('is-correct');
    });
    btn.disabled = allCorrect;
  }

  // Writes a right/wrong result into the exact progress store the Content
  // quiz's SRS reads (same Storage key, same record() call an actual quiz
  // answer there would produce), so a miss here comes back more often next
  // time that quiz runs — this worksheet has no review mode of its own, and
  // doesn't need one. Used both for giving up (always wrong) and for a
  // blank actually graded right or wrong on blur.
  function recordInContentQuiz(unitId, isCorrect) {
    if (typeof Storage === 'undefined' || typeof Srs === 'undefined') return;
    var progress = Storage.load(window.localStorage, Storage.CONTENT_KEY);
    progress = Srs.record(progress, unitId, isCorrect);
    Storage.save(window.localStorage, progress, Storage.CONTENT_KEY);
  }

  function revealWrap(wrap, revealed) {
    var wordInputs = wrap.querySelectorAll('.blank-input');
    wordInputs.forEach(function (input) {
      input.value = input.dataset.answer;
      autoGrow(input);
      input.disabled = true;
      input.classList.remove('is-correct', 'is-incorrect');
      input.classList.add('is-revealed');
    });
    var btn = wrap.querySelector('.give-up-btn');
    if (btn) {
      btn.disabled = true;
      btn.dataset.revealed = 'true';
      btn.title = 'Revealed';
    }
    revealed[wrap.dataset.blank] = true;
  }

  var values = load();
  var revealed = loadJSON(REVEALED_KEY);

  var wraps = document.querySelectorAll('.blank-wrap');
  wraps.forEach(function (wrap) {
    if (revealed[wrap.dataset.blank]) {
      revealWrap(wrap, revealed);
      return; // Restored as revealed — no need to wire typing on it.
    }

    var btn = wrap.querySelector('.give-up-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        // Disabled buttons don't fire clicks in a real browser, but the
        // check is one line and makes the invariant explicit rather than
        // leaning entirely on platform behavior.
        if (btn.disabled) return;
        revealWrap(wrap, revealed);
        saveJSON(REVEALED_KEY, revealed);
        recordInContentQuiz(wrap.dataset.unit, false);
      });
    }
  });

  var inputs = document.querySelectorAll('.blank-input:not(:disabled)');
  inputs.forEach(function (input) {
    var key = input.dataset.key;
    if (values[key]) input.value = values[key];
    autoGrow(input);
    var lastRecorded = computeGrade(input);
    applyGrade(input, lastRecorded);
    // ^ Seeds the baseline from the restored value without recording it —
    // reopening the worksheet shouldn't resubmit a grade from a past
    // session. Only a change made *this* session, caught on blur below,
    // should touch the Content quiz's SRS.

    function onChange() {
      values[key] = input.value;
      save(values);
      autoGrow(input);
      // Retyping invalidates the last grade; blur re-grades it.
      input.classList.remove('is-correct', 'is-incorrect');
      syncGiveUpButton(input);
    }
    // 'input' covers keystrokes; a <select> doesn't reliably fire it across
    // browsers (Safari in particular), so 'change' is also bound — it's
    // <select>'s actual native event and redundant-but-harmless on a text
    // input, where it just fires once more on blur alongside 'input'.
    input.addEventListener('input', onChange);
    input.addEventListener('change', onChange);

    input.addEventListener('blur', function () {
      var result = computeGrade(input);
      applyGrade(input, result);
      syncGiveUpButton(input);
      // Every actual right/wrong swing feeds the shared SRS, not just
      // giving up — getting it wrong resets the concept's streak so it
      // resurfaces in the Content quiz, and fixing it afterwards counts as
      // a real correct rep, same as answering it right there would.
      if (result && result !== lastRecorded) {
        var wrap = input.closest('.blank-wrap');
        if (wrap) recordInContentQuiz(wrap.dataset.unit, result === 'correct');
      }
      lastRecorded = result;
    });
  });
})();
