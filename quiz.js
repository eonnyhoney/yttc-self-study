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

  // description may be empty for some entries (real source data gap);
  // fall back to contextMeaning (never empty) whenever description text is displayed.
  // lang 'en' uses descriptionEn (present on every entry); anything else uses Korean.
  function descriptionText(entry, lang) {
    if (lang === 'en') return entry.descriptionEn;
    return entry.description || entry.contextMeaning;
  }

  // Text shown as a multiple-choice option for a given entry+direction.
  // term-to-desc: choices are descriptions. desc-to-term: choices are terms.
  function answerText(entry, direction, lang) {
    return direction === 'term-to-desc' ? descriptionText(entry, lang) : entry.term;
  }

  // Text shown as the question prompt: the opposite field from the choices.
  function promptText(entry, direction, lang) {
    return direction === 'term-to-desc' ? entry.term : descriptionText(entry, lang);
  }

  // Selects up to 3 distractors for entry/direction, excluding both the correct
  // entry itself and any candidate whose displayed text duplicates a text already
  // chosen (the correct entry's text, or another distractor's text). Without this,
  // two visually identical choices could appear with only one marked correct.
  function pickDistractors(entry, categoryPool, fullPool, direction, lang, rng) {
    rng = rng || Math.random;
    var seenTexts = {};
    seenTexts[answerText(entry, direction, lang)] = true;
    var seenIds = {};
    seenIds[entry.id] = true;

    function uniqueFrom(pool) {
      var result = [];
      pool.forEach(function (e) {
        if (seenIds[e.id]) return;
        var text = answerText(e, direction, lang);
        if (seenTexts[text]) return;
        seenIds[e.id] = true;
        seenTexts[text] = true;
        result.push(e);
      });
      return result;
    }

    var candidates = uniqueFrom(categoryPool);
    if (candidates.length < 3) {
      candidates = candidates.concat(uniqueFrom(fullPool));
    }
    return shuffle(candidates, rng).slice(0, 3);
  }

  function pickNextEntry(pool, rng) {
    rng = rng || Math.random;
    return pool[Math.floor(rng() * pool.length)];
  }

  function generateQuestion(entry, categoryPool, fullPool, lang, rng) {
    rng = rng || Math.random;
    var direction = rng() > 0.5 ? 'term-to-desc' : 'desc-to-term';
    var distractors = pickDistractors(entry, categoryPool, fullPool, direction, lang, rng);
    var prompt = promptText(entry, direction, lang);
    var choiceEntries = shuffle([entry].concat(distractors), rng);
    var choices = choiceEntries.map(function (e) {
      return { text: answerText(e, direction, lang), isCorrect: e.id === entry.id };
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
