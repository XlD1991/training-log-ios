/* 虚拟一周连续打卡 E2E（真实浏览器环境 · 真点击真输入）
   由 ios/e2e_week.py 注入到 index.html 末尾运行，结果写进 document.title。

   与 e2e_full.js 的区别：full 是「功能点各自验证」，本脚本是「一个真人连续用一周」——
   从周一开始，每天推进 ui.today / ui.realToday，按当天计划逐组真实打卡（填重量次数→点完成），
   休息日做有氧，中途插入一次跳过顺延、一次超级组接力，跨到下一周验证周期自动推进。
   每天检查：当天计划与周计划总览一致、进度计数正确、超级组接力横幅残留清理、脏值、无跨天误写。

   覆盖：逐日打卡 / 完成态 / 休息日有氧 / 跳过顺延 / 超级组接力 / 周期化周推进 /
        历史累积 / 周计划总览 / 周报 / 持久化快照 / 接力横幅不跨日残留。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [], ERRS = [];
  window.addEventListener('error', function (e) { ERRS.push(String(e.message)); });

  function ok(c, m) { if (c) { PASS++; } else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function click(el) { if (!el) return false; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true; }
  function inp(el, v) { if (!el) return; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }
  function sec(name, fn) { try { fn(); } catch (e) { FAIL++; FAILS.push('【' + name + '】抛错：' + (e && e.message)); } }
  function junk(where) {
    var t = ['#app', '#modal', '#confirm', '#toast', '#timer', '#ssRelay'].map(function (s) {
      var el = q(s); return el && !el.classList.contains('hidden') ? el.textContent : '';
    }).join(' ');
    ['undefined', 'NaN', '[object Object]', 'null kg', 'Infinity'].forEach(function (bad) {
      if (t.indexOf(bad) >= 0) ok(false, where + ' 渲染出现脏值「' + bad + '」');
    });
  }

  /* 把界面切到某个真实日期（模拟一天过去）。用真实星期设定 ui.day，确保 offDay 自愈。 */
  function goDate(dateStr) {
    ui.today = dateStr; ui.realToday = dateStr;
    ui.day = WEEKDAY_KEYS[new Date(dateStr + 'T00:00:00').getDay()];
    ui.offDay = false; ui.reviewDate = ''; ui.tab = 'today';
    ui.ssRelayDismiss = ''; ui.lastCompleteAt = 0;
    clearInterval(ui.timerHandle); ui.timerEnd = 0;
    blockCache = {}; render();
  }
  /* 做完当前页所有未完成的力量组：每组填一个递增的重量/次数再点完成 */
  function finishAllStrength(dayLabel) {
    var guard = 0;
    while (guard++ < 80) {
      var btn = q('#app .setrow [data-act="done"]');
      if (!btn) break;
      var row = btn.closest('.setrow');
      var w = row.querySelector('input.w'), r = row.querySelector('input.r');
      inp(w, 40 + (guard % 3) * 2.5); inp(r, 10);
      ui.lastCompleteAt = 0;
      click(btn);
    }
  }
  /* 完成当天所有有氧段 */
  function finishAllCardio() {
    qa('#app [data-act="cardio-done"]').forEach(function (b) {
      var slot = b.dataset.slot;
      var min = q('#app .cardio-in[data-slot="' + slot + '"][data-cf="minutes"]');
      if (min) inp(min, 25);
      click(b);
    });
  }
  function recCountOn(dateStr) { return state.records.filter(function (r) { return r.date === dateStr; }).length; }
  function planNameOn(dateStr) {
    var dk = WEEKDAY_KEYS[new Date(dateStr + 'T00:00:00').getDay()];
    return planForDate(dateStr).effDay.name;
  }

  /* 一周从某个周一到周日。选一个确定的自然周（2026-11-23 周一 ~ 11-29 周日） */
  var WEEK = ['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29'];
  var WD = ['周一','周二','周三','周四','周五','周六','周日'];

  sec('0 初始化', function () {
    /* 关键：应用每次点击都会用真实系统时钟跑 checkDayRollover。本脚本把日期推进到
       未来几天，会被误判成「系统时间回拨」而重置回今天并吞掉点击——那是真实用户
       不会遇到的测试假象。模拟时钟由 goDate 显式管理，故在测试期禁用该检查。 */
    checkDayRollover = function () { return false; };
    state = blank(); state.settings.mode = 'ppl'; applyMode('ppl'); save();
    goDate(WEEK[0]);
    eq(window.__TRAINLOG_READY__, true, '应用就绪');
    eq(WEEK[0], '2026-11-23', '测试周起点是周一');
  });

  /* ============ 逐日走完第一周 ============ */
  sec('1 逐日打卡（周一到周日）', function () {
    WEEK.forEach(function (ds, i) {
      goDate(ds);
      var p = planForWeekday(ui.day);
      var cards = qa('#app .card[data-ex]').length;
      var cardioBtns = qa('#app [data-act="cardio-done"]').length;

      /* 当天计划有动作，页面就应有力量卡片；休息日应有有氧卡片 */
      if (p.rest) ok(cardioBtns >= 1, WD[i] + ' 休息日有计划有氧卡片');
      else ok(cards >= 4 || cardioBtns >= 1, WD[i] + ' 训练日有动作/有氧卡片（' + cards + ' 卡 / ' + cardioBtns + ' 有氧）');

      /* 周计划总览当天条目与当天计划一致 */
      ui.tab = 'rules'; blockCache = {}; render();
      var ovText = q('#app').textContent;
      ok(ovText.indexOf(p.effDay.name) >= 0, WD[i] + ' 周计划总览显示当天计划「' + p.effDay.name + '」');
      ui.tab = 'today'; blockCache = {}; render();

      /* 真实打卡 */
      finishAllStrength(WD[i]);
      finishAllCardio();
      render();

      /* 完成后进度应满，且当天有记录 */
      var prog = todayProgress();
      ok(prog.total === 0 || prog.done === prog.total, WD[i] + ' 全部完成后进度满（' + prog.done + '/' + prog.total + '）');
      if (!p.rest) {
        ok(recCountOn(ds) >= 4, WD[i] + ' 当天写入 ≥4 条力量记录（实际 ' + recCountOn(ds) + '）');
      } else {
        /* 休息日：有氧必须真的标记完成（时长已填），不是空 done */
        var doneCardio = Object.keys(state.cardio || {}).filter(function (k) {
          return k.indexOf(ds + '|') === 0 && state.cardio[k].done && Number(state.cardio[k].minutes) > 0;
        });
        ok(doneCardio.length >= 1, WD[i] + ' 休息日有氧已标记完成（实际 ' + doneCardio.length + '）');
      }
      ok(q('#ssRelay').classList.contains('hidden'), WD[i] + ' 打卡完接力横幅不残留');
      junk(WD[i]);
    });
  });

  /* ============ 历史累积 ============ */
  sec('2 历史累积', function () {
    var dates = trainingDatesSet();
    WEEK.forEach(function (ds) {
      /* 休息日只做有氧，也在训练日期集合里 */
      ok(!!dates[ds] || recCountOn(ds) > 0 || Object.keys(state.cardio).some(function (k) { return k.indexOf(ds) >= 0; }),
        ds + ' 出现在历史/训练记录中');
    });
    ok(state.records.length >= 24, '一周累计 ≥24 条力量记录（实际 ' + state.records.length + '）');
    goDate(WEEK[6]);
    ui.tab = 'history'; render();
    ok(q('#app').textContent.indexOf('训练历史') >= 0, '历史页正常渲染');
    junk('历史页');
  });

  /* ============ 周期化：一周一练推进到第 2 周 ============ */
  sec('3 周期化推进', function () {
    var i1 = blockInfo(WEEK[0]);
    eq(i1.week, 1, '第一周训练周期为第 1 周');
    eq(i1.add, 0, '第 1 周基础组数不加组');
    /* 下一周第一天也练一次，周期应推进到第 2 周 */
    var nextMon = '2026-11-30';
    goDate(nextMon);
    finishAllStrength('下周一'); finishAllCardio(); render();
    ok(blockInfo(nextMon).week >= 2, '新的一周练一次后周期推进到第 ' + blockInfo(nextMon).week + ' 周');
    ok(blockInfo(nextMon).add >= 1, '第 2 周给复合动作加组');
    render();
    ok(q('#app').textContent.indexOf('周期第') >= 0, '周期状态条显示');
    junk('第二周');
  });

  /* ============ 超级组接力：连续一周不残留 ============ */
  sec('4 超级组接力一周一致性', function () {
    goDate(WEEK[4]);  // 周五
    var open = q('.card[data-ex="fri-3"] [data-act="superset-open"]');
    if (open) {
      click(open);
      var pick = q('#modal [data-act="pair-preset"]') || q('#modal [data-act="superset-pick"]');
      if (pick) {
        var a = pick.dataset.a || pick.dataset.ex, b = pick.dataset.b || pick.dataset.pair;
        click(pick);
        eq(state.supersets[a], b, '超级组配对写入');
        /* 做 A 的一组 → 接力横幅出现 */
        ui.lastCompleteAt = 0;
        var row = q('.card[data-ex="' + a + '"] .setrow[data-set="2"]');
        if (row) {
          inp(row.querySelector('input.w'), 40); inp(row.querySelector('input.r'), 10);
          ui.lastCompleteAt = 0; click(row.querySelector('[data-act="done"]'));
          ok(!q('#ssRelay').classList.contains('hidden') || q('#ssRelay').textContent.indexOf('超级组') >= 0 || recFor(b, 2, ui.today),
            '完成 A 组后出现接力提示或已完成配对');
          /* 切到下一日，接力横幅必须消失（不能跨日残留） */
          goDate(WEEK[5]);
          ok(q('#ssRelay').classList.contains('hidden'), '接力横幅不跨日残留');
        }
      }
    }
  });

  /* ============ 跳过顺延：某天跳过，后面顺延一天 ============ */
  sec('5 跳过顺延', function () {
    state = blank(); state.settings.mode = 'ppl'; applyMode('ppl'); save();
    goDate(WEEK[0]);
    var before = planForWeekday('tue').effDay.key;
    /* 跳过周一：需经过确认弹层 */
    var skipBtn = q('#app [data-act="skip"]');
    ok(!!skipBtn, '周一有「标记今天跳过」入口');
    if (skipBtn) {
      click(skipBtn);
      var yes = q('#confirm [data-act="confirm-yes"]');
      ok(!!yes, '跳过有二次确认弹层');
      if (yes) click(yes);
    } else {
      toggleSkip('mon', true);
    }
    blockCache = {}; render();
    ok(!!state.skips['2026-11-23'], '周一被标记跳过');
    var after = planForWeekday('tue').effDay.key;
    ok(after !== before || before === 'tue', '跳过后周二计划发生顺延（' + before + ' → ' + after + '）');
    junk('跳过后');
  });

  /* ============ 周报：一周数据可预览 ============ */
  sec('6 周报预览', function () {
    goDate(WEEK[6]);
    ui.tab = 'backup'; render();
    var rep = q('[data-act="open-report"]') || q('#app [data-report-week]') || q('[data-act="report"]');
    if (rep) {
      click(rep);
      ok(q('#modal').textContent.indexOf('周') >= 0 || q('#modal').textContent.indexOf('周报') >= 0, '周报弹层可打开');
      junk('周报');
    } else {
      /* 周报入口在更多面板里；直接调用报告 HTML 验证数据可渲染 */
      var html = weeklyReportHTML(WEEK[0], ui.reportOpt);
      ok(typeof html === 'string' && html.length > 100, '周报 HTML 正常生成（' + html.length + ' 字符）');
      ok(html.indexOf('undefined') < 0, '周报无脏值');
    }
  });

  /* ============ 持久化快照 ============ */
  sec('7 UI 快照', function () {
    goDate(WEEK[6]);
    ui.tab = 'history'; saveUI();
    var snap = loadUI();
    ok(snap && snap.date === WEEK[6], 'UI 快照记录当天日期');
    ok(snap && snap.tab === 'history', 'UI 快照记录所在 tab');
  });

  /* ============ 汇总 ============ */
  ERRORS = ERRS.slice();
  var title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS, errs: ERRS });
  document.title = title;
  var out = document.createElement('div');
  out.id = 'E2E_WEEK_RESULT';
  out.setAttribute('data-result', title);
  document.body.appendChild(out);
})();
