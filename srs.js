// Spaced repetition by consecutive-correct streak.
//
// Weight-based rather than date-based on purpose: the exam has a fixed date and
// study happens in cram sessions, so an item answered wrong must be able to come
// back within the same sitting. A date-based schedule would hide it for days.
var Srs = (function () {
  // Index is the streak; the last entry covers every streak beyond it.
  var WEIGHTS = [8, 4, 2, 1];

  // Once an item is familiar, stop asking it in recognition form and make the
  // learner produce the answer from memory instead.
  var RECALL_AT_STREAK = 2;

  function stateFor(progress, id) {
    return progress[id] || { streak: 0, seen: 0 };
  }

  function weightFor(streak) {
    var s = streak > 0 ? streak : 0;
    return WEIGHTS[Math.min(s, WEIGHTS.length - 1)];
  }

  function tierFor(streak) {
    return (streak > 0 ? streak : 0) >= RECALL_AT_STREAK ? 'recall' : 'recognition';
  }

  // Returns a new progress object; never mutates the one passed in.
  function record(progress, id, isCorrect) {
    var next = {};
    Object.keys(progress).forEach(function (k) { next[k] = progress[k]; });
    var cur = stateFor(progress, id);
    next[id] = {
      streak: isCorrect ? cur.streak + 1 : 0,
      seen: cur.seen + 1
    };
    return next;
  }

  // Weighted random pick: weaker items (low streak) come up more often.
  function pickWeighted(items, progress, rng) {
    rng = rng || Math.random;
    if (items.length === 0) return null;
    var weights = [];
    var total = 0;
    items.forEach(function (item) {
      var w = weightFor(stateFor(progress, item.id).streak);
      weights.push(w);
      total += w;
    });
    var r = rng() * total;
    for (var i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }

  // How many items the learner has answered correctly at least RECALL_AT_STREAK
  // times in a row — a rough "how much of this do I actually know" figure.
  function masteredCount(items, progress) {
    var n = 0;
    items.forEach(function (item) {
      if (stateFor(progress, item.id).streak >= RECALL_AT_STREAK) n++;
    });
    return n;
  }

  return {
    WEIGHTS: WEIGHTS,
    RECALL_AT_STREAK: RECALL_AT_STREAK,
    stateFor: stateFor,
    weightFor: weightFor,
    tierFor: tierFor,
    record: record,
    pickWeighted: pickWeighted,
    masteredCount: masteredCount
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Srs;
}
