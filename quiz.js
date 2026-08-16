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

  // Definitions often end with a worked example that quotes the term itself
  // ('e.g. "square your hips"'), which hands over the answer when the term is
  // the prompt. Masking only the correct choice would flag it just as clearly,
  // so the example clause is dropped from every choice alike.
  var EXAMPLE_CLAUSE = /(?:,?\s*(?:e\.?g\.?|for example|such as)\b.*|\s*예[:：].*)$/i;

  function stripExample(text) {
    if (!text) return text;
    var stripped = text.replace(EXAMPLE_CLAUSE, '').trim();
    // If the example was the whole definition, keep the original rather than
    // showing an empty option.
    return stripped.length >= 12 ? stripped.replace(/[,;:]\s*$/, '') : text;
  }

  // Text shown as a multiple-choice option for a given entry+direction.
  // term-to-desc: choices are descriptions. desc-to-term: choices are terms.
  function answerText(entry, direction, lang) {
    return direction === 'term-to-desc'
      ? stripExample(descriptionText(entry, lang))
      : entry.term;
  }

  // Escapes a term for safe use inside a RegExp.
  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Descriptions sometimes state their own term verbatim (~26% of the English
  // set). When the description is the prompt and the term is the answer, that
  // gives the answer away, so blank it out into a fill-in-the-blank instead.
  //
  // Matching is word-bounded, so a short term does not get blanked out of
  // unrelated words it happens to sit inside ("HA" must not gut "HATHA").
  // The boundary is only applied on an edge that is actually a word character,
  // so terms wrapped in punctuation — 'TRUL KHOR (YANTRA YOGA)', '"push the
  // floor away"' — still match.
  // Common English inflections, so 'shloka' also blanks 'shlokas' and 'attain'
  // also blanks 'attaining'. Deliberately narrow: it must not swallow a
  // genuinely different word built on the same root (PRANA vs pranayama).
  var INFLECTIONS = '(?:s|es|ed|d|ing|ly)?';

  function maskTerm(text, term) {
    if (!text || !term) return text;
    var body = escapeRegExp(term);
    var head = /^\w/.test(term) ? '\\b' : '';
    var tail = /\w$/.test(term) ? INFLECTIONS + '\\b' : '';
    return text.replace(new RegExp(head + body + tail, 'gi'), '____');
  }

  // Text shown as the question prompt: the opposite field from the choices.
  function promptText(entry, direction, lang) {
    if (direction === 'term-to-desc') return entry.term;
    return maskTerm(descriptionText(entry, lang), entry.term);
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

    // Prefer candidates of the same kind (Sanskrit term / plain English word /
    // multi-word phrase). Mixing kinds lets the answer be picked out by shape
    // alone, without knowing the material.
    function sameKindFirst(pool) {
      var same = [];
      var other = [];
      shuffle(pool, rng).forEach(function (e) {
        (e.kind === entry.kind ? same : other).push(e);
      });
      return same.concat(other);
    }

    var candidates = sameKindFirst(uniqueFrom(categoryPool));
    if (candidates.length < 3) {
      candidates = candidates.concat(sameKindFirst(uniqueFrom(fullPool)));
    }
    return candidates.slice(0, 3);
  }

  // Exam-importance weighting (see scripts/build_importance.py). Terms that
  // actually appear in the exam scope come up most often; plain English reading
  // vocabulary still appears, just less. Entries with no tier weigh 1.
  var IMPORTANCE_WEIGHT = {
    core: 4,
    important: 2,
    reference: 1
  };

  function importanceWeight(entry) {
    return IMPORTANCE_WEIGHT[entry.importance] || 1;
  }

  function pickNextEntry(pool, rng) {
    rng = rng || Math.random;
    var weights = [];
    var total = 0;
    pool.forEach(function (e) {
      var w = importanceWeight(e);
      weights.push(w);
      total += w;
    });
    var r = rng() * total;
    for (var i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  // True when the definition names the term it defines. Asking term-to-desc
  // then prints the answer inside the correct choice, and blanking just that
  // one choice would single it out as clearly as the word did. Such entries
  // are asked the other way round instead, where masking the prompt works.
  function definitionNamesTerm(entry, lang) {
    var text = stripExample(descriptionText(entry, lang));
    if (!text || !entry.term) return false;
    var body = escapeRegExp(entry.term);
    var head = /^\w/.test(entry.term) ? '\\b' : '';
    var tail = /\w$/.test(entry.term) ? INFLECTIONS + '\\b' : '';
    return new RegExp(head + body + tail, 'i').test(text);
  }

  function generateQuestion(entry, categoryPool, fullPool, lang, rng) {
    rng = rng || Math.random;
    var direction = rng() > 0.5 ? 'term-to-desc' : 'desc-to-term';
    if (direction === 'term-to-desc' && definitionNamesTerm(entry, lang)) {
      direction = 'desc-to-term';
    }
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
    IMPORTANCE_WEIGHT: IMPORTANCE_WEIGHT,
    shuffle: shuffle,
    filterByCategories: filterByCategories,
    filterByIds: filterByIds,
    importanceWeight: importanceWeight,
    pickDistractors: pickDistractors,
    pickNextEntry: pickNextEntry,
    generateQuestion: generateQuestion
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Quiz;
}
