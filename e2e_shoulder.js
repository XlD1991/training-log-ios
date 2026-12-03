/* 肩中束加量（计划 v4）E2E —— 由 ios/e2e_shoulder.py 注入 index.html 运行。
   重点验证老数据迁移：你手机上已有 27 个动作的计划，装新包后能否自动升级成 28 个、
   侧平举升到 4 组、周三补上 3 组，同时不覆盖用户自己改过的地方。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [], ERRS = [];
  window.addEventListener('error', function (e) { ERRS.push(String(e.message)); });
  function ok(c, m) { if (c) { PASS++; } else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function sec(n, fn) { try { fn(); } catch (e) { FAIL++; FAILS.push('【' + n + '】抛错：' + (e && e.message)); } }

  /* 造一份「v3 时代的老计划」：27 个动作、没有 wed-6、侧平举各 3 组 */
  function oldPlanEx() {
    return EX_PPL.filter(function (e) { return e.key !== 'wed-6'; }).map(function (e) {
      var c = clone(e);
      if (c.key === 'mon-5' || c.key === 'fri-3') {
        c.sets = 3; c.target = '3×12—20'; c.cue = '旧文案：与周五合计 6 组/周';
      }
      return c;
    });
  }
  function countByDay(ex, day) {
    return ex.filter(function (e) { return e.day === day; })
      .reduce(function (s, e) { return s + Number(e.sets || 0); }, 0);
  }
  function midDeltSets(ex) {
    return ex.filter(function (e) { return e.pattern === '肩外展'; })
      .reduce(function (s, e) { return s + Number(e.sets || 0); }, 0);
  }
  function boot(overrides, rev) {
    var st = {
      records: [],
      plans: { ppl: { days: DAYS_PPL, ex: oldPlanEx() }, five: { days: DAYS_FIVE, ex: clone(EX_FIVE) } },
      planOrderRev: rev === undefined ? 3 : rev,
      overrides: overrides || {},
      slotModes: {},
    };
    return normalizeState(st);
  }

  /* ============ 1 老计划升级 ============ */
  sec('1 升级到 v4', function () {
    var st = boot();
    var ppl = st.plans.ppl.ex;
    eq(st.planOrderRev, 4, '计划修订号升到 4');
    eq(ppl.length, 28, '动作数 27 → 28');
    var w6 = ppl.filter(function (e) { return e.key === 'wed-6'; })[0];
    ok(!!w6, '补上 wed-6 哑铃侧平举');
    ok(w6 && w6.day === 'wed', 'wed-6 挂在周三');
    ok(w6 && w6.pattern === '肩外展', 'wed-6 是肩外展模式');
    eq(w6 && w6.sets, 3, 'wed-6 默认 3 组');
    var m5 = ppl.filter(function (e) { return e.key === 'mon-5'; })[0];
    var f3 = ppl.filter(function (e) { return e.key === 'fri-3'; })[0];
    eq(m5.sets, 4, '周一侧平举 3 → 4 组');
    eq(f3.sets, 4, '周五侧平举 3 → 4 组');
    ok(m5.target === '4×12—20', '周一 target 文案同步为 4 组');
    ok(f3.target === '4×12—20', '周五 target 文案同步为 4 组');
    ok(m5.cue.indexOf('11 组') >= 0, '周一说明文字更新为周合计 11 组');
    ok(m5.cue.indexOf('6 组') < 0, '旧文案「6 组/周」已清除');
  });

  /* ============ 2 容量核对 ============ */
  sec('2 周容量', function () {
    var ppl = boot().plans.ppl.ex;
    eq(midDeltSets(ppl), 11, '中束周合计 11 组（4+3+4）');
    eq(ppl.filter(function (e) { return e.pattern === '肩外展'; }).length, 3, '中束每周练 3 次');
    eq(countByDay(ppl, 'mon'), 18, '周一 17 → 18 组');
    eq(countByDay(ppl, 'wed'), 18, '周三 15 → 18 组');
    eq(countByDay(ppl, 'fri'), 15, '周五 14 → 15 组');
    eq(countByDay(ppl, 'tue'), 16, '周二不受影响 16 组');
    eq(countByDay(ppl, 'sat'), 18, '周六不受影响 18 组');
    var total = ['mon', 'tue', 'wed', 'fri', 'sat'].reduce(function (s, d) { return s + countByDay(ppl, d); }, 0);
    eq(total, 85, '周总量 80 → 85 组');
  });

  /* ============ 3 尊重用户自定义 ============ */
  sec('3 不覆盖自定义', function () {
    var st = boot({ 'mon-5': { sets: 2 } });
    var m5 = st.plans.ppl.ex.filter(function (e) { return e.key === 'mon-5'; })[0];
    eq(m5.sets, 3, '用户自己设过组数 → 不强行改成 4');
    var f3 = st.plans.ppl.ex.filter(function (e) { return e.key === 'fri-3'; })[0];
    eq(f3.sets, 4, '没设过的周五仍然升级');
    var w6 = st.plans.ppl.ex.filter(function (e) { return e.key === 'wed-6'; })[0];
    ok(!!w6, '自定义用户也能拿到周三的侧平举');
  });

  /* ============ 4 幂等 ============ */
  sec('4 重复加载', function () {
    var once = boot();
    var twice = normalizeState({ records: [], plans: once.plans, planOrderRev: 4, overrides: {}, slotModes: {} });
    eq(twice.plans.ppl.ex.length, 28, '再次加载不会重复补 wed-6');
    eq(twice.plans.ppl.ex.filter(function (e) { return e.key === 'wed-6'; }).length, 1, 'wed-6 只有一份');
    eq(midDeltSets(twice.plans.ppl.ex), 11, '组数不会越改越多');
  });

  /* ============ 5 纯旧模板 / 五分化 ============ */
  sec('5 边界', function () {
    var v1keys = ['mon-1','mon-2','mon-3','mon-4','mon-5','tue-1','tue-2','tue-3','tue-4','tue-5',
                  'wed-1','wed-2','wed-3','wed-4','wed-5','fri-1','fri-2','fri-3','fri-4',
                  'sat-1','sat-2','sat-3','sat-4','sat-5'];
    var v1ex = EX_PPL.filter(function (e) { return v1keys.indexOf(e.key) >= 0; }).map(clone);
    var st = normalizeState({ records: [], plans: { ppl: { days: DAYS_PPL, ex: v1ex } }, planOrderRev: 0, overrides: {}, slotModes: {} });
    eq(st.plans.ppl.ex.length, 28, 'v1 纯模板整体升级到 28 个');
    eq(midDeltSets(st.plans.ppl.ex), 11, 'v1 升级后中束也是 11 组');
    var st2 = boot();
    eq(st2.plans.five.ex.length, 26, '五分化不受影响，仍 26 个动作');
    eq(st2.plans.five.ex.filter(function (e) { return e.key === 'wed-6'; }).length, 0, '五分化不会混入 PPL 的 key');
  });

  /* ============ 6 界面实际渲染 ============ */
  sec('6 周三页面', function () {
    state = boot(); applyMode('ppl'); save();
    ui.today = '2026-11-25'; ui.day = 'wed'; ui.offDay = false; ui.tab = 'today'; ui.ssRelayDismiss = '';
    blockCache = {}; render();
    var cards = qa('#app .card[data-ex]');
    eq(cards.length, 6, '周三显示 6 个动作卡片');
    ok(!!q('#app .card[data-ex="wed-6"]'), 'wed-6 卡片存在');
    ok(q('#app .card[data-ex="wed-6"]').textContent.indexOf('哑铃侧平举') >= 0, 'wed-6 显示哑铃侧平举');
    ok(/\/\s*18\s*组/.test(q('#app').textContent), '周三进度显示 / 18 组');
    var t = q('#app').textContent;
    ['undefined', 'NaN', '[object Object]'].forEach(function (bad) {
      ok(t.indexOf(bad) < 0, '页面无脏值「' + bad + '」');
    });
    /* 周一也应是 4 组侧平举 */
    ui.today = '2026-11-23'; ui.day = 'mon'; blockCache = {}; render();
    var rows = qa('#app .card[data-ex="mon-5"] .setrow');
    eq(rows.length, 4, '周一侧平举渲染 4 个组行');
  });

  /* ============ 7 第 3 周加组不加孤立动作 ============ */
  sec('7 周期加组', function () {
    state = boot(); applyMode('ppl'); save();
    var comp = compoundListOfDay('2026-11-25');   /* 周三 */
    ok(comp.every(function (e) { return e.key !== 'wed-6'; }), 'wed-6 不算复合动作，第 3 周不加组');
    ok(comp.length >= 2, '周三仍有两个复合动作可加组（实际 ' + comp.length + ' 个）');
    /* 轮换不锁死侧平举：第 5 周起会换器械但组数不变 */
    var ppl = state.plans.ppl.ex;
    ok(!(typeof ROT_LOCK !== 'undefined' && ROT_LOCK.indexOf('哑铃侧平举') >= 0), '侧平举不在锁定名单，可参与轮换');
  });

  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS, errs: ERRS });
})();
