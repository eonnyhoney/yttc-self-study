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

  var values = load();
  var inputs = document.querySelectorAll('.blank-input');
  inputs.forEach(function (input) {
    var key = input.dataset.key;
    if (values[key]) input.value = values[key];
    autoGrow(input);
    input.addEventListener('input', function () {
      values[key] = input.value;
      save(values);
      autoGrow(input);
    });
  });
})();
