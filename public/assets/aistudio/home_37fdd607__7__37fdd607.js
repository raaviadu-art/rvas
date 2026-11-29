/* home.js - dashboard tiles + placeholder screens for later stages. */
(function () {
  var h = UI.h;

  function tile(icon, label, color, onclick, extra) {
    return h('button', { class: 'tile ' + (extra || ''), style: 'background:' + color, onclick: onclick },
      [h('span', { class: 'ico', text: icon }), label]);
  }

  Nav.register('home', function (box) {
    var subjects = Settings.get('subjects') || [];

    box.appendChild(h('h2', { text: 'My Notebooks' }));
    var nb = h('div', { class: 'tiles' });
    subjects.forEach(function (s) {
      nb.appendChild(tile(s.icon, s.name, s.color, function () {
        Nav.go('notebook', { title: s.name + ' Notebook', subject: s });
      }));
    });
    box.appendChild(nb);

    box.appendChild(h('h2', { text: 'Study' }));
    var more = h('div', { class: 'tiles' });
    more.appendChild(tile('\uD83D\uDCDA', 'My Textbooks', '#1d6f6f', function () { Nav.go('textbooks', { title: 'My Textbooks' }); }, 'main'));
    more.appendChild(tile('\uD83D\uDCD5', 'Story Library', '#7a4e8c', function () { Nav.go('library', { title: 'Story Library' }); }, 'main'));
    more.appendChild(tile('\uD83D\uDD0D', 'Search', '#3d5a80', function () { Nav.go('search', { title: 'Search' }); }, 'main'));
    more.appendChild(tile('\u23F1', 'Study Tools', '#8a6d1d', function () { Nav.go('study', { title: 'Study Tools' }); }, 'main'));
    more.appendChild(tile('\u2699\uFE0F', 'Settings', '#4a5560', function () { Nav.go('settings', { title: 'Settings' }); }, 'main'));
    box.appendChild(more);
  });

})();
