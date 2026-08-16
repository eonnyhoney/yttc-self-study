// Builds questions from knowledge units, so one stored fact can be asked many
// different ways. Answering the same fact from several angles is what makes it
// stick; a fixed question bank teaches the question, not the content.
//
// Depends on Quiz.shuffle (quiz.js loads first in index.html).
var ContentQuiz = (function (Quiz) {
  var SELF_CHECK_NOTE = '떠오르는 대로 답한 뒤, 모범답안과 비교해 스스로 채점하세요.';

  function shuffle(arr, rng) {
    return Quiz.shuffle(arr, rng);
  }

  function pick(arr, rng) {
    return arr[Math.floor((rng || Math.random)() * arr.length)];
  }

  // Items are stored bilingually; the exam uses the English/Sanskrit term but
  // the learner thinks in Korean, so show both unless they are the same string.
  function itemText(item) {
    if (!item) return '';
    if (!item.en) return item.ko || '';
    if (!item.ko || item.ko === item.en) return item.en;
    return item.en + ' / ' + item.ko;
  }

  function listText(items) {
    return items.map(itemText).join(', ');
  }

  // Korean particles agree with whether the preceding syllable ends in a
  // consonant, so prompts are assembled with this rather than a literal
  // "은(는)". Trailing brackets and quotes are stripped first, since item text
  // often ends like "Yama / 야마 (금계)" and the particle follows "금계".
  var PARTICLES = {
    '은': ['은', '는'],
    '을': ['을', '를'],
    '이': ['이', '가'],
    '과': ['과', '와']
  };

  function particle(word, kind) {
    var pair = PARTICLES[kind];
    var trimmed = String(word == null ? '' : word)
      // A trailing gloss such as "명상이란 무엇인가 (MEDITATION IS)" is not what
      // the particle agrees with; drop it and read the word in front of it.
      .replace(/\s*[(\[（][^()\[\]（）]*[)\]）]\s*$/, '')
      .replace(/[\s)\]}'"’”]+$/, '');
    var last = trimmed.charAt(trimmed.length - 1);
    var code = last.charCodeAt(0);
    if (!(code >= 0xac00 && code <= 0xd7a3)) {
      // Latin or digit ending: no reliable rule, so show both forms.
      return pair[0] + '(' + pair[1] + ')';
    }
    return (code - 0xac00) % 28 !== 0 ? pair[0] : pair[1];
  }

  function withParticle(word, kind) {
    return word + particle(word, kind);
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
      String(correct) + '개',
      shuffle(candidates, rng).map(function (n) { return String(n) + '개'; }),
      rng
    );
  }

  // Item texts drawn from other units of the same type, for plausible distractors.
  function foreignItemTexts(unit, pool, rng) {
    var texts = [];
    shuffle(pool, rng).forEach(function (u) {
      if (u.id === unit.id) return;
      if (u.type !== 'set' && u.type !== 'ordered-list') return;
      (u.items || []).forEach(function (it) { texts.push(itemText(it)); });
    });
    return texts;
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
      q.prompt = '「' + unit.topic + '」의 ' + (n + 1) + '번째는?';
      q.choices = choices;
      return q;
    }
    var idx = Math.floor((rng || Math.random)() * items.length);
    var positions = [];
    for (var i = 1; i <= items.length; i++) {
      if (i !== idx + 1) positions.push(String(i) + '번째');
    }
    var posChoices = buildChoices(String(idx + 1) + '번째', shuffle(positions, rng), rng);
    if (!posChoices) return null;
    var q2 = base(unit, 'item-to-position');
    q2.prompt = '「' + unit.topic + '」에서 ' + withParticle(itemText(items[idx]), '은') + ' 몇 번째인가?';
    q2.choices = posChoices;
    return q2;
  }

  function setRecognition(unit, pool, rng) {
    if ((rng || Math.random)() < 0.5) {
      var counts = numericChoices(unit.items.length, rng);
      if (counts) {
        var q = base(unit, 'count');
        q.prompt = '「' + unit.topic + '」' + particle(unit.topic, '은') + ' 모두 몇 가지인가?';
        q.choices = counts;
        return q;
      }
    }
    var correct = itemText(pick(unit.items, rng));
    var mine = {};
    unit.items.forEach(function (it) { mine[itemText(it)] = true; });
    var foreign = foreignItemTexts(unit, pool, rng).filter(function (t) { return !mine[t]; });
    var choices = buildChoices(correct, foreign, rng);
    if (!choices) return null;
    var q2 = base(unit, 'which-belongs');
    q2.prompt = '다음 중 「' + unit.topic + '」에 속하는 것은?';
    q2.choices = choices;
    return q2;
  }

  function oddOneOut(unit, pool, rng) {
    var mine = {};
    unit.items.forEach(function (it) { mine[itemText(it)] = true; });
    var foreign = foreignItemTexts(unit, pool, rng).filter(function (t) { return !mine[t]; });
    if (foreign.length === 0) return null;
    var members = shuffle(unit.items, rng).slice(0, 3).map(itemText);
    if (members.length < 3) return null;
    var choices = buildChoices(foreign[0], members, rng);
    if (!choices) return null;
    var q = base(unit, 'odd-one-out');
    q.prompt = '다음 중 「' + unit.topic + '」에 속하지 않는 것은?';
    q.choices = choices;
    return q;
  }

  function listRecall(unit, rng) {
    var ordered = unit.type === 'ordered-list';
    return selfCheckQuestion(
      unit,
      ordered ? 'full-recall-ordered' : 'full-recall-set',
      '「' + unit.topic + '」' + particle(unit.topic, '을') + ' ' + (ordered ? '순서대로 ' : '') + '모두 나열하시오. (' + unit.items.length + '가지)',
      ordered ? numberedText(unit.items) : listText(unit.items),
      unit.items.map(itemText)
    );
  }

  function tableRecognition(unit, rng) {
    var rows = unit.rows;
    var colIdx = 1 + Math.floor((rng || Math.random)() * (unit.columns.length - 1));
    var rowIdx = Math.floor((rng || Math.random)() * rows.length);
    var correct = rows[rowIdx][colIdx];
    var others = rows.filter(function (_, i) { return i !== rowIdx; })
      .map(function (r) { return r[colIdx]; });
    var choices = buildChoices(correct, shuffle(others, rng), rng);
    if (!choices) return null;
    var q = base(unit, 'cell-lookup');
    q.prompt = '「' + unit.topic + '」에서 ' + rows[rowIdx][0] + '의 ' + withParticle(unit.columns[colIdx], '은') + '?';
    q.choices = choices;
    return q;
  }

  function tableRecall(unit, rng) {
    var rows = unit.rows;
    if ((rng || Math.random)() < 0.5) {
      var colIdx = 1 + Math.floor((rng || Math.random)() * (unit.columns.length - 1));
      var rowIdx = Math.floor((rng || Math.random)() * rows.length);
      var others = rows.filter(function (_, i) { return i !== rowIdx; })
        .map(function (r) { return r[0]; });
      var choices = buildChoices(rows[rowIdx][0], shuffle(others, rng), rng);
      if (choices) {
        var q = base(unit, 'reverse-lookup');
        q.prompt = '「' + unit.topic + '」에서 ' + withParticle(unit.columns[colIdx], '이') + ' "' +
          rows[rowIdx][colIdx] + '"인 것은?';
        q.choices = choices;
        return q;
      }
    }
    var r = pick(rows, rng);
    var attrs = unit.columns.slice(1);
    return selfCheckQuestion(
      unit,
      'row-recall',
      '「' + unit.topic + '」에서 ' + r[0] + '의 ' + withParticle(attrs.join(', '), '을') + ' 쓰시오.',
      attrs.map(function (c, i) { return c + ': ' + r[i + 1]; }).join('\n'),
      attrs.map(function (c, i) { return c + ': ' + r[i + 1]; })
    );
  }

  function factRecognition(unit, pool, rng) {
    var others = shuffle(pool, rng)
      .filter(function (u) { return u.type === 'fact' && u.id !== unit.id; })
      .map(function (u) { return u.answer; });
    var choices = buildChoices(unit.answer, others, rng);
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
    var choices = buildChoices(itemText(unit.right), others, rng);
    if (!choices) return null;
    var q = base(unit, 'pair-forward');
    q.prompt = withParticle(itemText(unit.left), '이') + ' 의미하는 것은?';
    q.choices = choices;
    return q;
  }

  function pairRecall(unit, rng) {
    var backward = (rng || Math.random)() < 0.5;
    return selfCheckQuestion(
      unit,
      backward ? 'pair-backward-recall' : 'pair-forward-recall',
      backward
        ? '「' + unit.topic + '」: ' + itemText(unit.right) + '에 해당하는 용어는?'
        : withParticle(itemText(unit.left), '이') + ' 의미하는 것을 쓰시오.',
      backward ? itemText(unit.left) : itemText(unit.right),
      [backward ? itemText(unit.left) : itemText(unit.right)]
    );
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
    }

    var primary = tier === 'recall' ? recall : recognition;
    var fallback = tier === 'recall' ? recognition : recall;
    var order = shuffle(primary, rng).concat(shuffle(fallback, rng));
    for (var i = 0; i < order.length; i++) {
      var q = order[i]();
      if (q) return q;
    }
    return null;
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
        { text: 'O (맞다)', isCorrect: q.answer === true },
        { text: 'X (아니다)', isCorrect: q.answer === false }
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
