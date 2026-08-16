// Moves progress between devices. There's no server and no accounts, so
// localStorage never syncs on its own — a phone starts every quiz/worksheet
// at zero even after the Mac has weeks of history. Export bundles every
// known progress key into one JSON blob to copy elsewhere (Notes, Messages,
// AirDrop); Import writes that blob's keys back into this browser's
// localStorage, overwriting whatever's already here for those keys.
(function () {
  var KEYS = [
    Storage.STORAGE_KEY,
    Storage.CONTENT_KEY,
    Storage.WORKSHEET_KEY,
    Storage.WORKSHEET_REVEALED_KEY
  ];

  var exportBtn = document.getElementById('sync-export-btn');
  var exportArea = document.getElementById('sync-export-area');
  var copyBtn = document.getElementById('sync-copy-btn');
  var importArea = document.getElementById('sync-import-area');
  var importBtn = document.getElementById('sync-import-btn');
  var statusEl = document.getElementById('sync-status');

  if (!exportBtn) return; // Only present on home.html.

  function setStatus(text) {
    statusEl.textContent = text;
  }

  exportBtn.addEventListener('click', function () {
    var bundle = {};
    KEYS.forEach(function (key) {
      var raw = window.localStorage.getItem(key);
      if (raw != null) bundle[key] = raw;
    });
    exportArea.value = JSON.stringify(bundle);
    exportArea.hidden = false;
    copyBtn.hidden = false;
    exportArea.focus();
    exportArea.select();
    setStatus('');
  });

  copyBtn.addEventListener('click', function () {
    navigator.clipboard.writeText(exportArea.value).then(function () {
      setStatus('클립보드에 복사됨. 다른 기기로 옮겨서 붙여넣으세요.');
    }, function () {
      setStatus('복사 실패 — 직접 선택해서 복사해주세요.');
    });
  });

  importBtn.addEventListener('click', function () {
    var text = importArea.value.trim();
    if (!text) return;
    var bundle;
    try {
      bundle = JSON.parse(text);
    } catch (e) {
      setStatus('올바른 형식이 아닙니다.');
      return;
    }
    if (!bundle || typeof bundle !== 'object') {
      setStatus('올바른 형식이 아닙니다.');
      return;
    }
    var known = Object.keys(bundle).filter(function (k) { return KEYS.indexOf(k) !== -1; });
    if (!known.length) {
      setStatus('알아볼 수 있는 진행도가 없습니다.');
      return;
    }
    if (!window.confirm('이 기기의 진행도를 덮어씁니다 (' + known.length + '개 항목). 계속할까요?')) return;
    known.forEach(function (key) {
      window.localStorage.setItem(key, bundle[key]);
    });
    setStatus('가져오기 완료 (' + known.length + '개 항목). 새로고침하면 반영됩니다.');
  });
})();
