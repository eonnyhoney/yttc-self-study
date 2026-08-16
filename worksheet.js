// Lets the blanks be typed into directly instead of just marking a spot to
// write on. Autosaves to localStorage per input so a refresh (or coming back
// after checking answers) doesn't lose what was filled in.
(function () {
  var STORAGE_KEY = 'ttc-recap-worksheet-v1';

  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function save(values) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch (e) {
      // Best-effort; typing still works without persistence.
    }
  }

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

  function grade(input) {
    if (!input.value.trim()) {
      // Nothing attempted yet — leave neutral rather than marking it wrong.
      input.classList.remove('is-correct', 'is-incorrect');
      return;
    }
    var ok = normalize(input.value) === normalize(input.dataset.answer);
    input.classList.toggle('is-correct', ok);
    input.classList.toggle('is-incorrect', !ok);
  }

  var values = load();
  var inputs = document.querySelectorAll('.blank-input');
  inputs.forEach(function (input) {
    var key = input.dataset.key;
    if (values[key]) input.value = values[key];
    autoGrow(input);
    grade(input);

    input.addEventListener('input', function () {
      values[key] = input.value;
      save(values);
      autoGrow(input);
      // Retyping invalidates the last grade; blur re-grades it.
      input.classList.remove('is-correct', 'is-incorrect');
    });

    input.addEventListener('blur', function () {
      grade(input);
    });
  });
})();
