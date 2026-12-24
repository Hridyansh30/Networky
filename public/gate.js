// The front door, like LeetCode's: at the bare address, a visitor who is not
// signed in sees the landing page (welcome/); a signed-in learner goes on to
// the problems. Runs before the app's bundle, so a new visitor never
// downloads the app just to be sent away.
//
// The sign-in cookie is httpOnly, so this script cannot read it. Instead the
// app leaves a hint in localStorage while signed in (src/store/signedInHint.ts).
// A stale hint costs nothing: the app loads and the learner sees problems as
// a guest. A missing hint (signed in on a new browser) shows the landing page
// once; its "Solve problems" button goes straight in.
//
// Any link with a route (#/problems, #/lab/<id>, #/workspace/<id>, ...) is
// left alone, so shared links and deep links always open the app.
// Added to index.html by vite.config.ts in production builds only.
(function () {
  try {
    var hash = location.hash;
    if (hash && hash !== '#' && hash !== '#/') return;
    if (localStorage.getItem('networky:signed-in') === '1') return;
    if (/\/welcome(\/|$)/.test(location.pathname)) return;
    location.replace(new URL('welcome/', location.href.split('#')[0]).href);
  } catch (e) {
    // No storage (private mode, blocked): just open the app.
  }
})();
