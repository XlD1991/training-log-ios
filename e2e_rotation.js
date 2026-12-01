/* 器械周期轮换 E2E（真实浏览器环境）
   由 ios/e2e_rotation.py 注入运行，结果写进 document.title。

   覆盖：默认开启 / 第一个周期用模板 / 第 5 周起辅助动作换 / 主项锁定不动 /
        轮换后同 pattern 且 gearId 有值 / 关开关回到模板 /
        「换一个」连续点换到不同器械 / 不同器械的历史重量互不串。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [];
  function ok(c, m) { if (c) PASS++; else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }

  function fmt(d) {
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  /* 从 2026-09-07（周一）开始铺 n 周历史，每周一条记录，作为周期零点 */
  function seedWeeks(n) {
    state.records = [];
    var base = new Date('2026-09-07T00:00:00');
    for (var i = 0; i < n; i++) {
      var d = new Date(base.getTime() + i * 7 * 86400000);
      state.records.push({
        date: fmt(d), day: 'mon', exKey: 'mon-1', exName: '杠铃平板卧推',
        setIndex: 1, weight: 60, reps: 8, rir: 2, gearId: '', ts: Date.now(),
      });
    }
  }
  function reset() {
    state.overrides = {};
    state.settings = Object.assign({}, state.settings || {}, { rotation: true });
    rotCache = {}; rotAltsCache = {}; blockCache = {};
  }

  try {
    /* ---- 1. 默认开启 ---- */
    reset();
    seedWeeks(12);
    ok(rotationOn() === true, '默认开启周期轮换');

    /* ---- 2. 第一个周期（前 4 周）仍用模板 ---- */
    rotCache = {};
    eq(rotationCycleIndex('2026-09-07'), 0, '首周是第 1 个周期');
    eq(rotationCycleIndex('2026-09-28'), 0, '第 4 周仍属第 1 个周期');
    eq(rotationCycleIndex('2026-10-05'), 1, '第 5 周进入第 2 个周期');
    var e0 = effEx(findEx('mon-3'), '2026-09-28');
    eq(e0.name, '坐姿推胸', '第 1 个周期辅助动作保持模板');
    ok(!e0.gearId, '第 1 个周期不写 gearId');

    /* ---- 3. 第 5 周起辅助动作换成同类器械 ---- */
    rotCache = {};
    var e1 = effEx(findEx('mon-3'), '2026-10-05');
    ok(e1.name !== '坐姿推胸', '第 2 个周期辅助动作已轮换（当前 ' + e1.name + '）');
    eq(e1.pattern, '水平推', '轮换后动作模式不变（仍是水平推）');
    ok(!!e1.gearId, '轮换后带 gearId，记录能按器械隔离');
    eq(e1.rotated, true, '标记为周期轮换');
    eq(e1.baseName, '坐姿推胸', '保留原动作名用于提示');

    /* ---- 4. 主项锁定 ---- */
    var mains = [['mon-1', '杠铃平板卧推'], ['tue-1', '杠铃俯身划船'], ['wed-1', '杠铃深蹲'], ['sat-1', '倒蹬'], ['fri-1', '塔式推胸']];
    mains.forEach(function (p) {
      var ex = effEx(findEx(p[0]), '2026-10-05');
      eq(ex.name, p[1], '主项不轮换：' + p[1]);
      ok(!ex.gearId, '主项不写 gearId：' + p[1]);
    });

    /* ---- 5. 同一天不会选到锁定的主项 ---- */
    var e2 = effEx(findEx('wed-2'), '2026-10-05');
    ok(ROT_LOCK.indexOf(e2.name) < 0, '辅助位不会轮换到主项（当前 ' + e2.name + '）');

    /* ---- 6. 一段时间内稳定，不会每次刷新都变 ---- */
    rotCache = {};
    var a = effEx(findEx('mon-3'), '2026-10-06').name;
    rotCache = {};
    var b = effEx(findEx('mon-3'), '2026-10-08').name;
    eq(a, b, '同一周内多次读取结果一致（不跳变）');

    /* ---- 7. 关掉开关回到模板 ---- */
    state.settings.rotation = false; rotCache = {};
    var off = effEx(findEx('mon-3'), '2026-10-05');
    eq(off.name, '坐姿推胸', '关闭轮换后回到模板动作');
    ok(!off.gearId, '关闭后不带 gearId');
    state.settings.rotation = true; rotCache = {};

    /* ---- 8. 手动改过的动作优先，不再自动轮换 ---- */
    state.overrides['mon-3'] = { name: '手工动作', kind: '固定器械', gearId: 'manual-1' };
    var mo = effEx(findEx('mon-3'), '2026-10-05');
    eq(mo.name, '手工动作', '手动自定义优先于周期轮换');
    delete state.overrides['mon-3']; rotCache = {};

    /* ---- 9. 「换一个」连续点要换到不同器械（旧 bug 是永远第一台） ---- */
    reset(); seedWeeks(12); rotCache = {};
    var s0 = effEx(findEx('mon-3'), '2026-10-05');
    var altList = nextSwapCandidates(s0);
    ok(altList.length > 1, '同类候选不止一台（' + altList.length + ' 台）');
    swapRandom('mon-3');
    var s1 = effEx(findEx('mon-3'), '2026-10-05');
    ok(s1.gearId && s1.gearId !== (s0.gearId || ''), '第一次点换到另一台');
    swapRandom('mon-3');
    var s2 = effEx(findEx('mon-3'), '2026-10-05');
    ok(s2.gearId && s2.gearId !== s1.gearId, '第二次点再换一台（不再原地不动）');
    delete state.overrides['mon-3']; rotCache = {};

    /* ---- 10. 不同器械的历史重量互不串 ---- */
    state.records = [
      { date: '2026-09-07', exKey: 'mon-3', setIndex: 1, weight: 50, reps: 10, gearId: 'g10' },
      { date: '2026-09-14', exKey: 'mon-3', setIndex: 1, weight: 30, reps: 12, gearId: 'g99' },
    ];
    var l1 = lastSessionFor('mon-3', '2026-10-05', 'g10');
    var l2 = lastSessionFor('mon-3', '2026-10-05', 'g99');
    eq(l1.sets[0].weight, 50, '器械 A 只取到自己的历史重量');
    eq(l2.sets[0].weight, 30, '器械 B 只取到自己的历史重量');
    var l3 = lastSessionFor('mon-3', '2026-10-05', 'g-new');
    eq(l3, null, '全新器械没有历史，不拿别人的数字');
    var l4 = lastSessionFor('mon-3', '2026-10-05');
    ok(!l4 || l4.sets.length <= 1, '不传 gearId 时按当前器械过滤，不会把两台器械的组混在一起');

    /* ---- 11. 没有历史时不轮换（避免空账号一上手就被换掉） ---- */
    state.records = []; rotCache = {};
    var e3 = effEx(findEx('mon-3'), '2026-10-05');
    eq(e3.name, '坐姿推胸', '没有训练历史时保持模板');
  } catch (e) {
    FAIL++; FAILS.push('脚本抛错：' + (e && e.message));
  }

  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS });
})();
