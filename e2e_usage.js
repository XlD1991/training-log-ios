/* 真实使用流程 E2E（v55）：不逐项重置，而是从「全新安装」开始，
   按一个人真实使用的方式连续练一周（周一~周日 + 下一周周一），
   全部通过真实 DOM 点击 / 输入完成，最后跨屏对账。
   覆盖：首日空态 → 手输首组 → 按计划走完一天 → 总结 → 历史/回看只读 →
        连续 5 个训练日 + 休息日 → 周报对账 → 跨周预填与周期 → 下周预览 →
        计划编辑往返 → 备注/热身/跳过 → 导出导入重载 → 全屏扫描。
   由 ios/e2e_usage.py 注入 index.html 末尾运行，结果写进 document.title。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [], ERRS = [], INFO = [];
  window.addEventListener('error', function (e) {
    ERRS.push('onerror: ' + e.message + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno);
  });
  window.addEventListener('unhandledrejection', function (e) {
    ERRS.push('rejection: ' + ((e.reason && e.reason.message) || e.reason));
  });
  var origErr = console.error;
  console.error = function () {
    ERRS.push('console.error: ' + Array.prototype.join.call(arguments, ' '));
    origErr.apply(console, arguments);
  };

  function ok(c, m) { if (c) { PASS++; } else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function click(el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
  function cs(s, m) {
    var el = q(s);
    if (!el) { ok(false, '找不到元素：' + s + (m ? ' [' + m + ']' : '')); return false; }
    click(el); return true;
  }
  function inp(s, v) {
    var el = q(s);
    if (!el) { ok(false, '找不到输入框：' + s); return false; }
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  function txt(r) {
    if (r) return r.textContent || '';
    return ['#app', '#modal', '#confirm', '#toast', '#timer'].map(function (s) {
      var el = q(s); return el && !el.classList.contains('hidden') ? el.textContent : '';
    }).join(' ');
  }
  function has(s) { return txt().indexOf(s) >= 0; }
  function count(hay, n) { return String(hay).split(n).length - 1; }
  var DIRTY = ['undefined', 'NaN', '[object Object]', 'null kg', 'Invalid Date'];
  function junk(where) {
    var t = txt();
    DIRTY.forEach(function (bad) {
      var i = t.indexOf(bad);
      if (i >= 0) ok(false, where + ' 渲染脏值「' + bad + '」：…' + t.slice(Math.max(0, i - 40), i + 30).replace(/\s+/g, ' ') + '…');
    });
  }
  function overflow(where) {
    var w = document.documentElement.clientWidth;
    var sw = Math.max(document.body.scrollWidth, q('#app') ? q('#app').scrollWidth : 0);
    if (sw > w + 1) ok(false, where + ' 横向溢出：内容 ' + sw + 'px > 视口 ' + w + 'px');
    else PASS++;
  }
  function sec(name, fn) {
    try { fn(); } catch (e) { FAIL++; FAILS.push('【' + name + '】抛错：' + (e && e.message)); }
  }
  function volText(v) { return v >= 1000 ? (Math.round(v / 100) / 10) + ' t' : Math.round(v) + ' kg'; }

  /* ============ 用户模型：双进阶 ============ */
  var HIST = {};
  function loadFor(ex) {
    if (HIST[ex.key]) return HIST[ex.key];
    var w = 40;
    if (/深蹲|倒蹬|硬拉|臀推/.test(ex.name)) w = 60;
    else if (/提踵/.test(ex.name)) w = 20;
    else if (/侧平举|弯举|飞鸟|夹胸|面拉|下压|腿弯举|腿屈伸|卷腹/.test(ex.name)) w = 10;
    HIST[ex.key] = { w: w, r: Math.min(ex.repMax, ex.repMin + 1) };
    return HIST[ex.key];
  }

  function fresh() {
    state = blank(); applyMode('ppl'); save();
    ui.today = '2026-11-16'; ui.day = 'mon'; ui.offDay = false;
    ui.tab = 'today'; ui.reviewDate = ''; ui.moreOpen = false;
    ui.lastCompleteAt = 0; blockCache = {}; rotCache = {};
    HIST = {};
    render();
  }

  function gotoDay(date, dayKey) {
    if (ui.moreOpen) closeMore();
    ui.today = date; ui.day = dayKey; ui.offDay = false;
    ui.tab = 'today'; ui.reviewDate = '';
    blockCache = {}; rotCache = {};
    render();
  }

  function seedDay(d) {
    var day = WEEKDAY_KEYS[new Date(d + 'T00:00:00').getDay()];
    var ed = planForWeekday(day).effDay;
    dayPositions(ed.key).filter(function (x) { return x.type === 'strength'; }).forEach(function (pos) {
      var ex = findEx(pos.key);
      if (!ex) return;
      var n = setCount(ex, d);
      for (var i = 1; i <= n; i++) {
        if (state.records.some(function (r) { return r.date === d && r.exKey === ex.key && r.setIndex === i; })) continue;
        state.records.push({ date: d, day: day, exKey: ex.key, exName: ex.name, setIndex: i, weight: 40, reps: 10, rir: 2, ts: 1 });
      }
    });
  }

  var STRENGTH = ['mon', 'tue', 'wed', 'fri', 'sat'];
  var DATES = {
    mon: '2026-11-16', tue: '2026-11-17', wed: '2026-11-18',
    fri: '2026-11-20', sat: '2026-11-21',
  };

  /* 走完一天的训练：按 DOM 顺序，每组读预填 → 若空则按用户模型填 → 点完成 */
  function trainDay(date, dayKey, opt) {
    var stat = { sets: 0, vol: 0, ex: 0, prefilledEmpty: 0, restShown: 0, prLines: 0 };
    var guard = 0;
    while (guard++ < 200) {
      var btn = q('#app [data-act="done"]');
      if (!btn) break;
      var card = btn.closest('.card');
      var row = btn.closest('.setrow');
      var k = card.dataset.ex, si = row.dataset.set;
      var ex = findEx(k);
      if (!ex) { ok(false, date + ' 找不到动作 ' + k); break; }
      var model = loadFor(ex);
      var wIn = q('.card[data-ex="' + k + '"] .setrow[data-set="' + si + '"] input.w');
      var rIn = q('.card[data-ex="' + k + '"] .setrow[data-set="' + si + '"] input.r');
      if (!wIn || !rIn) { ok(false, date + ' 找不到第 ' + si + ' 组输入框'); break; }
      if (!String(wIn.value).trim()) { stat.prefilledEmpty++; inp('.card[data-ex="' + k + '"] .setrow[data-set="' + si + '"] input.w', model.w); }
      var w = parseFloat(q('.card[data-ex="' + k + '"] .setrow[data-set="' + si + '"] input.w').value);
      var r = parseInt(rIn.value, 10) || model.r;
      ui.lastCompleteAt = 0;
      click(btn);
      var rec = state.records.filter(function (x) { return x.date === date && x.exKey === k && x.setIndex === Number(si); })[0];
      if (!rec) { ok(false, date + ' ' + k + ' 第 ' + si + ' 组点完成后没写进记录'); break; }
      stat.sets++; stat.vol += rec.weight * rec.reps;
      if (q('[data-act="skip-timer"]')) { stat.restShown++; cs('[data-act="skip-timer"]'); }
      /* 双进阶：当天统一按模型走，动作做满后再推进模型 */
      if (!q('.card[data-ex="' + k + '"] .setrow')) { stat.ex++; advanceModel(ex); }
    }
    INFO.push(date + ' ' + dayKey + '：' + stat.sets + ' 组 / ' + Math.round(stat.vol) + ' kg / 预填空 ' + stat.prefilledEmpty + ' / 休息 ' + stat.restShown);
    return stat;
  }

  function advanceModel(ex) {
    var m = HIST[ex.key];
    if (!m) return;
    m.r += 1;
    if (m.r > ex.repMax) { m.r = ex.repMin; m.w += 2.5; }
  }

  /* ============ U1 全新安装 ============ */
  sec('U1 全新安装首日', function () {
    fresh();
    eq(state.records.length, 0, '新装无记录');
    eq(qa('#tabbar button').length, 4, '底部 4 个入口（今日/历史/计划/更多）');
    eq(qa('#tabbar [data-tab]').length, 3, '其中 3 个是页面 tab（饮食已移除）');
    ok(has('今天') || has('今日'), '今日页有标题');
    eq(todayProgress().total, 18, '周一 18 组');
    junk('首日'); overflow('首日');
    ok(qa('#app .card[data-ex]').length === 6, '周一 6 张动作卡');
    /* 预填：重量空、次数是次数区间下限 */
    var w0 = q('.card[data-ex="mon-1"] .setrow[data-set="1"] input.w');
    ok(w0 && !String(w0.value).trim(), '第一次做：重量为空等用户填');
    var r0 = q('.card[data-ex="mon-1"] .setrow[data-set="1"] input.r');
    ok(r0 && parseInt(r0.value, 10) >= 6, '次数预填 ≥6（区间下限）');
  });

  /* ============ U2 第一组：输入、RIR、完成、休息 ============ */
  sec('U2 首组输入与休息计时', function () {
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.w', 60);
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.r', 10);
    cs('.card[data-ex="mon-1"] [data-act="set-rir"][data-set="1"][data-rir="2"]', '选 RIR 2');
    ok(q('.card[data-ex="mon-1"] [data-act="set-rir"][data-set="1"][data-rir="2"]').classList.contains('on'), 'RIR 高亮在 2');
    cs('.card[data-ex="mon-1"] .setrow[data-set="1"] [data-act="done"]', '完成第 1 组');
    eq(state.records.length, 1, '记录 1 条');
    eq(state.records[0].weight, 60, '重量 60');
    eq(state.records[0].reps, 10, '次数 10');
    eq(state.records[0].rir, 2, 'RIR 2 入档');
    ok(txt(q('#toast')).indexOf('已记录') >= 0 || txt(q('#toast')).indexOf('新纪录') >= 0, '给出记录反馈');
    ok(!!q('[data-act="skip-timer"]'), '自动开始组间休息');
    cs('[data-act="skip-timer"]', '跳过休息');
    ok(q('#timer').classList.contains('hidden'), '跳过休息后计时条隐藏');
    eq(txt(q('#timer')).trim(), '', '计时条不残留「跳过」按钮');
    /* 第 2 组应预填上一组 */
    var w2 = q('.card[data-ex="mon-1"] .setrow[data-set="2"] input.w');
    eq(String(w2 && w2.value), '60', '第 2 组预填上一组重量');
    junk('首组后');
  });

  /* ============ U3 输入防护 ============ */
  sec('U3 输入保护（空/0/负/超大）', function () {
    var before = state.records.length;
    var sel = '.card[data-ex="mon-1"] .setrow[data-set="2"]';
    inp(sel + ' input.r', '');
    cs(sel + ' [data-act="done"]', '空次数点完成');
    eq(state.records.length, before, '空次数不写记录');
    ok(txt(q('#toast')).indexOf('次数') >= 0, '空次数提示填写次数');
    inp(sel + ' input.r', 8);
    inp(sel + ' input.w', -10);
    cs(sel + ' [data-act="done"]', '负重量点完成');
    eq(state.records.length, before, '负重量不写记录');
    ok(txt(q('#toast')).indexOf('重量') >= 0, '负重量提示填写重量');
    inp(sel + ' input.w', 60); inp(sel + ' input.r', 8);
    junk('输入保护后');
  });

  /* ============ U4 走完周一 ============ */
  sec('U4 按计划走完周一', function () {
    var rest = state.records.length;
    var st = trainDay('2026-11-16', 'mon');
    eq(st.sets + rest, 18, '周一练满 18 组（此前已记 ' + rest + ' 组）');
    eq(state.records.length, 18, '记录 18 条');
    var p = todayProgress();
    eq(p.total, 18, '进度总数 18');
    eq(p.done, 18, '进度完成 18');
    eq(p.finished, true, '进入完成态');
    ok(has('练完了') || has('今天练完了'), '给出「练完了」');
    junk('周一定稿'); overflow('周一定稿');
  });

  /* ============ U5 总结数字对账 ============ */
  sec('U5 训练总结数字', function () {
    var recs = state.records.filter(function (r) { return r.date === '2026-11-16'; });
    var vol = recs.reduce(function (n, r) { return n + r.weight * r.reps; }, 0);
    cs('[data-act="end-session"]', '结束记录');
    ok(!q('#modal').classList.contains('hidden'), '总结弹层打开');
    var m = txt(q('#modal'));
    ok(m.indexOf('18') >= 0, '总结组数 18');
    ok(m.indexOf(volText(vol)) >= 0, '总容量 ' + volText(vol) + ' 与手算一致');
    junk('总结'); overflow('总结弹层');
    cs('#modal [data-act="close-modal"]', '关闭总结');
  });

  /* ============ U6 历史 / 热力图 / 只读回看 ============ */
  sec('U6 历史与只读回看', function () {
    cs('#tabbar [data-tab="history"]', '进历史');
    ok(has('训练历史'), '历史页标题');
    junk('历史'); overflow('历史');
    cs('#app [data-act="hm-day"][data-date="2026-11-16"]', '点热力图当天格');
    ok(txt(q('#toast')).indexOf('18') >= 0 || txt(q('#toast')).indexOf('力量') >= 0, '当天明细提示含组数');
    cs('#tabbar [data-tab="today"]', '回今日');
    var rb = q('#app [data-act="review-date"]');
    ok(!!rb, '完成态有回看入口');
    if (rb) {
      click(rb);
      ok(!!ui.reviewDate, '进入只读回看');
      eq(qa('#app .setrow input').length, 0, '回看页没有可写输入框');
      cs('[data-act="review-today"]', '返回今天');
    }
    junk('回看后');
  });

  /* ============ U7 连续 4 天 + 休息日 ============ */
  sec('U7 周二到周六连续训练', function () {
    var days = ['tue', 'wed', 'fri', 'sat'];
    var expect = { tue: 16, wed: 18, fri: 15, sat: 18 };
    days.forEach(function (d) {
      gotoDay(DATES[d], d);
      var p = todayProgress();
      eq(p.total, expect[d], d + ' 计划 ' + expect[d] + ' 组');
      var st = trainDay(DATES[d], d);
      eq(st.sets, expect[d], d + ' 实练 ' + expect[d] + ' 组');
      eq(todayProgress().finished, true, d + ' 进入完成态');
      junk(d + ' 完成态'); overflow(d + ' 完成态');
    });
    /* 周四 / 周日是休息日：不应有力量卡 */
    gotoDay('2026-11-19', 'thu');
    eq(qa('#app .card[data-ex]').length, 0, '周四无力量卡（休息日）');
    gotoDay('2026-11-22', 'sun');
    eq(qa('#app .card[data-ex]').length, 0, '周日无力量卡（休息日）');
    junk('休息日'); overflow('休息日');
  });

  /* ============ U8 一周数据对账 ============ */
  sec('U8 一周数据对账', function () {
    var recs = state.records;
    eq(recs.length, 85, '一周共 85 组');
    var vol = recs.reduce(function (n, r) { return n + r.weight * r.reps; }, 0);
    var days = {};
    recs.forEach(function (r) { days[r.date] = (days[r.date] || 0) + 1; });
    eq(Object.keys(days).length, 5, '记录覆盖 5 个训练日');
    eq(days['2026-11-16'], 18, '周一 18 条');
    eq(days['2026-11-21'], 18, '周六 18 条');
    INFO.push('一周容量 ' + Math.round(vol) + ' kg（' + volText(vol) + '）');

    /* 周报：与手算容量对账 */
    cs('#tabbar [data-tab="history"]', '进历史');
    cs('#app [data-act="report-open"]', '打开周报');
    var m = txt(q('#modal'));
    ok(m.indexOf(volText(vol)) >= 0 || m.indexOf('85') >= 0, '周报出现 85 组或容量 ' + volText(vol));
    junk('周报');
    cs('#modal [data-act="close-modal"]', '关闭周报');
    cs('#tabbar [data-tab="today"]', '回今日');
  });

  /* ============ U9 跨周：预填与周期 ============ */
  sec('U9 跨周预填与周期位置', function () {
    var lastMon = state.records.filter(function (r) { return r.date === '2026-11-16' && r.exKey === 'mon-1'; });
    var lastW = lastMon[lastMon.length - 1].weight;
    gotoDay('2026-11-23', 'mon');
    var w1 = q('.card[data-ex="mon-1"] .setrow[data-set="1"] input.w');
    eq(parseFloat(w1 && w1.value), lastW, '第二周预填上次重量 ' + lastW);
    ok(/周期第 2 \/ 4 周/.test(txt()), '周期条显示「第 2 / 4 周」：' + (txt().match(/周期第[^·]{0,12}/) || [''])[0]);
    var p = todayProgress();
    eq(p.total, 19, '第 2 周周一 19 组（上周 18 + 首个复合 +1）');
    INFO.push('第 2 周周一计划组数 ' + p.total);
    junk('跨周'); overflow('跨周');
    /* 只练一组，确认能写进新的一天 */
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.w', lastW + 2.5);
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.r', 8);
    cs('.card[data-ex="mon-1"] .setrow[data-set="1"] [data-act="done"]', '第 2 周首组');
    var r = state.records.filter(function (x) { return x.date === '2026-11-23'; });
    eq(r.length, 1, '第 2 周记录写进 11-23');
    eq(todayProgress().total, 19, '记完第一组当天组数仍是 19（不跳变）');
    eq(blockInfo('2026-11-23').week, 2, '记完第一组仍是第 2 周');
    if (q('[data-act="skip-timer"]')) cs('[data-act="skip-timer"]');
  });

  /* ============ U10 下周预览 ============ */
  sec('U10 下周安排预览', function () {
    gotoDay('2026-11-23', 'mon');
    var bar = q('#app [data-act="nextweek"]');
    ok(!!bar, '今日页有「预览下周」入口');
    if (bar) {
      click(bar);
      ok(!q('#modal').classList.contains('hidden'), '下周预览弹层打开');
      var m = txt(q('#modal'));
      ok(m.indexOf('下周') >= 0, '标题写明下周');
      ok(/组/.test(m), '列出组数');
      junk('下周预览'); overflow('下周预览');
      cs('#modal [data-act="close-modal"]', '关闭下周预览');
    }
  });

  /* ============ U11 计划编辑往返 ============ */
  sec('U11 计划页编辑往返', function () {
    cs('#tabbar [data-tab="plan"]', '进计划');
    eq(qa('#app [data-act="plan-delex"]').length, 28, '计划 28 个动作');
    var before = EX.length;
    cs('#app [data-act="plan-delex"][data-ek="fri-5"]', '删除卷腹');
    cs('#confirm [data-act="confirm-yes"]', '确认删除');
    eq(EX.length, before - 1, '删除生效');
    cs('#app [data-act="plan-reset"]', '恢复模板');
    eq(EX.length, before, '恢复模板回到 28');
    junk('计划页'); overflow('计划页');
    cs('#tabbar [data-tab="today"]', '回今日');
  });

  /* ============ U12 备注 / 热身 / 跳过 ============ */
  sec('U12 备注与跳过', function () {
    gotoDay('2026-11-20', 'fri');
    var nk = state.records.filter(function (r) { return r.date === '2026-11-20'; })[0];
    ok(!!nk, '周五有记录');
    var noteBtn = q('.card[data-ex="' + nk.exKey + '"] [data-act="note-open"]') || q('#app [data-act="note-open"]');
    if (noteBtn) {
      click(noteBtn);
      var ta = q('#modal textarea');
      ok(!!ta, '备注输入框存在');
      if (ta) {
        ta.value = '肩前侧有点紧，下周换哑铃';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        var saveBtn = q('#modal [data-act="note-save"]') || q('#modal [data-act="save-note"]');
        if (saveBtn) click(saveBtn); else cs('#modal [data-act="close-modal"]');
        var keys = Object.keys(state.notes || {});
        ok(keys.length > 0, '备注写入 state.notes');
        junk('备注');
      }
      if (!q('#modal').classList.contains('hidden')) cs('#modal [data-act="close-modal"]');
    }
    /* 跳过今天 → 今日页隐藏安排 → 取消跳过恢复 */
    var sk = q('#app [data-act="skip"]');
    if (sk) {
      click(sk);
      cs('#confirm [data-act="confirm-yes"]', '确认跳过');
      ok(!!state.skips['2026-11-20'], '跳过已记录');
      var un = q('#app [data-act="unskip"]');
      ok(!!un, '提供取消跳过入口');
      if (un) click(un);
      ok(!state.skips['2026-11-20'], '取消跳过恢复安排');
    }
    junk('跳过往返');
  });

  /* ============ U13 导出 → 重载 → 导入 ============ */
  sec('U13 备份往返与重载', function () {
    var snapshot = JSON.parse(JSON.stringify(state));
    var volBefore = state.records.reduce(function (n, r) { return n + r.weight * r.reps; }, 0);
    /* 真重载：从 localStorage 读回 */
    state = load();
    eq(state.records.length, snapshot.records.length, '重载后记录条数一致');
    var volAfter = state.records.reduce(function (n, r) { return n + r.weight * r.reps; }, 0);
    eq(Math.round(volAfter), Math.round(volBefore), '重载后总容量一致');
    eq(Object.keys(state.supersets || {}).length, Object.keys(snapshot.supersets || {}).length, '重载后配对一致');
    /* 导出 → 归一化 → 导入等价（换机场景） */
    var back = normalizeState(JSON.parse(JSON.stringify(snapshot)));
    eq(back.records.length, snapshot.records.length, '备份往返记录数一致');
    eq(Math.round(back.records.reduce(function (n, r) { return n + r.weight * r.reps; }, 0)), Math.round(volBefore), '备份往返容量一致');
    render(); junk('重载后');
  });

  /* ============ U15 减量周定位（新周第一天） ============ */
  sec('U15 减量周周一未练的定位', function () {
    ['2026-11-24', '2026-11-25', '2026-11-27', '2026-11-28',
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05'].forEach(seedDay);
    save(); blockCache = {}; rotCache = {};
    gotoDay('2026-12-07', 'mon');
    var b = blockInfo('2026-12-07');
    eq(b && b.week, 4, '周一还没练也定位到第 4 周');
    eq(b && b.deload, true, '还没练就进入减量');
    ok(/周期第 4 \/ 4 周/.test(txt()), '页面显示「周期第 4 / 4 周」');
    var t1 = todayProgress().total;
    eq(t1, 12, '减量周周一 12 组');
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.w', 40);
    inp('.card[data-ex="mon-1"] .setrow[data-set="1"] input.r', 8);
    ui.lastCompleteAt = 0;
    cs('.card[data-ex="mon-1"] .setrow[data-set="1"] [data-act="done"]', '减量周首组');
    eq(todayProgress().total, 12, '记一组后当天组数仍是 12（不跳变）');
    eq(blockInfo('2026-12-07').week, 4, '记一组后仍是第 4 周');
    if (q('[data-act="skip-timer"]')) cs('[data-act="skip-timer"]');
    junk('减量周'); overflow('减量周');
  });

  /* ============ U16 休息结束态不残留 ============ */
  sec('U16 休息结束态与下一轮计时', function () {
    gotoDay('2026-12-07', 'mon');
    ui.timerEnd = Date.now() - 1000; ui.timerTotal = 180; renderTimer();
    ok(q('#timer').classList.contains('timer-done'), '休息到点进入结束态');
    ui.timerEnd = Date.now() + 180000; ui.timerTotal = 180; renderTimer();
    ok(!q('#timer').classList.contains('timer-done'), '紧接着的下一轮倒计时不再红闪');
    ok(txt(q('#timer')).indexOf('组间休息') >= 0, '下一轮显示倒计时');
    ui.timerEnd = 0; renderTimer();
    ok(q('#timer').classList.contains('hidden'), '跳过后隐藏计时条');
    eq(txt(q('#timer')).trim(), '', '跳过后不残留按钮');
  });

  /* ============ U17 超级组交替（真实使用） ============ */
  sec('U17 超级组配对与交替', function () {
    gotoDay('2026-12-08', 'tue');
    cs('.card[data-ex="tue-3"] [data-act="superset-open"]', '打开超级组');
    var pick = qa('#modal [data-act="pair-preset"]')[0] || q('#modal [data-act="superset-pick"]');
    ok(!!pick, '弹层给出配对建议');
    if (!pick) return;
    var a = pick.dataset.a || pick.dataset.ex;
    var b = pick.dataset.b || pick.dataset.pair;
    click(pick);
    eq(state.supersets[a], b, '配对写入状态');
    eq(state.supersets[b], a, '配对双向');
    var exA = findEx(a), exB = findEx(b);
    var selA = '.card[data-ex="' + a + '"] .setrow[data-set="1"]';
    var selB = '.card[data-ex="' + b + '"] .setrow[data-set="1"]';
    inp(selA + ' input.w', 40); inp(selA + ' input.r', 12);
    ui.lastCompleteAt = 0;
    cs(selA + ' [data-act="done"]', '完成 A1');
    ok(q('#timer').classList.contains('hidden'), 'A1 之后不启动休息');
    var relay = q('#ssRelay');
    ok(relay && !relay.classList.contains('hidden'), '接力横幅出现');
    if (relay) {
      ok(relay.textContent.indexOf(exB.name) >= 0, '横幅点名 ' + exB.name);
      ok(relay.textContent.indexOf('别休息') >= 0, '横幅强调别休息');
    }
    inp(selB + ' input.w', 30); inp(selB + ' input.r', 15);
    ui.lastCompleteAt = 0;
    cs(selB + ' [data-act="done"]', '完成 B1');
    ok(!q('#timer').classList.contains('hidden'), '成对完成后才启动休息');
    if (q('[data-act="skip-timer"]')) cs('[data-act="skip-timer"]');
    cs('.card[data-ex="' + a + '"] [data-act="superset-open"]', '重新打开配对');
    cs('#modal [data-act="superset-clear"]', '解除配对');
    ok(!state.supersets[a], '解除后配对清空');
    junk('超级组'); overflow('超级组');
  });

  /* ============ U18 替换动作并还原 ============ */
  sec('U18 替换动作', function () {
    gotoDay('2026-12-08', 'tue');
    var before = state.records.length;
    var n0 = (q('.card[data-ex="tue-2"] .exname') || {}).textContent || '';
    cs('.card[data-ex="tue-2"] [data-act="open-swap"]', '打开替换');
    var cands = qa('#modal [data-act="swap-pick"]');
    ok(cands.length > 0, '替换有候选（' + cands.length + ' 个）');
    if (cands.length) {
      click(cands[0]);
      ok(!!state.overrides['tue-2'], '替换写入 overrides');
      ok(((q('.card[data-ex="tue-2"] .exname') || {}).textContent || '').trim() !== n0.trim(), '卡片名称已变');
      eq(state.records.length, before, '替换不影响已有记录');
      ok(/已换器械|本周期轮换/.test(txt()), '卡片标注已换器械');
      delete state.overrides['tue-2']; delete state.slotModes['tue-2'];
      applyMode('ppl'); render();
      ok(((q('.card[data-ex="tue-2"] .exname') || {}).textContent || '').trim() === n0.trim(), '删除覆盖后恢复原名');
    }
    junk('替换'); overflow('替换');
  });

  /* ============ U19 身体数据 ============ */
  sec('U19 身体页录体重', function () {
    cs('[data-act="open-more"]', '打开更多');
    cs('#more [data-tab="body"]', '进身体');
    cs('#app [data-act="add-body"]', '打开录入');
    inp('#modal [data-f="weight"]', 72.5);
    inp('#modal [data-f="waist"]', 82);
    cs('#modal [data-act="save-body"]', '保存体重');
    eq((state.body || []).length, 1, '身体数据 1 条');
    eq((state.body[0] || {}).weight, 72.5, '体重 72.5 入档');
    ok(/72.5/.test(txt(q('#app'))), '身体页显示 72.5');
    var del = q('#app [data-act="del-body"]');
    ok(!!del, '身体数据可删除');
    junk('身体'); overflow('身体');
  });

  /* ============ U20 备份页统计 ============ */
  sec('U20 备份页统计与提醒', function () {
    cs('[data-act="open-more"]', '打开更多');
    cs('#more [data-tab="backup"]', '进备份');
    var t = txt(q('#app'));
    ok(t.indexOf('累计组数') >= 0, '备份页有累计组数');
    ok(t.indexOf(String(state.records.length)) >= 0, '备份页记录数与状态一致（' + state.records.length + '）');
    ok(!!q('#app [data-act="export-json"]') || t.indexOf('导出备份') >= 0, '有导出入口');
    ok(t.indexOf('导入备份') >= 0, '有导入入口');
    ok(t.indexOf('无限进步') >= 0 || t.indexOf('版本') >= 0, '显示当前动作库/版本信息');
    junk('备份'); overflow('备份');
    cs('#tabbar [data-tab="today"]', '回今日');
  });

  /* ============ U14 全屏巡检 ============ */
  sec('U14 全屏巡检（4 tab + 更多）', function () {
    ['today', 'history', 'plan'].forEach(function (t) {
      cs('#tabbar [data-tab="' + t + '"]', '进 ' + t);
      junk(t); overflow(t);
    });
    ['gear', 'cardio', 'rules', 'body', 'backup'].forEach(function (t) {
      cs('[data-act="open-more"]', '打开更多（去 ' + t + '）');
      cs('#more [data-tab="' + t + '"]', '进 ' + t);
      ok(ui.tab === t && !ui.moreOpen, t + ' 页已切换且更多面板收起');
      junk(t); overflow(t);
    });
    cs('#tabbar [data-tab="today"]', '回今日');
    junk('收尾');
  });

  if (ERRS.length) { FAILS.push('运行期错误 ' + ERRS.length + ' 条：' + ERRS.slice(0, 5).join(' | ')); FAIL += ERRS.length; }
  document.title = 'RESULT:' + JSON.stringify({
    pass: PASS, fail: FAIL, fails: FAILS.slice(0, 40), errs: ERRS.slice(0, 10), info: INFO,
  });
})();
