// Builds questions from knowledge units, so one stored fact can be asked many
// different ways. Answering the same fact from several angles is what makes it
// stick; a fixed question bank teaches the question, not the content.
//
// Depends on Quiz.shuffle (quiz.js loads first in index.html).
var ContentQuiz = (function (Quiz) {
  var SELF_CHECK_NOTE = 'Answer from memory, then compare with the model answer and grade yourself.';

  function shuffle(arr, rng) {
    return Quiz.shuffle(arr, rng);
  }

  function pick(arr, rng) {
    return arr[Math.floor((rng || Math.random)() * arr.length)];
  }

  // The manual and the exam are both in English. `note` is an optional short
  // gloss the manual gives alongside a term.
  function itemText(item) {
    if (!item) return '';
    if (!item.note) return item.en;
    return item.en + ' (' + item.note + ')';
  }

  function ordinal(n) {
    var teen = n % 100;
    if (teen >= 11 && teen <= 13) return n + 'th';
    return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  }

  function listText(items) {
    return items.map(itemText).join(', ');
  }

  function numberedText(items) {
    return items.map(function (it, i) { return (i + 1) + '. ' + itemText(it); }).join('\n');
  }

  // Builds a 4-option set from one correct text plus distractor texts, dropping
  // any distractor whose displayed text duplicates another option.
  function buildChoices(correctText, distractorTexts, rng) {
    var seen = {};
    seen[correctText] = true;
    var picked = [];
    distractorTexts.forEach(function (t) {
      if (picked.length >= 3) return;
      if (!t || seen[t]) return;
      seen[t] = true;
      picked.push(t);
    });
    if (picked.length < 3) return null;
    var all = [{ text: correctText, isCorrect: true }].concat(
      picked.map(function (t) { return { text: t, isCorrect: false }; })
    );
    return shuffle(all, rng);
  }

  function numericChoices(correct, rng) {
    var candidates = [correct - 2, correct - 1, correct + 1, correct + 2, correct + 3]
      .filter(function (n) { return n > 0 && n !== correct; });
    return buildChoices(
      String(correct),
      shuffle(candidates, rng).map(function (n) { return String(n); }),
      rng
    );
  }

  // Rough shape of an option: how long it is and whether it reads as a proper
  // term or as prose. Options of matching shape cannot be told apart by
  // appearance alone, which is what makes a distractor do any work.
  function shapeOf(text) {
    var words = String(text).trim().split(/\s+/).length;
    var bucket = words === 1 ? 1 : (words <= 3 ? 2 : (words <= 8 ? 3 : 4));
    var proper = /^[A-Z]/.test(String(text).trim()) && !/[.!?]$/.test(String(text).trim());
    return bucket + (proper ? 'P' : 'p');
  }

  // Item texts drawn from other units, ordered so the ones shaped like the
  // correct answer come first.
  function foreignItemTexts(unit, pool, rng, likeText) {
    var texts = [];
    shuffle(pool, rng).forEach(function (u) {
      if (u.id === unit.id) return;
      if (u.type !== 'set' && u.type !== 'ordered-list') return;
      (u.items || []).forEach(function (it) { texts.push(itemText(it)); });
    });
    if (!likeText) return texts;
    var want = shapeOf(likeText);
    var same = [];
    var other = [];
    texts.forEach(function (t) { (shapeOf(t) === want ? same : other).push(t); });
    return same.concat(other);
  }

  function base(unit, format) {
    return {
      itemId: unit.id,
      subject: unit.subject,
      source: unit.source,
      topic: unit.topic,
      format: format,
      selfCheck: false,
      choices: null,
      modelAnswer: '',
      keyPoints: []
    };
  }

  function selfCheckQuestion(unit, format, prompt, modelAnswer, keyPoints) {
    var q = base(unit, format);
    q.prompt = prompt;
    q.selfCheck = true;
    q.modelAnswer = modelAnswer;
    q.keyPoints = keyPoints || [];
    q.note = SELF_CHECK_NOTE;
    return q;
  }

  // --- generators, one per unit type and tier -----------------------------

  function orderedListRecognition(unit, pool, rng) {
    var items = unit.items;
    if ((rng || Math.random)() < 0.5) {
      var n = Math.floor((rng || Math.random)() * items.length);
      var others = items.filter(function (_, i) { return i !== n; }).map(itemText);
      var choices = buildChoices(itemText(items[n]), shuffle(others, rng), rng);
      if (!choices) return null;
      var q = base(unit, 'position-to-item');
      q.prompt = 'In "' + unit.topic + '", which comes ' + ordinal(n + 1) + '?';
      q.choices = choices;
      return q;
    }
    var idx = Math.floor((rng || Math.random)() * items.length);
    var positions = [];
    for (var i = 1; i <= items.length; i++) {
      if (i !== idx + 1) positions.push(ordinal(i));
    }
    var posChoices = buildChoices(ordinal(idx + 1), shuffle(positions, rng), rng);
    if (!posChoices) return null;
    var q2 = base(unit, 'item-to-position');
    q2.prompt = 'In "' + unit.topic + '", what position does ' + itemText(items[idx]) + ' hold?';
    q2.choices = posChoices;
    return q2;
  }

  // Many topics state their own count ("The 4 Bandhas of Hatha Yoga
  // Pradipika"), which would print the answer inside the question.
  function topicStatesCount(unit) {
    return new RegExp('\\b' + unit.items.length + '\\b').test(unit.topic);
  }

  function setRecognition(unit, pool, rng) {
    if ((rng || Math.random)() < 0.5 && !topicStatesCount(unit)) {
      var counts = numericChoices(unit.items.length, rng);
      if (counts) {
        var q = base(unit, 'count');
        q.prompt = 'How many are there in "' + unit.topic + '"?';
        q.choices = counts;
        return q;
      }
    }
    var correct = itemText(pick(unit.items, rng));
    var mine = {};
    unit.items.forEach(function (it) { mine[itemText(it)] = true; });
    var foreign = foreignItemTexts(unit, pool, rng, correct).filter(function (t) { return !mine[t]; });
    var choices = buildChoices(correct, foreign, rng);
    if (!choices) return null;
    var q2 = base(unit, 'which-belongs');
    q2.prompt = 'Which of the following belongs to "' + unit.topic + '"?';
    q2.choices = choices;
    return q2;
  }

  function oddOneOut(unit, pool, rng) {
    var mine = {};
    unit.items.forEach(function (it) { mine[itemText(it)] = true; });
    var foreign = foreignItemTexts(unit, pool, rng, itemText(unit.items[0]))
      .filter(function (t) { return !mine[t]; });
    if (foreign.length === 0) return null;
    var members = shuffle(unit.items, rng).slice(0, 3).map(itemText);
    if (members.length < 3) return null;
    var choices = buildChoices(foreign[0], members, rng);
    if (!choices) return null;
    var q = base(unit, 'odd-one-out');
    q.prompt = 'Which of the following does NOT belong to "' + unit.topic + '"?';
    q.choices = choices;
    return q;
  }

  function listRecall(unit, rng) {
    var ordered = unit.type === 'ordered-list';
    return selfCheckQuestion(
      unit,
      ordered ? 'full-recall-ordered' : 'full-recall-set',
      'List all ' + unit.items.length + ' items of "' + unit.topic + '"' + (ordered ? ', in order.' : '.'),
      ordered ? numberedText(unit.items) : listText(unit.items),
      unit.items.map(itemText)
    );
  }

  // Some cells are placeholders where the manual has nothing to state (the
  // crown chakra has no element or mantra). Asking "which one has element
  // '-'?" tests nothing, so those cells are never the subject of a question.
  function isPlaceholder(cell) {
    var v = String(cell == null ? '' : cell).trim();
    return v === '' || v === '-' || v === '--' || v.toLowerCase() === 'n/a';
  }

  // Picks a (row, column) whose cell carries real content.
  function pickCell(unit, rng) {
    var candidates = [];
    unit.rows.forEach(function (row, r) {
      for (var c = 1; c < unit.columns.length; c++) {
        if (!isPlaceholder(row[c])) candidates.push({ r: r, c: c });
      }
    });
    if (candidates.length === 0) return null;
    return pick(candidates, rng);
  }

  function tableRecognition(unit, rng) {
    var rows = unit.rows;
    var at = pickCell(unit, rng);
    if (!at) return null;
    var colIdx = at.c;
    var rowIdx = at.r;
    var correct = rows[rowIdx][colIdx];
    var others = rows.filter(function (_, i) { return i !== rowIdx; })
      .map(function (r) { return r[colIdx]; })
      .filter(function (v) { return !isPlaceholder(v); });
    var choices = buildChoices(correct, shuffle(others, rng), rng);
    if (!choices) return null;
    var q = base(unit, 'cell-lookup');
    q.prompt = 'In "' + unit.topic + '", what is the ' + unit.columns[colIdx].toLowerCase() + ' of ' + rows[rowIdx][0] + '?';
    q.choices = choices;
    return q;
  }

  function tableRecall(unit, rng) {
    var rows = unit.rows;
    if ((rng || Math.random)() < 0.5) {
      var at = pickCell(unit, rng);
      if (!at) return null;
      var colIdx = at.c;
      var rowIdx = at.r;
      var others = rows.filter(function (_, i) { return i !== rowIdx; })
        .map(function (r) { return r[0]; });
      var choices = buildChoices(rows[rowIdx][0], shuffle(others, rng), rng);
      if (choices) {
        var q = base(unit, 'reverse-lookup');
        q.prompt = 'In "' + unit.topic + '", which one has ' + unit.columns[colIdx].toLowerCase() +
          ' "' + rows[rowIdx][colIdx] + '"?';
        q.choices = choices;
        return q;
      }
    }
    var r = pick(rows, rng);
    var attrs = [];
    for (var c = 1; c < unit.columns.length; c++) {
      if (!isPlaceholder(r[c])) attrs.push({ name: unit.columns[c], value: r[c] });
    }
    if (attrs.length === 0) return null;
    var lines = attrs.map(function (a) { return a.name + ': ' + a.value; });
    return selfCheckQuestion(
      unit,
      'row-recall',
      'In "' + unit.topic + '", give the ' +
        attrs.map(function (a) { return a.name.toLowerCase(); }).join(' and ') +
        ' of ' + r[0] + '.',
      lines.join('\n'),
      lines
    );
  }

  function factRecognition(unit, pool, rng) {
    var others = shuffle(pool, rng)
      .filter(function (u) { return u.type === 'fact' && u.id !== unit.id; })
      .map(function (u) { return u.answer; });
    var want = shapeOf(unit.answer);
    var same = [], rest = [];
    others.forEach(function (t) { (shapeOf(t) === want ? same : rest).push(t); });
    var choices = buildChoices(unit.answer, same.concat(rest), rng);
    if (!choices) return null;
    var q = base(unit, 'fact-mc');
    q.prompt = unit.prompt;
    q.choices = choices;
    return q;
  }

  function factRecall(unit) {
    return selfCheckQuestion(unit, 'fact-recall', unit.prompt, unit.answer, [unit.answer]);
  }

  function pairRecognition(unit, pool, rng) {
    var others = shuffle(pool, rng)
      .filter(function (u) { return u.type === 'pair' && u.id !== unit.id; })
      .map(function (u) { return itemText(u.right); });
    var target = itemText(unit.right);
    var want = shapeOf(target);
    var same = [], rest = [];
    others.forEach(function (t) { (shapeOf(t) === want ? same : rest).push(t); });
    var choices = buildChoices(target, same.concat(rest), rng);
    if (!choices) return null;
    var q = base(unit, 'pair-forward');
    q.prompt = 'What does ' + itemText(unit.left) + ' mean?';
    q.choices = choices;
    return q;
  }

  function pairRecall(unit, rng) {
    var backward = (rng || Math.random)() < 0.5;
    return selfCheckQuestion(
      unit,
      backward ? 'pair-backward-recall' : 'pair-forward-recall',
      backward
        ? 'Which term means "' + itemText(unit.right) + '"?'
        : 'Write what ' + itemText(unit.left) + ' means.',
      backward ? itemText(unit.left) : itemText(unit.right),
      [backward ? itemText(unit.left) : itemText(unit.right)]
    );
  }

  // Cloze items quote the manual's own sentence, so the learner rehearses its
  // literal wording rather than a paraphrase.
  function clozeBlank(unit, rng) {
    var blank = pick(unit.blanks, rng);
    return {
      blank: blank,
      text: unit.text.split(blank).join('______')
    };
  }

  function clozeRecognition(unit, pool, rng) {
    var made = clozeBlank(unit, rng);
    // Distractors are other manual blanks of comparable shape, so the gap
    // cannot be filled by grammar or length alone.
    var want = shapeOf(made.blank);
    var same = [];
    var rest = [];
    shuffle(pool, rng).forEach(function (u) {
      if (u.type !== 'cloze' || u.id === unit.id) return;
      (u.blanks || []).forEach(function (b) {
        (shapeOf(b) === want ? same : rest).push(b);
      });
    });
    var choices = buildChoices(made.blank, same.concat(rest), rng);
    if (!choices) return null;
    var q = base(unit, 'cloze-mc');
    q.prompt = made.text;
    q.choices = choices;
    return q;
  }

  function clozeRecall(unit, rng) {
    var made = clozeBlank(unit, rng);
    var q = selfCheckQuestion(unit, 'cloze-recall', made.text, unit.text, [made.blank]);
    return q;
  }

  // --- dispatch ------------------------------------------------------------

  // Tries the tier's generators, then falls back to the other tier, so a unit
  // whose shape cannot support a given format still produces a question rather
  // than dropping out of the rotation.
  function generate(unit, pool, tier, rng) {
    var recognition = [];
    var recall = [];

    if (unit.type === 'ordered-list') {
      recognition.push(function () { return orderedListRecognition(unit, pool, rng); });
      recall.push(function () { return listRecall(unit, rng); });
      recall.push(function () { return oddOneOut(unit, pool, rng); });
    } else if (unit.type === 'set') {
      recognition.push(function () { return setRecognition(unit, pool, rng); });
      recall.push(function () { return listRecall(unit, rng); });
      recall.push(function () { return oddOneOut(unit, pool, rng); });
    } else if (unit.type === 'table') {
      recognition.push(function () { return tableRecognition(unit, rng); });
      recall.push(function () { return tableRecall(unit, rng); });
    } else if (unit.type === 'fact') {
      recognition.push(function () { return factRecognition(unit, pool, rng); });
      recall.push(function () { return factRecall(unit); });
    } else if (unit.type === 'pair') {
      recognition.push(function () { return pairRecognition(unit, pool, rng); });
      recall.push(function () { return pairRecall(unit, rng); });
    } else if (unit.type === 'cloze') {
      recognition.push(function () { return clozeRecognition(unit, pool, rng); });
      recall.push(function () { return clozeRecall(unit, rng); });
    }

    var primary = tier === 'recall' ? recall : recognition;
    var fallback = tier === 'recall' ? recognition : recall;
    var order = shuffle(primary, rng).concat(shuffle(fallback, rng));
    var salvage = null;
    for (var i = 0; i < order.length; i++) {
      var q = order[i]();
      if (!q) continue;
      if (!leaksAnswer(q)) return q;
      // Keep it only as a last resort: a leaked question still teaches
      // something, but any non-leaking format is preferable.
      if (!salvage) salvage = q;
    }
    return salvage;
  }

  // True when the correct choice is already printed in the question. This
  // happens where a topic names its own answer ("The 7 Major Chakras" asked
  // for the number of Sahasrara), and it turns the question into a giveaway.
  function leaksAnswer(q) {
    if (q.selfCheck || !q.choices) return false;
    var correct = null;
    q.choices.forEach(function (c) { if (c.isCorrect) correct = c.text; });
    if (!correct) return false;
    var body = String(correct).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var head = /^\w/.test(correct) ? '\\b' : '';
    var tail = /\w$/.test(correct) ? '\\b' : '';
    return new RegExp(head + body + tail).test(q.prompt);
  }

  // Authored questions are already written; normalise them into the same shape
  // the generated ones use so the UI has a single rendering path.
  function fromAuthored(q, rng) {
    var out = {
      itemId: q.id,
      subject: q.subject,
      source: q.source,
      topic: q.topic || '',
      format: q.type,
      selfCheck: q.type === 'essay',
      choices: null,
      modelAnswer: q.modelAnswer || '',
      keyPoints: q.keyPoints || [],
      prompt: q.question,
      explanation: q.explanation || ''
    };
    if (q.type === 'mc') {
      out.choices = shuffle(q.choices.map(function (text, i) {
        return { text: text, isCorrect: i === q.answerIndex };
      }), rng);
    } else if (q.type === 'ox') {
      out.choices = [
        { text: 'True', isCorrect: q.answer === true },
        { text: 'False', isCorrect: q.answer === false }
      ];
    } else {
      out.note = SELF_CHECK_NOTE;
    }
    return out;
  }

  // One flat pool of study items: knowledge units and authored questions alike.
  function buildItems(units, questions, subjects) {
    var wanted = {};
    (subjects || []).forEach(function (s) { wanted[s] = true; });
    var keep = function (x) { return wanted[x.subject]; };
    return {
      units: units.filter(keep),
      questions: questions.filter(keep)
    };
  }

  return {
    itemText: itemText,
    buildChoices: buildChoices,
    generate: generate,
    fromAuthored: fromAuthored,
    buildItems: buildItems
  };
})(typeof Quiz !== 'undefined' ? Quiz : require('./quiz.js'));

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ContentQuiz;
}
