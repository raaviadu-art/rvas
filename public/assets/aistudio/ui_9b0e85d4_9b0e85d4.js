/* ui.js - tiny DOM helpers shared by every screen (ES5). */
var UI = (function () {
  /* h('div', {class:'x', text:'hi', onclick:fn}, [children]) -> element */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    for (var k in attrs) {
      if (!attrs.hasOwnProperty(k)) continue;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (k === 'style') e.style.cssText = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.style.display = 'none'; }, 2200);
  }

  /* Modal text prompt. cb(value) or cb(null) if cancelled. */
  function ask(title, opts, cb) {
    opts = opts || {};
    var input = h('input', { type: opts.password ? 'password' : 'text',
      inputmode: opts.numeric ? 'numeric' : 'text', value: opts.value || '' });
    var overlay = h('div', { class: 'overlay' });
    function close(v) { document.body.removeChild(overlay); cb(v); }
    var box = h('div', { class: 'modal' }, [
      h('h3', { text: title }), input,
      h('div', { class: 'row', style: 'margin-top:16px;justify-content:flex-end' }, [
        h('button', { class: 'btn alt', text: 'Cancel', onclick: function () { close(null); } }),
        h('button', { class: 'btn', text: 'OK', onclick: function () { close(input.value); } })
      ])
    ]);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    setTimeout(function () { input.focus(); }, 50);
  }

  /* Modal yes/no. cb(true|false). */
  function confirmBox(msg, cb) {
    var overlay = h('div', { class: 'overlay' });
    function close(v) { document.body.removeChild(overlay); cb(v); }
    overlay.appendChild(h('div', { class: 'modal' }, [
      h('h3', { text: msg }),
      h('div', { class: 'row', style: 'justify-content:flex-end' }, [
        h('button', { class: 'btn alt', text: 'No', onclick: function () { close(false); } }),
        h('button', { class: 'btn danger', text: 'Yes', onclick: function () { close(true); } })
      ])
    ]));
    document.body.appendChild(overlay);
  }

  function fmtBytes(n) {
    if (!n && n !== 0) return '?';
    var u = ['B', 'KB', 'MB', 'GB'], i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + ' ' + u[i];
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  return { h: h, toast: toast, ask: ask, confirmBox: confirmBox, fmtBytes: fmtBytes, uid: uid };
})();
