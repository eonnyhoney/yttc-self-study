var Quiz = (function () {
  function shuffle(arr, rng) {
    rng = rng || Math.random;
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function filterByCategories(vocab, categories) {
    if (!categories || categories.length === 0) return [];
    var set = {};
    categories.forEach(function (c) { set[c] = true; });
    return vocab.filter(function (e) { return set[e.category]; });
  }

  function filterByIds(vocab, ids) {
    var set = {};
    ids.forEach(function (id) { set[id] = true; });
    return vocab.filter(function (e) { return set[e.id]; });
  }

  function pickDistractors(entry, categoryPool, fullPool, rng) {
    rng = rng || Math.random;
    var candidates = categoryPool.filter(function (e) { return e.id !== entry.id; });
    if (candidates.length < 3) {
      var have = {};
      candidates.forEach(function (e) { have[e.id] = true; });
      var extra = fullPool.filter(function (e) {
        return e.id !== entry.id && !have[e.id];
      });
      candidates = candidates.concat(extra);
    }
    return shuffle(candidates, rng).slice(0, 3);
  }

  function pickNextEntry(pool, rng) {
    rng = rng || Math.random;
    return pool[Math.floor(rng() * pool.length)];
  }

  function generateQuestion(entry, categoryPool, fullPool, rng) {
    rng = rng || Math.random;
    var direction = rng() > 0.5 ? 'term-to-desc' : 'desc-to-term';
    var distractors = pickDistractors(entry, categoryPool, fullPool, rng);
    var getText = direction === 'term-to-desc'
      ? function (e) { return e.description; }
      : function (e) { return e.term; };
    var prompt = direction === 'term-to-desc' ? entry.term : entry.description;
    var choiceEntries = shuffle([entry].concat(distractors), rng);
    var choices = choiceEntries.map(function (e) {
      return { text: getText(e), isCorrect: e.id === entry.id };
    });
    return {
      id: entry.id,
      direction: direction,
      prompt: prompt,
      choices: choices,
      entry: entry
    };
  }

  return {
    shuffle: shuffle,
    filterByCategories: filterByCategories,
    filterByIds: filterByIds,
    pickDistractors: pickDistractors,
    pickNextEntry: pickNextEntry,
    generateQuestion: generateQuestion
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Quiz;
}
