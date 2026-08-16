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

  // Candidate option texts of a given kind, gathered from any unit. A table
  // with three rows or a subject holding a single pair cannot fill four
  // options from its own unit alone, so the search widens to its neighbours.
  function harvest(units, kind, exclude) {
    var out = [];
    units.forEach(function (u) {
      if (exclude && u.id === exclude) return;
      if (kind === 'item' && (u.type === 'set' || u.type === 'ordered-list')) {
        (u.items || []).forEach(function (it) { out.push(itemText(it)); });
      } else if (kind === 'rowId' && u.type === 'table') {
        (u.rows || []).forEach(function (r) { out.push(r[0]); });
      } else if (kind === 'cell' && u.type === 'table') {
        (u.rows || []).forEach(function (r) {
          for (var c = 1; c < u.columns.length; c++) {
            if (!isPlaceholder(r[c])) out.push(r[c]);
          }
        });
      } else if (kind === 'answer' && u.type === 'fact') {
        out.push(u.answer);
      } else if (kind === 'pairLeft' && u.type === 'pair') {
        out.push(itemText(u.left));
      } else if (kind === 'pairRight' && u.type === 'pair') {
        out.push(itemText(u.right));
      }
    });
    return out;
  }

  // Orders candidates so the ones shaped like the answer come first, then
  // appends the wider pool's candidates behind them.
  function rankedCandidates(likeText, near, far) {
    var want = shapeOf(likeText);
    function sort(list) {
      var same = [], rest = [];
      list.forEach(function (t) { (shapeOf(t) === want ? same : rest).push(t); });
      return same.concat(rest);
    }
    return sort(near).concat(sort(far));
  }

  // What the manual actually says about this unit, shown after answering so a
  // wrong answer teaches something instead of just being marked wrong.
  function explain(unit) {
    if (unit.type === 'cloze') return unit.text;
    if (unit.type === 'fact') return unit.prompt + ' \u2014 ' + unit.answer;
    if (unit.type === 'pair') {
      return itemText(unit.left) + ' = ' + itemText(unit.right);
    }
    if (unit.type === 'set' || unit.type === 'ordered-list') {
      var ordered = unit.type === 'ordered-list';
      return unit.topic + ' (' + unit.items.length + '): ' +
        (ordered ? numberedText(unit.items).split('\n').join('  ') : listText(unit.items));
    }
    if (unit.type === 'table') {
      return unit.topic + ' \u2014 ' + unit.columns.join(' | ') + '\n' +
        unit.rows.map(function (r) { return r.join(' | '); }).join('\n');
    }
    return '';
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
      explanation: explain(unit),
      explanationKo: unit.explanationKo || '',
      // Structured alongside the flattened `explanation` string (not instead
      // of it) so the UI can render an actual <table> for a table unit
      // instead of a wall of pipe-joined text — the string stays as-is for
      // anything that just wants a plain-text summary.
      table: unit.type === 'table'
        ? { topic: unit.topic, columns: unit.columns, rows: unit.rows }
        : null,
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

  function setRecognition(unit, pool, all, rng) {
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
    var foreign = rankedCandidates(correct,
      harvest(pool, 'item', unit.id), harvest(all, 'item', unit.id)
    ).filter(function (t) { return !mine[t]; });
    var choices = buildChoices(correct, foreign, rng);
    if (!choices) return null;
    var q2 = base(unit, 'which-belongs');
    q2.prompt = 'Which of the following belongs to "' + unit.topic + '"?';
    q2.choices = choices;
    return q2;
  }

  function oddOneOut(unit, pool, all, rng) {
    var mine = {};
    unit.items.forEach(function (it) { mine[itemText(it)] = true; });
    var foreign = rankedCandidates(itemText(unit.items[0]),
      harvest(pool, 'item', unit.id), harvest(all, 'item', unit.id)
    ).filter(function (t) { return !mine[t]; });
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

  // Picks a (row, column) whose cell carries real content. `avoid` lets the
  // caller skip cells whose value is already printed in the topic, which would
  // otherwise hand the answer over.
  function pickCell(unit, rng, avoid) {
    var candidates = [];
    unit.rows.forEach(function (row, r) {
      for (var c = 1; c < unit.columns.length; c++) {
        if (isPlaceholder(row[c])) continue;
        if (avoid && avoid(row, r, c)) continue;
        candidates.push({ r: r, c: c });
      }
    });
    if (candidates.length === 0) return null;
    return pick(candidates, rng);
  }

  // True when `value` already appears in `text` as a whole word, meaning a
  // question built around it would print its own answer.
  function shownIn(text, value) {
    if (!value || !text) return false;
    var body = String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('\\b' + body + '\\b').test(text);
  }

  function tableRecognition(unit, pool, all, rng) {
    var rows = unit.rows;
    var at = pickCell(unit, rng, function (row, r, c) {
      return shownIn(unit.topic, row[c]) || shownIn(unit.columns[c], row[c]);
    });
    if (!at) return null;
    var colIdx = at.c;
    var rowIdx = at.r;
    var correct = rows[rowIdx][colIdx];
    var sameColumn = rows.filter(function (_, i) { return i !== rowIdx; })
      .map(function (r) { return r[colIdx]; })
      .filter(function (v) { return !isPlaceholder(v); });
    var others = rankedCandidates(correct,
      shuffle(sameColumn, rng),
      harvest(pool, 'cell', unit.id).concat(harvest(all, 'cell', unit.id))
    );
    var choices = buildChoices(correct, others, rng);
    if (!choices) return null;
    var q = base(unit, 'cell-lookup');
    q.prompt = 'In "' + unit.topic + '", which of these is the "' +
      unit.columns[colIdx] + '" of ' + rows[rowIdx][0] + '?';
    q.choices = choices;
    return q;
  }

  // Reads the table backwards: given an attribute value, name the row it
  // belongs to. Harder than looking the value up, and still multiple choice.
  function tableReverse(unit, pool, all, rng) {
    var rows = unit.rows;
    var at = pickCell(unit, rng, function (row, r, c) {
      return shownIn(unit.topic, row[0]) || shownIn(unit.columns[c], row[0]);
    });
    if (!at) return null;
    var correct = rows[at.r][0];
    var sameTable = rows.filter(function (_, i) { return i !== at.r; })
      .map(function (r) { return r[0]; });
    var others = rankedCandidates(correct,
      shuffle(sameTable, rng),
      harvest(pool, 'rowId', unit.id).concat(harvest(all, 'rowId', unit.id))
    );
    var choices = buildChoices(correct, others, rng);
    if (!choices) return null;
    var q = base(unit, 'reverse-lookup');
    q.prompt = 'In "' + unit.topic + '", which one has "' + unit.columns[at.c] +
      '" = "' + rows[at.r][at.c] + '"?';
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
        q.prompt = 'In "' + unit.topic + '", which one has "' + unit.columns[colIdx] +
          '" = "' + rows[rowIdx][colIdx] + '"?';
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

  function factRecognition(unit, pool, all, rng) {
    // Authored distractors are wrong variants of THIS fact, so the choices
    // cannot be told apart by topic alone the way picking from other facts
    // would allow. Cross-fact answers only fill in if a unit lacks them.
    var authored = shuffle((unit.distractors || []).slice(), rng);
    var crossFact = rankedCandidates(unit.answer,
      shuffle(harvest(pool, 'answer', unit.id), rng),
      shuffle(harvest(all, 'answer', unit.id), rng)
    );
    var choices = buildChoices(unit.answer, authored.concat(crossFact), rng);
    if (!choices) return null;
    var q = base(unit, 'fact-mc');
    q.prompt = unit.prompt;
    q.choices = choices;

    // A long paragraph fact whose distractors are the same wording with one
    // clause swapped repeats that whole paragraph 3-4 times, burying the
    // actual difference in restated boilerplate. blankTemplate/blankValues
    // (build-verified to reconstruct answer/distractors verbatim) let the
    // shared passage show once, with each choice compacted to just its
    // blank values — but only once every choice buildChoices actually kept
    // is one of the 4 authored variants (never a cross-fact fallback,
    // which wouldn't have a matching tuple to compact).
    if (unit.blankTemplate && unit.blankValues) {
      var byText = {};
      byText[unit.answer] = unit.blankValues[0];
      (unit.distractors || []).forEach(function (d, i) {
        byText[d] = unit.blankValues[i + 1];
      });
      var allMapped = q.choices.every(function (c) { return !!byText[c.text]; });
      if (allMapped) {
        q.passage = unit.blankTemplate;
        q.choices = q.choices.map(function (c) {
          var parts = byText[c.text];
          return {
            text: parts.map(function (p, i) { return '(' + (i + 1) + ') ' + p; }).join('   '),
            isCorrect: c.isCorrect
          };
        });
      }
    }
    return q;
  }

  function factRecall(unit) {
    return selfCheckQuestion(unit, 'fact-recall', unit.prompt, unit.answer, [unit.answer]);
  }

  function pairRecognition(unit, pool, all, rng) {
    var target = itemText(unit.right);
    var others = rankedCandidates(target,
      harvest(pool, 'pairRight', unit.id).concat(harvest(pool, 'answer', unit.id)),
      harvest(all, 'pairRight', unit.id).concat(harvest(all, 'cell', unit.id))
    );
    var choices = buildChoices(target, others, rng);
    if (!choices) return null;
    var q = base(unit, 'pair-forward');
    q.prompt = 'What does ' + itemText(unit.left) + ' mean?';
    q.choices = choices;
    return q;
  }

  function pairBackward(unit, pool, all, rng) {
    var target = itemText(unit.left);
    var others = rankedCandidates(target,
      harvest(pool, 'pairLeft', unit.id).concat(harvest(pool, 'item', unit.id)),
      harvest(all, 'pairLeft', unit.id).concat(harvest(all, 'rowId', unit.id))
    );
    var choices = buildChoices(target, others, rng);
    if (!choices) return null;
    var q = base(unit, 'pair-backward');
    q.prompt = 'Which term means "' + itemText(unit.right) + '"?';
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
  //
  // Some blanks are now short numbers pulled out of a longer phrase (e.g.
  // "4" out of "4 petals", so "petals" stays visible as context), and
  // regular \b doesn't work at a digit edge: \b treats digits and letters
  // as the same "word" class, so "100" has no boundary before the "A" in
  // "100AD" (both sides are word chars) and would silently fail to match
  // at all. Digit edges get a digit-specific boundary instead ((?<!\d) /
  // (?!\d)), which still blocks "1" from matching inside "15" while
  // letting "100" match inside "100AD". Letter edges keep plain \b;
  // punctuation-led blanks like "½ food" need no boundary. Mirrors
  // nav.py's find_blank and quiz.js's maskTerm — same problem, same fix.
  function maskBlank(text, blank) {
    var body = String(blank).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var head = /^\d/.test(blank) ? '(?<!\\d)' : (/^\w/.test(blank) ? '\\b' : '');
    var tail = /\d$/.test(blank) ? '(?!\\d)' : (/\w$/.test(blank) ? '\\b' : '');
    return text.replace(new RegExp(head + body + tail, 'g'), '______');
  }

  function clozeBlank(unit, rng) {
    var blank = pick(unit.blanks, rng);
    return {
      blank: blank,
      text: maskBlank(unit.text, blank)
    };
  }

  function clozeRecognition(unit, pool, all, rng) {
    var made = clozeBlank(unit, rng);
    // Distractors are other manual blanks of comparable shape, so the gap
    // cannot be filled by grammar or length alone.
    function blanksFrom(units) {
      var out = [];
      shuffle(units, rng).forEach(function (u) {
        if (u.type !== 'cloze' || u.id === unit.id) return;
        (u.blanks || []).forEach(function (b) { out.push(b); });
      });
      return out;
    }
    var others = rankedCandidates(made.blank, blanksFrom(pool), blanksFrom(all));
    var choices = buildChoices(made.blank, others, rng);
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
  function generate(unit, pool, all, tier, rng) {
    all = all || pool;
    var recognition = [];
    var recall = [];

    // Every format is multiple choice. The tiers differ by how much work the
    // question makes you do: naming a member versus spotting the intruder,
    // reading a table forwards versus backwards.
    if (unit.type === 'ordered-list') {
      recognition.push(function () { return orderedListRecognition(unit, pool, rng); });
      recall.push(function () { return oddOneOut(unit, pool, all, rng); });
    } else if (unit.type === 'set') {
      recognition.push(function () { return setRecognition(unit, pool, all, rng); });
      recall.push(function () { return oddOneOut(unit, pool, all, rng); });
    } else if (unit.type === 'table') {
      recognition.push(function () { return tableRecognition(unit, pool, all, rng); });
      recall.push(function () { return tableReverse(unit, pool, all, rng); });
    } else if (unit.type === 'fact') {
      recognition.push(function () { return factRecognition(unit, pool, all, rng); });
      recall.push(function () { return factRecognition(unit, pool, all, rng); });
    } else if (unit.type === 'pair') {
      recognition.push(function () { return pairRecognition(unit, pool, all, rng); });
      recall.push(function () { return pairBackward(unit, pool, all, rng); });
    } else if (unit.type === 'cloze') {
      recognition.push(function () { return clozeRecognition(unit, pool, all, rng); });
      recall.push(function () { return clozeRecognition(unit, pool, all, rng); });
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
    var head = /^\d/.test(correct) ? '(?<!\\d)' : (/^\w/.test(correct) ? '\\b' : '');
    var tail = /\d$/.test(correct) ? '(?!\\d)' : (/\w$/.test(correct) ? '\\b' : '');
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
      explanation: q.explanation || '',
      explanationKo: q.explanationKo || ''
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
