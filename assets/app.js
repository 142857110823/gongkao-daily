/* 国考·江西省考 每日二十题 —— 纯静态，无依赖 */
(function () {
  'use strict';

  var MODULES = ['常识判断', '言语理解', '数量关系', '判断推理', '资料分析', '申论'];
  var DIFF_CLASS = { '偏难': 'd1', '难': 'd2' };

  var state = {
    index: null,
    day: null,
    days: {},              // cache: date -> day json
    filter: 'all',
    onlyUndone: false,
    answers: read('gk.answers', {}),
    marks: read('gk.marks', {}),      // mark snapshots: date -> {qid: {module, topic, trap}}
    essays: read('gk.essay', {}),
    timer: read('gk.timer', {})
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 隐私模式忽略 */ }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtDate(s) {
    var p = s.split('-');
    return p[0] + ' 年 ' + Number(p[1]) + ' 月 ' + Number(p[2]) + ' 日';
  }
  function weekday(s) {
    var d = new Date(s + 'T00:00:00');
    return '日一二三四五六'[d.getDay()];
  }

  /* ---------------- data ---------------- */
  function loadIndex() {
    return fetch('data/index.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('index ' + r.status); return r.json(); })
      .then(function (j) {
        state.index = j;
        var upd = j.updated ? new Date(j.updated) : null;
        $('#updatedAt').textContent = upd
          ? '更新 ' + (upd.getMonth() + 1) + '/' + upd.getDate() + ' ' +
            String(upd.getHours()).padStart(2, '0') + ':' + String(upd.getMinutes()).padStart(2, '0')
          : '未标注更新时间';
        $('#footBuild').textContent = (j.days ? j.days.length : 0) + ' 套 · ' + (j.total || 0) + ' 题 · ' + (j.search_count || '—') + ' 次检索/日';
      });
  }

  function loadDay(date) {
    if (state.days[date]) return Promise.resolve(state.days[date]);
    var entry = (state.index.days || []).filter(function (d) { return d.date === date; })[0];
    var file = entry ? entry.file : 'data/days/' + date + '.json';
    return fetch(file, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('day ' + r.status); return r.json(); })
      .then(function (j) { state.days[date] = j; return j; });
  }

  function currentDate() {
    var m = /day=(\d{4}-\d{2}-\d{2})/.exec(location.hash);
    if (m) return m[1];
    if (state.index && state.index.days && state.index.days.length) return state.index.days[0].date;
    return todayKey();
  }

  /* ---------------- render: today ---------------- */
  function renderDay(day) {
    state.day = day;
    var date = day.date;
    $('#todayDate').textContent = fmtDate(date).replace(/ /g, '') + ' 周' + weekday(date);
    $('#dayTag').textContent = day.label || (date === todayKey() ? '今日' : '往期');

    var qs = day.questions || [];
    var hard = qs.filter(function (q) { return q.difficulty === '难'; }).length;
    $('#dayMeta').textContent = qs.length + ' 题 · 偏难 ' + (qs.length - hard) + ' / 难 ' + hard +
      ' · 当日检索 ' + (day.search_count || '—') + ' 次 · 生成 ' + (day.generated_at || '').replace('T', ' ').slice(0, 16);

    buildFilters(qs);
    renderQuestions(qs);
    renderSheet(qs);
    restoreTimer(date);
    updateStats(qs);
  }

  function buildFilters(qs) {
    var box = $('#filters');
    var counts = { all: qs.length };
    qs.forEach(function (q) { counts[q.module] = (counts[q.module] || 0) + 1; });
    var html = '<button type="button" data-m="all" aria-pressed="' + (state.filter === 'all') + '">全部<span class="n">' + counts.all + '</span></button>';
    MODULES.forEach(function (m) {
      if (!counts[m]) return;
      html += '<button type="button" data-m="' + esc(m) + '" aria-pressed="' + (state.filter === m) + '">' + esc(m) +
        '<span class="n">' + counts[m] + '</span></button>';
    });
    box.innerHTML = html;
    $$('button', box).forEach(function (b) {
      b.addEventListener('click', function () {
        state.filter = b.dataset.m;
        $$('button', box).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        applyVisibility();
      });
    });
  }

  function materialHtml(mat) {
    if (!mat) return '';
    var h = '<div class="material">';
    if (mat.title) h += '<p class="mtitle">' + esc(mat.title) + '</p>';
    (mat.body || []).forEach(function (p) { h += '<p>' + esc(p) + '</p>'; });
    if (mat.table) {
      var t = mat.table;
      h += '<table><thead><tr>';
      (t.head || []).forEach(function (c) { h += '<th>' + esc(c) + '</th>'; });
      h += '</tr></thead><tbody>';
      (t.rows || []).forEach(function (row) {
        h += '<tr>';
        row.forEach(function (c, i) { h += (i === 0 ? '<td>' + esc(c) + '</td>' : '<td>' + esc(c) + '</td>'); });
        h += '</tr>';
      });
      h += '</tbody></table>';
      if (t.note) h += '<p class="ans-note">' + esc(t.note) + '</p>';
    }
    h += '</div>';
    return h;
  }

  function refsHtml(refs) {
    if (!refs || !refs.length) return '';
    var h = '<div class="ref"><span>来源</span>';
    refs.forEach(function (r, i) {
      if (i) h += '<span>·</span>';
      h += '<a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.label) + '</a>';
    });
    h += '</div>';
    return h;
  }

  function questionHtml(q, idx) {
    var isEssay = q.module === '申论';
    var a = (state.answers[state.day.date] || {})[q.id] || '';
    var marked = !!(state.marks[state.day.date] || {})[q.id];

    var h = '<article class="q' + (isEssay ? ' essay' : '') + '" id="q-' + esc(q.id) + '" data-module="' + esc(q.module) + '" data-qid="' + esc(q.id) + '">';
    h += '<div class="q-head"><div class="q-no">' + (idx + 1) + '</div><div class="q-kicker">';
    h += '<span class="chip mod">' + esc(q.module) + '</span>';
    h += '<span class="chip">' + esc(q.type || '') + '</span>';
    h += '<span class="chip src">' + esc(q.exam || '') + '</span>';
    h += '<span class="chip ' + (DIFF_CLASS[q.difficulty] || '') + '">' + esc(q.difficulty) + '</span>';
    h += '<span class="chip">' + esc(q.topic || '') + '</span>';
    h += '</div><div class="q-tag">';
    h += '<button type="button" class="markbtn" aria-pressed="' + marked + '" data-act="mark">' + (marked ? '已在错题本' : '记入错题本') + '</button>';
    h += '</div></div>';

    h += materialHtml(q.material);
    h += '<p class="stem">' + esc(q.stem) + '</p>';

    if (isEssay) {
      h += '<div class="req"><b>作答要求：</b>' + esc(q.requirement || '') + '</div>';
      h += '<textarea data-act="essay" placeholder="在这里写你的答案，只保存在本机…" rows="6">' + esc((state.essays[state.day.date] || {})[q.id] || '') + '</textarea>';
      h += '<p class="count" data-act="count">0 字</p>';
    } else {
      h += '<ul class="opts">';
      (q.options || []).forEach(function (o) {
        var correct = o.key === q.answer ? 1 : 0;
        var chosen = a === o.key ? 1 : 0;
        var wrong = chosen && !correct ? 1 : 0;
        h += '<li><button type="button" class="opt" data-k="' + esc(o.key) + '" data-correct="' + correct + '" data-wrong="' + wrong + '" aria-pressed="' + chosen + '">' +
          '<span class="k">' + esc(o.key) + '</span><span class="t">' + esc(o.text) + '</span></button></li>';
      });
      h += '</ul>';
    }

    h += '<div class="ans">';
    h += '<button type="button" class="ans-toggle" aria-expanded="false" data-act="reveal">答案与解析</button>';
    h += '<div class="ans-body" hidden>';
    if (!isEssay) {
      h += '<div class="ans-row"><b>正确答案</b><div class="ans-key"><span class="letter">' + esc(q.answer) + '</span>' +
        esc((q.options || []).filter(function (o) { return o.key === q.answer; }).map(function (o) { return o.text; })[0] || '') + '</div></div>';
      if (q.explain) h += '<div class="ans-row"><b>解析</b><div>' + esc(q.explain) + '</div></div>';
      if (q.analysis && q.analysis.length) h += '<div class="ans-row"><b>逐项</b><div><ul class="ans-list">' +
        q.analysis.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>';
      if (q.trap) h += '<div class="ans-row"><b>陷阱</b><div class="trap">' + esc(q.trap) + '</div></div>';
    } else {
      h += '<div class="ans-row"><b>参考要点</b><div><ul class="ans-list">' +
        (q.points || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>';
      if (q.explain) h += '<div class="ans-row"><b>评分</b><div>' + esc(q.explain) + '</div></div>';
      if (q.trap) h += '<div class="ans-row"><b>易失分</b><div class="trap">' + esc(q.trap) + '</div></div>';
    }
    h += '</div></div>';
    h += refsHtml(q.refs);
    h += '</article>';
    return h;
  }

  function renderQuestions(qs) {
    var box = $('#questions');
    if (!qs.length) { box.innerHTML = ''; $('#todayEmpty').hidden = false; return; }
    $('#todayEmpty').hidden = true;
    box.innerHTML = qs.map(questionHtml).join('');

    $$('.q', box).forEach(function (card) {
      var qid = card.dataset.qid;
      var q = qs.filter(function (x) { return x.id === qid; })[0];

      $$('.opt', card).forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (card.classList.contains('revealed')) return;
          var date = state.day.date;
          state.answers[date] = state.answers[date] || {};
          state.answers[date][qid] = btn.dataset.k;
          write('gk.answers', state.answers);
          $$('.opt', card).forEach(function (x) { x.setAttribute('aria-pressed', String(x === btn)); });
          updateStats(qs);
        });
      });

      $('[data-act="mark"]', card).addEventListener('click', function (e) {
        toggleMark(q, e.currentTarget);
        updateStats(qs);
      });

      var toggle = $('[data-act="reveal"]', card);
      toggle.addEventListener('click', function () {
        var open = card.classList.toggle('revealed');
        toggle.setAttribute('aria-expanded', String(open));
        $('.ans-body', card).hidden = !open;
        if (open) {
          // 展开后：标错的题自动进错题本
          var chosen = (state.answers[state.day.date] || {})[qid];
          if (chosen && chosen !== q.answer) {
            var btn = $('[data-act="mark"]', card);
            if (btn.getAttribute('aria-pressed') !== 'true') toggleMark(q, btn, true);
          }
          reflectGrid(qs);
        }
      });

      if (q.module === '申论') {
        var ta = $('[data-act="essay"]', card);
        var cnt = $('[data-act="count"]', card);
        var sync = function () {
          var v = ta.value || '';
          cnt.textContent = v.replace(/\s/g, '').length + ' 字';
          state.essays[state.day.date] = state.essays[state.day.date] || {};
          state.essays[state.day.date][qid] = ta.value;
          write('gk.essay', state.essays);
        };
        ta.addEventListener('input', sync);
        sync();
      }
    });

    applyVisibility();
  }

  function toggleMark(q, btn, silent) {
    var date = state.day.date;
    state.marks[date] = state.marks[date] || {};
    if (state.marks[date][q.id]) {
      delete state.marks[date][q.id];
      if (!silent) toast('已从错题本移除');
    } else {
      state.marks[date][q.id] = { module: q.module, topic: q.topic || '', trap: q.trap || '', difficulty: q.difficulty };
      if (!silent) toast('已记入错题本');
    }
    write('gk.marks', state.marks);
    if (btn) {
      var on = !!state.marks[date][q.id];
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '已在错题本' : '记入错题本';
    }
    reflectGrid(state.day.questions || []);
  }

  function applyVisibility() {
    $$('.q').forEach(function (card) {
      var okMod = state.filter === 'all' || card.dataset.module === state.filter;
      var qid = card.dataset.qid;
      var done = !!(state.answers[state.day.date] || {})[qid] || card.querySelector('.essay textarea');
      var okDone = !state.onlyUndone || !done;
      card.hidden = !(okMod && okDone);
    });
  }

  function renderSheet(qs) {
    var grid = $('#answerGrid');
    var html = '';
    MODULES.forEach(function (m) {
      var list = qs.filter(function (q) { return q.module === m; });
      if (!list.length) return;
      html += '<button type="button" class="sp" tabindex="-1">' + m + '</button>';
      list.forEach(function (q, i) {
        var n = qs.indexOf(q) + 1;
        html += '<button type="button" data-target="q-' + esc(q.id) + '" data-qid="' + esc(q.id) + '" title="第 ' + n + ' 题：' + esc(q.topic || q.module) + '">' + n + '</button>';
      });
    });
    grid.innerHTML = html;
    $$('button[data-target]', grid).forEach(function (b) {
      b.addEventListener('click', function () {
        var el = document.getElementById(b.dataset.target);
        if (!el) return;
        if (el.hidden) { state.filter = 'all'; state.onlyUndone = false; $('#onlyUndone').checked = false; buildFilters(qs); applyVisibility(); }
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('flash');
        setTimeout(function () { el.classList.remove('flash'); }, 1200);
      });
    });
    reflectGrid(qs);
  }

  function reflectGrid(qs) {
    var date = state.day.date;
    var ans = state.answers[date] || {};
    var marks = state.marks[date] || {};
    $$('#answerGrid button[data-qid]').forEach(function (b) {
      var q = qs.filter(function (x) { return x.id === b.dataset.qid; })[0];
      var card = document.getElementById('q-' + b.dataset.qid);
      var revealed = card && card.classList.contains('revealed');
      b.className = '';
      if (marks[b.dataset.qid]) b.classList.add('wrong');
      else if (revealed && ans[b.dataset.qid]) b.classList.add(ans[b.dataset.qid] === q.answer ? 'right' : 'wrong');
      else if (ans[b.dataset.qid] || (state.essays[date] || {})[b.dataset.qid]) b.classList.add('done');
    });
  }

  function updateStats(qs) {
    var date = state.day.date;
    var ans = state.answers[date] || {};
    var marks = state.marks[date] || {};
    var essays = state.essays[date] || {};
    var done = 0, right = 0;
    qs.forEach(function (q) {
      var card = document.getElementById('q-' + q.id);
      var revealed = card && card.classList.contains('revealed');
      if (q.module === '申论') {
        if (essays[q.id] && essays[q.id].replace(/\s/g, '').length > 20) done++;
        return;
      }
      if (ans[q.id]) {
        done++;
        if (revealed && ans[q.id] === q.answer) right++;
      }
    });
    $('#statDone').textContent = done;
    $('#statRight').textContent = right;
    $('#statMark').textContent = Object.keys(marks).length;
  }

  /* ---------------- timer ---------------- */
  function timerState(date) {
    if (!state.timer[date]) state.timer[date] = { base: 0, startedAt: 0 };
    return state.timer[date];
  }
  function elapsed(date) {
    var t = timerState(date);
    return t.base + (t.startedAt ? Date.now() - t.startedAt : 0);
  }
  function paintTimer(date) {
    var ms = elapsed(date);
    var s = Math.floor(ms / 1000);
    $('#clock').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    var t = timerState(date);
    $('#clock').classList.toggle('run', !!t.startedAt);
    $('#btnTimer').textContent = t.startedAt ? '暂停' : '开始';
  }
  function restoreTimer(date) {
    paintTimer(date);
    clearInterval(restoreTimer._i);
    restoreTimer._i = setInterval(function () { if (timerState(state.day.date).startedAt) paintTimer(state.day.date); }, 1000);
  }
  function bindTimer() {
    $('#btnTimer').addEventListener('click', function () {
      var date = (state.day && state.day.date) || todayKey();
      var t = timerState(date);
      if (t.startedAt) { t.base += Date.now() - t.startedAt; t.startedAt = 0; }
      else { t.startedAt = Date.now(); }
      write('gk.timer', state.timer);
      paintTimer(date);
    });
    $('#btnTimerReset').addEventListener('click', function () {
      var date = (state.day && state.day.date) || todayKey();
      state.timer[date] = { base: 0, startedAt: 0 };
      write('gk.timer', state.timer);
      paintTimer(date);
    });
  }

  /* ---------------- views ---------------- */
  function showView(name) {
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + name; });
    $$('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.view === name)); });
    if (name === 'history') renderHistory();
    if (name === 'mistakes') renderMistakes();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderHistory() {
    var ul = $('#historyList');
    var days = (state.index.days || []);
    if (!days.length) { ul.innerHTML = '<li class="empty">还没有历史记录</li>'; return; }
    ul.innerHTML = days.map(function (d) {
      return '<li><a href="#day=' + esc(d.date) + '"><time>' + esc(d.date) + '</time>' +
        '<span class="hmeta">' + esc(d.title || '每日二十题') + ' · ' + (d.count || 20) + ' 题 · 难 ' + (d.hard || 0) + '</span>' +
        '<span class="hgo">打开 →</span></a></li>';
    }).join('');
  }

  function renderMistakes() {
    var wrap = $('#mistakesWrap');
    var local = [];
    Object.keys(state.marks).forEach(function (date) {
      Object.keys(state.marks[date]).forEach(function (qid) {
        var m = state.marks[date][qid];
        local.push({ date: date, id: qid, module: m.module, topic: m.topic, trap: m.trap, difficulty: m.difficulty, origin: '本机' });
      });
    });
    local.sort(function (a, b) { return b.date.localeCompare(a.date) || a.id.localeCompare(b.id); });

    function table(rows) {
      if (!rows.length) return '<p class="empty">还没有错题。做题时点“记入错题本”，或在展开答案后自动记录。</p>';
      return '<table class="mtable"><thead><tr><th>日期</th><th>模块</th><th>考点</th><th>陷阱</th><th>难度</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr><td class="num"><a href="#day=' + esc(r.date) + '">' + esc(r.date) + '</a></td><td>' + esc(r.module || '') +
            '</td><td>' + esc(r.topic || '') + '</td><td>' + esc(r.trap || '') + '</td><td>' + esc(r.difficulty || '') + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    wrap.innerHTML = '<h3 class="serif" style="font-size:15px;margin:18px 0 8px">本机标记（' + local.length + '）</h3>' + table(local) +
      '<h3 class="serif" style="font-size:15px;margin:26px 0 8px">页面账本</h3><p class="empty">读取中…</p>';

    fetch('data/mistakes.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { items: [] }; })
      .then(function (j) {
        var items = (j.items || []).slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
        var h3 = wrap.querySelectorAll('h3')[1];
        var holder = document.createElement('div');
        holder.innerHTML = table(items);
        h3.insertAdjacentElement('afterend', holder);
        var p = wrap.querySelector('p.empty');
        if (p) p.remove();
      })
      .catch(function () {
        var p = wrap.querySelector('p.empty');
        if (p) p.textContent = '账本读取失败，稍后刷新重试。';
      });
  }

  /* ---------------- boot ---------------- */
  function route() {
    var hash = location.hash || '#today';
    if (/^#day=/.test(hash)) { showView('today'); loadCurrent(); return; }
    var name = hash.replace('#', '');
    if (['today', 'history', 'mistakes', 'about'].indexOf(name) < 0) name = 'today';
    showView(name);
    if (name === 'today') loadCurrent();
  }

  function loadCurrent() {
    var date = currentDate();
    loadDay(date).then(function (day) { renderDay(day); })
      .catch(function () {
        $('#todayEmpty').hidden = false;
        $('#todayEmpty').textContent = '这一天的题目还没生成。';
      });
  }

  function boot() {
    $$('.tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        location.hash = '#' + b.dataset.view;
        if (b.dataset.view === 'today' && /^#day=/.test(location.hash)) location.hash = '#today';
      });
    });
    $('#onlyUndone').addEventListener('change', function (e) {
      state.onlyUndone = e.target.checked;
      applyVisibility();
    });
    $('#btnRevealAll').addEventListener('click', function () {
      var cards = $$('.q');
      var anyClosed = cards.some(function (c) { return !c.classList.contains('revealed'); });
      cards.forEach(function (c) {
        if (c.hidden) return;
        var open = anyClosed;
        c.classList.toggle('revealed', open);
        var t = $('[data-act="reveal"]', c);
        if (t) { t.setAttribute('aria-expanded', String(open)); $('.ans-body', c).hidden = !open; }
      });
      this.textContent = anyClosed ? '收起全部答案' : '展开全部答案';
      if (state.day) { reflectGrid(state.day.questions || []); updateStats(state.day.questions || []); }
    });
    $('#btnExportMarks').addEventListener('click', function () {
      var all = [];
      Object.keys(state.marks).forEach(function (date) {
        Object.keys(state.marks[date]).forEach(function (qid) {
          all.push(Object.assign({ date: date, id: qid }, state.marks[date][qid]));
        });
      });
      var text = JSON.stringify({ exported_at: new Date().toISOString(), items: all }, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('错题清单已复制，可直接粘给我'); },
          function () { toast('复制失败，请手动选择'); });
      } else { toast('当前浏览器不支持自动复制'); }
    });
    bindTimer();
    window.addEventListener('hashchange', route);
    loadIndex().then(route).catch(function () {
      $('#todayEmpty').hidden = false;
      $('#todayEmpty').textContent = '数据加载失败，请刷新页面。';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
