/* nav.js - tiny screen router with an in-app back stack (ES5).
   Screens register a function(container, params) and may return a cleanup
   function (used later to stop timers, release wake lock, etc.). */
var Nav = (function () {
  var screens = {}, stack = [], cur = null, cleanup = null;

  function draw() {
    var box = document.getElementById('screen');
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    box.innerHTML = '';
    box.scrollTop = 0;
    document.getElementById('title').textContent = (cur.params && cur.params.title) || '';
    var fn = screens[cur.name];
    if (!fn) { box.appendChild(UI.h('div', { class: 'empty', text: 'Screen not found: ' + cur.name })); }
    else { var r = fn(box, cur.params || {}); if (typeof r === 'function') cleanup = r; }
    document.getElementById('btnBack').style.visibility = stack.length ? 'visible' : 'hidden';
  }

  return {
    register: function (name, fn) { screens[name] = fn; },
    go: function (name, params) {
      if (cur) stack.push(cur);
      cur = { name: name, params: params };
      draw();
    },
    back: function () { if (stack.length) { cur = stack.pop(); draw(); } else this.home(); },
    home: function () { stack = []; cur = { name: 'home', params: { title: 'My Study Space' } }; draw(); },
    setTitle: function (t) { document.getElementById('title').textContent = t; }
  };
})();
