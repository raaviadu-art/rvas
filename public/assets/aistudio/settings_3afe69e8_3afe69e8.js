/* settings.js - PIN-gated settings: storage info, subjects, PIN, toggles.
   NOTE: the PIN hash only stops casual access; it is not strong security. */
(function () {
  var h = UI.h;
  var COLORS = ['#2e86ab', '#2a9d8f', '#5b5f97', '#3da35d', '#a23b72', '#f18f01', '#8d6e63', '#c0392b'];
  var ICONS = ['\uD83D\uDD2D', '\uD83E\uDDEA', '\uD83D\uDCD0', '\uD83C\uDF31', '\uD83D\uDCD6', '\u2712\uFE0F', '\uD83C\uDF0D', '\uD83D\uDCBB', '\uD83C\uDFA8', '\uD83C\uDFB5'];

  function hashPin(s) {            // simple 32-bit hash with a salt
    var x = 5381, str = 'ss:' + s, i;
    for (i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0;
    return String(x);
  }

  Nav.register('settings', function (box) {
    var pin = Settings.get('pin');
    if (!pin) {
      UI.ask('Create a Settings PIN (4 or more digits)', { password: true, numeric: true }, function (v) {
        if (!v || v.length < 4) { UI.toast('PIN not set'); Nav.home(); return; }
        Settings.set('pin', hashPin(v));
        panel(box);
      });
    } else {
      UI.ask('Enter Settings PIN', { password: true, numeric: true }, function (v) {
        if (v && hashPin(v) === pin) panel(box);
        else { UI.toast('Wrong PIN'); Nav.home(); }
      });
    }
  });

  function panel(box) {
    box.innerHTML = '';

    /* Storage */
    var sp = h('div', { class: 'panel' }, [h('h2', { text: 'Storage' })]);
    var line = h('div', { text: 'Checking...' });
    var bar = h('div', { class: 'bar' }, [h('div', { style: 'width:0%' })]);
    var pers = h('div', { class: 'muted' });
    sp.appendChild(line); sp.appendChild(bar); sp.appendChild(pers);
    sp.appendChild(h('div', { class: 'row' }, [h('button', { class: 'btn', text: 'Keep my data safe', onclick: function () {
      Store.requestPersist(function (ok) { UI.toast(ok ? 'Storage is now persistent' : 'Not granted by this device'); refresh(); });
    } })]));
    box.appendChild(sp);
    function refresh() {
      Store.info(function (i) {
        if (i.quota) {
          line.textContent = 'Used ' + UI.fmtBytes(i.usage) + ' of ' + UI.fmtBytes(i.quota) +
                             ' (free ' + UI.fmtBytes(i.quota - i.usage) + ')';
          bar.firstChild.style.width = Math.min(100, (i.usage / i.quota) * 100) + '%';
        } else line.textContent = 'Storage size not reported by this WebView';
        pers.textContent = i.persisted === null ? '' :
          (i.persisted ? 'Persistent storage: on' : 'Persistent storage: off (data could be cleared if space runs low)');
      });
    }
    refresh();

    /* Toggles */
    var tp = h('div', { class: 'panel' }, [h('h2', { text: 'Options' })]);
    tp.appendChild(toggle('Keep screen awake while reading', 'keepAwake'));
    tp.appendChild(toggle('Allow finger drawing (default: stylus only)', 'fingerDraw'));
    box.appendChild(tp);

    /* Subjects */
    var work = JSON.parse(JSON.stringify(Settings.get('subjects')));
    var subp = h('div', { class: 'panel' }, [h('h2', { text: 'Subjects' })]);
    var list = h('div');
    subp.appendChild(list);
    function drawSubjects() {
      list.innerHTML = '';
      work.forEach(function (s, idx) {
        var name = h('input', { type: 'text', class: 'grow', value: s.name });
        name.addEventListener('input', function () { s.name = name.value; });
        var sw = h('button', { class: 'swatch', style: 'background:' + s.color, onclick: function () {
          s.color = COLORS[(COLORS.indexOf(s.color) + 1) % COLORS.length]; drawSubjects(); } });
        var ic = h('button', { class: 'btn alt', text: s.icon, onclick: function () {
          s.icon = ICONS[(ICONS.indexOf(s.icon) + 1) % ICONS.length]; drawSubjects(); } });
        var del = h('button', { class: 'btn danger', text: 'Remove', onclick: function () {
          UI.confirmBox('Remove ' + s.name + '? Its notebook pages stay stored but hidden.', function (y) {
            if (y) { work.splice(idx, 1); drawSubjects(); } }); } });
        list.appendChild(h('div', { class: 'row' }, [sw, ic, name, del]));
      });
    }
    drawSubjects();
    subp.appendChild(h('div', { class: 'row' }, [
      h('button', { class: 'btn alt', text: 'Add subject', onclick: function () {
        work.push({ id: UI.uid(), name: 'New subject', color: COLORS[work.length % COLORS.length], icon: ICONS[0] });
        drawSubjects(); } }),
      h('button', { class: 'btn', text: 'Save subjects', onclick: function () {
        var clean = work.filter(function (s) { return s.name.replace(/\s/g, ''); });
        Settings.set('subjects', clean, function () { UI.toast('Saved'); }); } })
    ]));
    box.appendChild(subp);

    box.appendChild(Backup.panel());

    /* PIN */
    var pp = h('div', { class: 'panel' }, [h('h2', { text: 'Settings PIN' }),
      h('button', { class: 'btn', text: 'Change PIN', onclick: function () {
        UI.ask('New PIN (4 or more digits)', { password: true, numeric: true }, function (v) {
          if (v && v.length >= 4) { Settings.set('pin', hashPin(v)); UI.toast('PIN changed'); }
          else if (v !== null) UI.toast('PIN too short'); });
      } })]);
    box.appendChild(pp);
  }

  function toggle(label, key) {
    var on = !!Settings.get(key);
    var b = h('button', { class: 'btn ' + (on ? '' : 'alt'), text: on ? 'On' : 'Off' });
    b.addEventListener('click', function () {
      on = !on; Settings.set(key, on);
      b.textContent = on ? 'On' : 'Off'; b.className = 'btn ' + (on ? '' : 'alt');
    });
    return h('div', { class: 'row' }, [b, h('div', { class: 'grow', text: label })]);
  }
})();
