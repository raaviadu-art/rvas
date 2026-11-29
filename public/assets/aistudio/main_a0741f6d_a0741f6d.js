/* main.js - start-up: open DB, load settings, wire the top bar, show Home. */
(function () {
  function start() {
    DB.open(function (err) {
      if (err) {
        document.getElementById('screen').textContent =
          'Storage failed to start: ' + err.message;
        return;
      }
      Settings.load(function () {
        Store.requestPersist();                       // ask once at launch
        document.getElementById('btnBack').addEventListener('click', function () { Nav.back(); });
        document.getElementById('btnHome').addEventListener('click', function () { Nav.home(); });

        /* Kiosk guard: never follow a link that would leave the app. */
        document.addEventListener('click', function (e) {
          var a = e.target;
          while (a && a.tagName !== 'A') a = a.parentNode;
          if (a && a.getAttribute('href') && a.getAttribute('href').charAt(0) !== '#') e.preventDefault();
        }, true);
        window.open = function () { return null; };

        Nav.home();
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
