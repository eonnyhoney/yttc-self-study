var Storage = (function () {
  var STORAGE_KEY = 'ttc-vocab-quiz-progress-v1';
  // Content quiz progress is a different shape ({streak, seen} per item, not a
  // wrong-set), so it gets its own key rather than sharing the vocab one.
  var CONTENT_KEY = 'ttc-content-quiz-progress-v1';
  // Worksheet's own keys, defined here (not just inside worksheet.js) so
  // sync.js can list every progress key in one place without redeclaring
  // the same strings a second time.
  var WORKSHEET_KEY = 'ttc-recap-worksheet-v1';
  var WORKSHEET_REVEALED_KEY = 'ttc-recap-worksheet-revealed-v1';

  function load(store, key) {
    var raw;
    try {
      raw = store.getItem(key || STORAGE_KEY);
    } catch (e) {
      return {};
    }
    if (!raw) return {};
    try {
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function save(store, progress, key) {
    try {
      store.setItem(key || STORAGE_KEY, JSON.stringify(progress));
    } catch (e) {
      // localStorage can throw (e.g. Safari SecurityError on file:// origin).
      // Progress persistence is best-effort; the quiz must keep working without it.
      return;
    }
  }

  function recordAnswer(progress, id, isCorrect) {
    var next = {};
    Object.keys(progress).forEach(function (k) {
      next[k] = progress[k];
    });
    if (isCorrect) {
      delete next[id];
    } else {
      next[id] = true;
    }
    return next;
  }

  function wrongIds(progress) {
    return Object.keys(progress);
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    CONTENT_KEY: CONTENT_KEY,
    WORKSHEET_KEY: WORKSHEET_KEY,
    WORKSHEET_REVEALED_KEY: WORKSHEET_REVEALED_KEY,
    load: load,
    save: save,
    recordAnswer: recordAnswer,
    wrongIds: wrongIds
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Storage;
}
