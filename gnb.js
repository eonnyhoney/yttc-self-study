// Hides the GNB/LNB bar on scroll-down, reveals it again as soon as the user
// scrolls up even slightly — the "sticky reveal" pattern. Plain top:0 sticky
// alone stays visible forever once reached, which eats screen space on long
// pages (the notes pages, the worksheet) without ever getting out of the way.
(function () {
  var shell = document.getElementById('nav-shell');
  if (!shell) return;

  var lastY = window.scrollY || 0;
  var ticking = false;

  function onScroll() {
    var y = window.scrollY || 0;
    var goingDown = y > lastY;
    var pastShell = y > shell.offsetHeight;

    if (goingDown && pastShell) {
      shell.classList.add('nav-hidden');
    } else {
      shell.classList.remove('nav-hidden');
    }

    lastY = y;
    ticking = false;
  }

  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(onScroll);
  });
})();
