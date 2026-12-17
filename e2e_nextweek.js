/* 下周安排预览 E2E（真实浏览器 · 真点击）
   由 ios/e2e_nextweek.py 注入运行，结果写进 document.title。

   这件功能的风险不在「能不能弹出窗口」，而在「算得对不对」：
   ① 下周的周期位置不能用 blockInfo（它遇到本周无记录会回退一周，套到下周少算一格）；
   ② 下周的组数不能用 setCount（内部 blockAddFor / deloadActive 同样走 blockInfo）；
   ③ 预览必须只读，不能写 state、不能改计划、不能动备份。
   所以断言以「具体数字」和「state 未被写入」为主，不只看元素在不在。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [];
  function ok(c, m) { if (c) PASS++; else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function click(el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
  function txt(el) { return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function num(s) { var m = String(s).match(/\d+/); return m ? Number(m[0]) : NaN; }
  function padded(ds) { var p = ds.split('-'); return Number(p[1]) + '/' + p[2]; }
  var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  /* 夹具：本周与上一周各有一次记录 —— 于是「下周」是周期第 3 周（峰值） */
  function seedWeeks(backWeeks) {
    var wsNow = weekStartOf(ui.today);
    var recs = [];
    for (var i = 0; i < backWeeks; i++) {
      recs.push({ date: shiftDay(wsNow, -7 * i + 1), exKey: 'mon-1', set: 1, weight: 60, reps: 8, day: 'mon' });
    }
    state.records = recs;
    state.supersets = {}; state.overrides = {};
    blockCache = {}; rotCache = {};
  }

  try {
    ui.tab = 'today'; ui.day = 'mon'; ui.reviewDate = ''; ui.offDay = false;
    seedWeeks(2);
    render();

    var wsNow = weekStartOf(ui.today);
    var nextMon = shiftDay(wsNow, 7);

    /* ---- 1. 今日页有入口，且先给出摘要 ---- */
    var bar = q('.nw-bar');
    ok(!!bar, '今日页出现「下周」入口');
    ok(txt(bar).indexOf('预览下周训练安排') >= 0, '入口主标题正确');
    ok(txt(bar).indexOf('周期第 3 周') >= 0, '入口摘要标出周期第 3 周（实际：' + txt(bar) + '）');
    ok(txt(bar).indexOf('95 组') >= 0, '入口摘要标出 95 组（实际：' + txt(bar) + '）');
    ok(txt(bar).indexOf(padded(nextMon).split('/')[0] + '/') >= 0, '入口摘要标出下周日期范围');

    /* ---- 2. 打开弹层：七天、标题、周期说明 ---- */
    click(bar);
    ok(!q('#modal').classList.contains('hidden'), '弹层已打开');
    eq(txt(q('#modal .modal-head b')), '下周训练安排', '弹层标题');
    eq(qa('#modal .nw-day').length, 7, '弹层列出 7 天');
    ok(txt(q('#modal .nw-sum')).indexOf('周期第 3 / ' + BLOCK_WEEKS + ' 周') >= 0,
      '周期位置 = 第 3 周（实际：' + txt(q('#modal .nw-sum')) + '）');
    ok(txt(q('#modal .nw-sum')).indexOf('两个复合动作各 +1 组') >= 0, '峰值周说明「前两个复合动作各 +1 组」');

    /* ---- 3. 日期与星期正确：下周一到下周日 ---- */
    var wds = qa('#modal .nw-wd');
    eq(wds.length, 7, '每天都有星期与日期');
    eq(txt(wds[0]).replace(/\s/g, ''), WD[new Date(nextMon + 'T00:00:00').getDay()] + padded(nextMon), '第一天 = 下周一');
    eq(txt(wds[6]).replace(/\s/g, ''), WD[new Date(shiftDay(nextMon, 6) + 'T00:00:00').getDay()] + padded(shiftDay(nextMon, 6)), '最后一天 = 下周日');
    ok(u8eq(shiftDay(nextMon, 1), shiftDay(wsNow, 8)), '预览的首日确实比本周一晚 7 天');

    /* ---- 4. 总组数 = 模板 85 + 5 个训练日 × 2 组 ---- */
    var dayRows = qa('#modal .nw-day');
    var sum = 0, strengthDays = 0, restDays = 0;
    dayRows.forEach(function (r) {
      if (r.classList.contains('nw-rest')) { restDays++; return; }
      strengthDays++;
      sum += num(txt(q('.nw-tag b', r)));
    });
    eq(strengthDays, 5, '5 个训练日');
    eq(restDays, 2, '2 个休息日');
    eq(sum, 95, '7 天组数合计 = 95（85 模板 + 10 加组）');
    ok(txt(q('#modal .nw-sum')).indexOf('共 95 组') >= 0, '摘要里的总组数与列表一致');

    /* ---- 5. 休息日换成有氧，不显示力量组数 ---- */
    var restRow = dayRows.filter(function (r) { return r.classList.contains('nw-rest'); })[0];
    ok(!!restRow, '找到休息日行');
    ok(txt(restRow).indexOf('休息') >= 0, '休息日标题写「休息」');
    ok(txt(restRow).indexOf('分钟') >= 0, '休息日列出有氧时长（实际：' + txt(restRow) + '）');
    ok(txt(q('.nw-tag b', restRow)).indexOf('段有氧') >= 0, '休息日右侧标的是「段有氧」而不是组数');

    /* ---- 6. 加组只落在当天前两个复合动作上（抽查周一） ---- */
    var monRow = dayRows[0];
    var monItems = qa('.nw-ex', monRow);
    var monSets = monItems.map(function (i) { return num(txt(q('.nw-s', i))); });
    var monSum = monSets.reduce(function (a, b) { return a + b; }, 0);
    var monBase = EX.filter(function (e) { return e.day === 'mon'; }).reduce(function (a, e) { return a + e.sets; }, 0);
    eq(monSum, monBase + 2, '周一比模板多 2 组（前两个复合动作各 +1）');
    eq(monSets.length, EX.filter(function (e) { return e.day === 'mon'; }).length, '周一动作条数与模板一致');

    /* ---- 7. 弹层关闭 ---- */
    click(q('#modal .modal-x'));
    ok(q('#modal').classList.contains('hidden'), '点 ✕ 可关闭');

    /* ---- 8. 只读：打开/关闭不会写 state ---- */
    var before = JSON.stringify(state);
    var keysBefore = Object.keys(state).sort().join(',');
    click(q('.nw-bar'));
    click(q('#modal .modal-x'));
    eq(JSON.stringify(state), before, '预览前后 state 完全一致');
    eq(Object.keys(state).sort().join(','), keysBefore, '没有为预览新增 state 字段');
    ok(Object.keys(state).indexOf('nextWeek') < 0, 'state 里没有出现 nextWeek 之类的缓存字段');

    /* ---- 9. 与「正在看哪天」无关 ---- */
    click(q('.nw-bar'));
    var totalFri = txt(q('#modal .nw-sum'));
    click(q('#modal .modal-x'));
    ui.day = 'fri'; render();
    click(q('.nw-bar'));
    eq(txt(q('#modal .nw-sum')), totalFri, '切换查看日不影响下周预览');
    click(q('#modal .modal-x'));
    ui.day = 'mon'; render();

    /* ---- 10. 减量周投影：连练 3 周后，下周是第 4 周 ---- */
    seedWeeks(3); render();
    click(q('.nw-bar'));
    var sumTxt = txt(q('#modal .nw-sum'));
    ok(sumTxt.indexOf('周期第 4 / ' + BLOCK_WEEKS + ' 周') >= 0, '第 4 周识别为减量周（实际：' + sumTxt + '）');
    ok(sumTxt.indexOf('×0.7') >= 0, '说明里点明已按 ×0.7 折算');
    var deloadTotal = qa('#modal .nw-day:not(.nw-rest)').reduce(function (a, r) { return a + num(txt(q('.nw-tag b', r))); }, 0);
    ok(deloadTotal > 0 && deloadTotal < 85, '减量周总组数低于模板 85（实际 ' + deloadTotal + '）');
    ok(txt(q('.nw-bar')).indexOf('减量') >= 0, '入口摘要也会提示「减量」');
    click(q('#modal .modal-x'));

    /* ---- 11. 器械轮换在第 2 个周期开始生效，预览要显示真实器械 ---- */
    seedWeeks(5); render();          // 首条记录 5 周前 → 下周进入第 2 个 4 周周期
    click(q('.nw-bar'));
    var rotatedEx = null;
    EX.forEach(function (e) {
      if (!rotatedEx && rotationGearFor(e, nextMon)) rotatedEx = e;
    });
    ok(!!rotatedEx, '下周确实存在被周期轮换的动作');
    var rg = rotatedEx ? rotationGearFor(rotatedEx, nextMon) : null;
    ok(!!rg && rg.name !== rotatedEx.name, '轮换目标是同类里的另一台器械（' + (rg && rg.name) + '）');
    ok(qa('#modal .nw-rot').length > 0, '弹层里出现「换」标（实际 ' + qa('#modal .nw-rot').length + ' 个）');
    ok(rg && txt(q('#modal')).indexOf(rg.name) >= 0, '被换上的器械名出现在预览里');
    ok(txt(q('#modal .nw-note')).indexOf('主项') >= 0, '底部说明提到主项固定不换');
    click(q('#modal .modal-x'));

    /* ---- 12. 没有任何记录时也不崩，只按模板排 ---- */
    state.records = []; blockCache = {}; rotCache = {}; render();
    click(q('.nw-bar'));
    ok(!q('#modal').classList.contains('hidden'), '无记录时弹层仍能打开');
    ok(txt(q('#modal .nw-sum')).indexOf('周期位置待定') >= 0, '无记录时明确标注周期位置待定');
    eq(qa('#modal .nw-day').length, 7, '无记录时仍列出 7 天');
    eq(qa('#modal .nw-day:not(.nw-rest)').reduce(function (a, r) { return a + num(txt(q('.nw-tag b', r))); }, 0),
      85, '无记录时按模板 85 组排');
    click(q('#modal .modal-x'));

    /* ---- 13. 规则页同样有入口 ---- */
    seedWeeks(2); ui.tab = 'rules'; render();
    ok(!!q('.nw-bar'), '规则页「周计划总览」下方也有入口');
    ui.tab = 'today'; render();

    /* ---- 14. 无横向溢出（runner 已按 390px 宽注入） ---- */
    click(q('.nw-bar'));
    var panel = q('#modal .modal-panel');
    var pr = panel.getBoundingClientRect();
    var over = qa('#modal .modal-panel *').filter(function (el) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.right > pr.right + 1;
    }).map(function (el) { return el.className || el.tagName; });
    eq(over.slice(0, 4).join('|'), '', '弹层内没有元素超出右边界');
    /* 底部导航是 fixed 定位、按真实视口铺满，会污染 documentElement.scrollWidth；
       量正文（body）与弹层自身才是这次改动该负责的范围。 */
    eq(document.body.scrollWidth <= 390, true, '正文没有横向滚动（实际 ' + document.body.scrollWidth + '）');
    ok(panel.scrollWidth <= panel.clientWidth + 1,
      '弹层内部不横向滚动（' + panel.scrollWidth + ' / ' + panel.clientWidth + '）');
    click(q('#modal .modal-x'));

  } catch (e) {
    FAIL++; FAILS.push('脚本抛错：' + (e && e.message));
  }

  function u8eq(a, b) { return a === b; }
  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS });
})();
