'use strict';
/* English Journey — 界面层。数据全部在 localStorage 单键内，无网络依赖。 */
const KEY = 'ej.v1';
const CORRUPT_KEY = 'ej.data.corrupt';
let RECOVERED = null;

const esc = s => (s == null ? '' : String(s)).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const N = v => (v == null || v === '' ? '' : v);
const pctf = v => (v == null ? '—' : Math.round(v * 100) + '%');
const f1 = v => (v == null ? '—' : (Math.round(v * 10) / 10) + '');
const WK = ['日', '一', '二', '三', '四', '五', '六'];

const LEVEL_L = ['', '1 基本听不懂', '2 只能听出部分单词', '3 能理解主题和部分内容', '4 能理解大部分对话', '5 能独立理解并复述'];
const LEVEL_R = ['', '1 基本无法理解', '2 只能理解零散句子', '3 能理解大意，细节模糊', '4 能理解主要事件和多数细节', '5 能独立理解全文和逻辑'];
const DIFF = ['入门分级材料', '中级分级材料', '简单原版新闻', '普通原版新闻'];
const SOURCES = ['LearnAndRecord', 'BBC', 'VOA', '其他'];
const EPISODES_HINT = '标题保持一致，同一集的多次收听会自动归在一起';

/* ── 状态 ── */
let state = load();
const ui = { tab: 'today', date: null, week: 1, recSub: 'list' };

function firstStart() {
  const t = EJ.todayStr();
  return EJ.isWeekend(t) ? EJ.addDays(EJ.mondayOf(t), 7) : EJ.mondayOf(t);
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return EJ.emptyState(firstStart()); }
  if (!raw) return EJ.emptyState(firstStart());
  try {
    return EJ.validate(JSON.parse(raw));
  } catch (e) {
    // 读坏了也不能静默清空：原始内容另存一份，界面上明说，等用户导出
    console.error(e);
    try {
      localStorage.setItem(CORRUPT_KEY, raw);
      RECOVERED = { bytes: raw.length, err: e.message };
    } catch (_) { RECOVERED = { bytes: raw.length, err: e.message, saveFailed: true }; }
    return EJ.emptyState(firstStart());
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    toast('保存失败：本地存储已满，先导出备份');
    return false;
  }
}
function clampDate(d) {
  const end = EJ.addDays(state.start, EJ.WEEKS * 7 - 1);
  if (!d) return EJ.todayStr();
  return d < state.start ? state.start : d > end ? end : d;
}

/* localStorage 在部分打开方式下会被拒绝（例如直接用文件打开），这时必须明说，否则记录会悄悄丢光 */
const STORAGE_OK = (() => {
  try { localStorage.setItem('ej.ping', '1'); localStorage.removeItem('ej.ping'); return true; }
  catch (e) { return false; }
})();
const NO_STORE = `<div class="card" style="box-shadow:none;border:1px solid var(--red)">
  <b style="color:var(--red)">这个打开方式无法保存数据</b>
  <div class="muted" style="margin-top:4px">浏览器拒绝了对本页的本地存储（常见于直接打开本地文件）。请用 https 地址打开后再「添加到主屏幕」，否则记录一关就没了。</div>
</div>`;

/* ── 输入控件 ── */
const TI = (k, v, ph) => `<input type="text" data-k="${k}" value="${esc(N(v))}" placeholder="${esc(ph || '')}">`;
const NI = (k, v, ph) => `<input type="number" inputmode="numeric" min="0" data-k="${k}" value="${esc(N(v))}" placeholder="${esc(ph || '')}">`;
const TA = (k, v, ph, rows) => `<textarea data-k="${k}" rows="${rows || 2}" placeholder="${esc(ph || '')}">${esc(N(v))}</textarea>`;
const CK = (k, v, label) => `<label class="chk"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}><span>${label}</span></label>`;
const SEL = (k, v, opts, num) => `<select data-k="${k}" ${num ? 'data-num="1"' : ''}>${opts.map(o =>
  `<option value="${esc(o)}" ${String(o) === String(N(v)) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
const FLD = (label, inner) => `<div class="fld"><label class="f">${label}</label>${inner}</div>`;
const lvlSel = (k, v, L) => `<select data-k="${k}" data-num="1"><option value="">未评</option>${L.slice(1).map((o, i) =>
  `<option value="${i + 1}" ${String(i + 1) === String(N(v)) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;

/* ── 渲染骨架 ── */
function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.nav === ui.tab));
  const v = ui.tab === 'today' ? viewToday()
    : ui.tab === 'report' ? viewReport()
      : ui.tab === 'records' ? viewRecords() : viewMe();
  document.getElementById('app').innerHTML = banners() + v;
  const strip = document.getElementById('wkstrip');
  if (strip) {
    const on = strip.querySelector('.on');
    if (on) {
      const a = on.getBoundingClientRect(), s = strip.getBoundingClientRect();
      if (a.left < s.left || a.right > s.right) strip.scrollLeft += a.left - s.left - 12;
    }
  }
}
function banners() {
  let h = '';
  if (RECOVERED) {
    h += `<div class="card" style="box-shadow:none;border:1px solid var(--amber)">
      <b style="color:var(--amber)">上次的数据读不出来，但没丢</b>
      <div class="muted" style="margin-top:4px">原始内容（${RECOVERED.bytes} 字节）已另存为 <code>${CORRUPT_KEY}</code>${RECOVERED.saveFailed ? '，但这次写入也失败了，请立刻导出' : ''}。原因：${esc(RECOVERED.err)}。请先导出备份，再继续录入。</div>
      <button class="gho" style="margin-top:9px" data-act="export-corrupt">导出这份原始数据</button>
    </div>`;
  }
  if (!STORAGE_OK) h += NO_STORE;
  return h;
}
function go(tab) { ui.tab = tab; render(); window.scrollTo(0, 0); }

let toastT;
function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ── 今日 ── */
function dayHasRecord(d) {
  const v = state.vocab[d], g = state.grammar[d];
  return !!((v && (EJ.num(v.doneReview) || EJ.num(v.doneNew) || EJ.num(v.sample))) ||
    (g && EJ.num(g.sentences) > 0) ||
    state.listening.some(r => r.date === d) || state.reading.some(r => r.date === d));
}
function weekProgress(week) {
  const acc = { vocab: [0, 0], listening: [0, 0], reading: [0, 0], grammar: [0, 0] };
  EJ.weekDates(state.start, week).filter(d => !EJ.isWeekend(d)).forEach(d => {
    const t = EJ.tasks(state, d);
    t.morning.concat(t.evening).forEach(x => { acc[x.mod][1]++; if (x.done) acc[x.mod][0]++; });
  });
  return acc;
}
const MODS = [['vocab', '词汇'], ['listening', '听力'], ['reading', '阅读'], ['grammar', '语法']];

function taskListHTML(t) {
  const list = t.morning.concat(t.evening);
  if (!list.length) return '<div class="empty">这一天不在 8 周计划内。</div>';
  const row = x => `<button class="task ${x.done ? 'done' : ''}" data-act="jump" data-mod="${x.mod}">
    <span class="dot">✓</span>
    <span class="nm">${esc(x.name)}${x.tag ? ' <span class="pill n" style="font-size:10px">' + x.tag + '</span>' : ''}</span>
    <span class="tm">${esc(x.time || '')}</span></button>`;
  const half = (arr, title) => arr.length
    ? `<div class="muted" style="margin:12px 0 2px;font-weight:650">${title}</div>` + arr.map(row).join('')
    : '';
  return (t.weekend ? '<div class="empty" style="margin-bottom:4px">周末轻量学习，可自主选择完成，不计入工作日完成率。</div>' : '') +
    half(t.morning, '早晨') + half(t.evening, '晚上');
}

/* 今日完成度为主，本周进度压成格底小字——两个网格合一 */
function progHTML(d) {
  const p = EJ.progress(state, d);
  const w = EJ.weekOf(d, state.start);
  const wk = w ? weekProgress(w) : null;
  return MODS.map(([m, name]) => {
    const v = p[m];
    const q = v == null ? 0 : Math.round(v * 100);
    const ws = wk ? `${wk[m][0]}/${wk[m][1]}` : '—';
    return `<div class="mod mod-${m}"><span class="mname">${name}</span><b>${v == null ? '—' : q + '%'}</b>
      <div class="bar"><i style="width:${q}%"></i></div><em>本周 ${ws} 项</em></div>`;
  }).join('');
}

function viewToday() {
  const d = ui.date || (ui.date = clampDate(EJ.todayStr()));
  const w = EJ.weekOf(d, state.start);
  const left = Math.max(0, EJ.WEEKS * 7 - Math.round((EJ.parse(d) - EJ.parse(state.start)) / 864e5));
  const t = EJ.tasks(state, d);
  const dt = EJ.parse(d);

  return `
  <header class="dayhead">
    <button class="navbtn" data-act="dprev" aria-label="前一天">‹</button>
    <div class="daytitle">
      <h1>${dt.getMonth() + 1} 月 ${dt.getDate()} 日 · 周${WK[dt.getDay()]}</h1>
      <div class="sub">${w ? `第 ${w} 周 / 共 ${EJ.WEEKS} 周 · 还有 ${left} 天` : '这一天不在 8 周计划内'}</div>
      <input type="date" class="datepick" data-act="dset" value="${d}" min="${state.start}" max="${EJ.addDays(state.start, 55)}" aria-label="选择日期">
    </div>
    <button class="navbtn" data-act="dnext" aria-label="后一天">›</button>
  </header>

  <div class="card">
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      <h2 style="margin:0">今日完成度</h2>
      <span class="pill ${dayHasRecord(d) ? 'g' : 'n'}">${dayHasRecord(d) ? '本日已记录' : '本日暂无记录'}</span>
    </div>
    <div class="mods" id="live-prog">${progHTML(d)}</div>
    <div class="muted" style="margin-top:10px">按实际记录自动计算，不单独打卡。</div>
  </div>

  <div class="card">
    <h2>今日任务</h2>
    <div id="live-tasks">${taskListHTML(t)}</div>
    <div class="muted" style="margin-top:10px">点任意一条，跳到对应的记录卡片。</div>
  </div>

  ${vocabCard(d, w)}
  ${listeningCard(d)}
  ${readingCard(d)}
  ${grammarCard(d, w)}
  ${d === EJ.todayStr() ? '' : `<div class="muted" style="text-align:center;margin:4px 0 8px">正在补录 ${d}</div>`}
  <div style="height:8px"></div>`;
}

function vocabCard(d, w) {
  const v = state.vocab[d] || {};
  const target = w ? EJ.newWordTarget(state, w) : 15;
  return `<div class="card" id="rec-vocab" data-type="vocab" data-date="${d}">
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <h2 class="mhead mod-vocab" style="margin:0">词汇</h2><span class="pill">今日新增目标 ${target}</span>
    </div>
    <div class="grid2">
      ${FLD('计划复习', NI('planReview', v.planReview, '40'))}
      ${FLD('实际复习', NI('doneReview', v.doneReview, '40'))}
      ${FLD('计划新增', NI('planNew', v.planNew, String(target)))}
      ${FLD('实际新增', NI('doneNew', v.doneNew, String(target)))}
      ${FLD('抽查词数', NI('sample', v.sample, '10'))}
      ${FLD('正确回忆', NI('correct', v.correct, '8'))}
    </div>
    ${CK('backlog', v.backlog, '今天出现复习积压')}
    ${FLD('备注', TA('note', v.note, '例如：第 4 天开始有积压', 2))}
    <div class="muted">只记录「不背单词」里实际发生了什么，不做复习调度。</div>
  </div>`;
}

function listeningCard(d) {
  const rs = state.listening.filter(r => r.date === d);
  const titles = EJ.uniq(state.listening.map(r => r.title));
  return `<div class="card" id="rec-listening">
    <div class="row" style="justify-content:space-between;margin-bottom:4px">
      <h2 class="mhead mod-listening" style="margin:0">听力</h2>
      <button class="gho" style="width:auto;padding:7px 12px;font-size:13px" data-act="add" data-kind="listening">+ 一条</button>
    </div>
    <datalist id="ep-titles">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    ${rs.length ? rs.map(r => listeningForm(r, titles)).join('') : '<div class="empty">还没有听力记录。</div>'}
  </div>`;
}

function listeningForm(r, titles) {
  return `<div class="recform" data-type="listening" data-id="${r.id}">
    <div class="grid2">
      ${FLD('类型', SEL('kind', r.kind || 'podcast', ['podcast', 'news']))}
      ${FLD('节目名称', TI('show', r.show, 'All Ears English'))}
    </div>
    ${FLD('集数或标题', `<input type="text" list="ep-titles" data-k="title" value="${esc(N(r.title))}" placeholder="Episode …">`)}
    ${FLD('本次时长（分钟）', NI('minutes', r.minutes, '15'))}
    ${FLD('理解程度（1 基本听不懂 → 5 能独立理解并复述）', lvlSel('level', r.level, LEVEL_L))}
    ${CK('blind', r.blind, '本次是首次盲听')}
    ${CK('script', r.script, '使用了文字稿')}
    ${FLD('听不懂的主要原因', TI('hardest', r.hardest, '连读 / 语速 / 生词'))}
    ${FLD('学到的 3 个表达（换行分隔）', TA('expressions', r.expressions, 'hit it off', 3))}
    ${CK('canRetell', r.canRetell, '能复述主要内容')}
    ${FLD('备注', TI('note', r.note, ''))}
    <button class="del" data-act="del" data-type="listening" data-id="${r.id}">删除这条</button>
  </div>`;
}

function readingCard(d) {
  const rs = state.reading.filter(r => r.date === d);
  const titles = EJ.uniq(state.reading.map(r => r.title));
  return `<div class="card" id="rec-reading">
    <div class="row" style="justify-content:space-between;margin-bottom:4px">
      <h2 class="mhead mod-reading" style="margin:0">阅读</h2>
      <button class="gho" style="width:auto;padding:7px 12px;font-size:13px" data-act="add" data-kind="reading">+ 一条</button>
    </div>
    <datalist id="ar-titles">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    ${rs.length ? rs.map(r => readingForm(r)).join('') : '<div class="empty">还没有阅读记录。</div>'}
  </div>`;
}

function readingForm(r) {
  return `<div class="recform" data-type="reading" data-id="${r.id}">
    ${FLD('文章标题', `<input type="text" list="ar-titles" data-k="title" value="${esc(N(r.title))}" placeholder="与已读文章同名会自动合并统计">`)}
    <div class="grid2">
      ${FLD('来源', SEL('source', r.source, SOURCES))}
      ${FLD('难度', SEL('difficulty', r.difficulty, DIFF))}
    </div>
    ${FLD('原文链接', TI('url', r.url, 'https://'))}
    <div class="grid2">
      ${FLD('文章词数', NI('words', r.words, '420'))}
      ${FLD('实际阅读时长（分钟）', NI('minutes', r.minutes, '24'))}
      ${FLD('陌生词数量', NI('unknown', r.unknown, '18'))}
      ${FLD('实际查词次数', NI('lookups', r.lookups, '12'))}
    </div>
    ${CK('translation', r.translation, '使用了中文翻译')}
    ${CK('intensive', r.intensive, '完成精读')}
    ${FLD('理解程度（1 基本无法理解 → 5 能独立理解全文和逻辑）', lvlSel('level', r.level, LEVEL_R))}
    ${FLD('文章主旨（一句话）', TI('mainIdea', r.mainIdea, ''))}
    ${FLD('三个关键事实（换行分隔）', TA('facts', r.facts, '1. …', 3))}
    ${FLD('值得记忆的表达', TA('expressions', r.expressions, '换行分隔', 2))}
    ${FLD('本篇主要困难', TI('hardest', r.hardest, '') )}
    <button class="del" data-act="del" data-type="reading" data-id="${r.id}">删除这条</button>
  </div>`;
}

function grammarCard(d, w) {
  const g = state.grammar[d] || {};
  const topic = w ? EJ.GTOPICS[w - 1] : '';
  return `<div class="card" id="rec-grammar" data-type="grammar" data-date="${d}">
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <h2 class="mhead mod-grammar" style="margin:0">语法</h2>${topic ? `<span class="pill">本周：${esc(topic)}</span>` : ''}
    </div>
    ${FLD('学习主题', TI('topic', g.topic || topic, topic))}
    <div class="grid2">
      ${FLD('分析句子数', NI('sentences', g.sentences, '2'))}
      ${FLD('主干正确句数', NI('trunkCorrect', g.trunkCorrect, '2'))}
    </div>
    ${CK('clausesOk', g.clausesOk, '识别出从句和修饰成分')}
    ${FLD('典型错误或疑问', TA('note', g.note, '', 2))}
  </div>`;
}

/* ==PART2== */
function currentWeek() { return EJ.weekOf(clampDate(EJ.todayStr()), state.start) || 1; }

/* ── 周报 ── */
function weekStrip() {
  const cur = currentWeek();
  return `<div class="wkstrip" id="wkstrip">${Array.from({ length: 8 }, (_, i) => i + 1).map(w =>
    `<button class="${w === ui.week ? 'on' : ''}" data-act="wk" data-w="${w}">第${w}周${w === cur ? ' ·' : ''}</button>`).join('')}</div>`;
}

function testForm(r) {
  const t = r.evidence.tests;
  const box = (kind, total, label) => {
    const row = t[kind] || {};
    return `<div class="recform" data-type="tests" data-week="${r.week}" data-testkind="${kind}">
      <div class="row" style="justify-content:space-between;margin-bottom:9px">
        <b style="font-size:14.5px">${label}</b>
        <span class="pill ${t[kind] ? 'g' : 'n'}">${t[kind] ? '已记录' : '未记录'}</span>
      </div>
      <div class="grid2">
        ${FLD('得分', NI('score', row.score, '0'))}
        ${FLD('总分', NI('total', row.total == null ? total : row.total, String(total)))}
      </div>
      ${CK('usedHelp', row.usedHelp, '作答时使用了文本或翻译')}
    </div>`;
  };
  return `<details class="tsec">
    <summary>录入本周固定测试题</summary>
    <div class="muted" style="margin:10px 0 2px">阅读 5 题（主旨 1、细节 3、推断 1），听力 3 题（主题 1、关键信息 1、观点 1）。题目和答案自己出、自己判。</div>
    ${box('reading', 5, '阅读周测')}
    ${box('listening', 3, '听力周测')}
  </details>`;
}

const kv = (label, value, cls) => `<div class="kv"><span>${label}</span><b class="${cls || ''}">${value}</b></div>`;
const arrow = (a, b) => (a == null && b == null ? '—' : `${f1(a)} → ${f1(b)}`);

const sumLine = rows => rows.map(([k, v]) => `<span class="si">${k} <b>${v}</b></span>`).join('');

function overviewCard(r) {
  const o = r.overview;
  const hero = [
    [`${o.activeDays}/7`, '学习天数'],
    [String(o.vocab.doneNew), '新增词汇'],
    [String(o.reading.sessions), '阅读次数']
  ].map(([v, k]) => `<div class="hitem"><b>${v}</b><span>${k}</span></div>`).join('');

  const mods = [
    ['vocab', '词汇', [['复习完成率', pctf(o.vocab.reviewRate)], ['七日抽查', pctf(o.vocab.checkRate)], ['积压', o.vocab.backlogDays + ' 天']]],
    ['listening', '听力', [['次数', o.listening.sessions + ' 次'], ['时长', o.listening.minutes + ' 分钟'], ['节目', o.listening.titles.length + ' 集'], ['可复述', o.listening.retold + ' 次'], ['平均理解', f1(o.listening.level) + ' / 5']]],
    ['reading', '阅读', [['词数', o.reading.words + ' 词'], ['速度', o.reading.wpm == null ? '—' : o.reading.wpm + ' WPM'], ['平均理解', f1(o.reading.level) + ' / 5'], ['单次查词', o.reading.lookupAvg == null ? '—' : o.reading.lookupAvg + ' 次']]],
    ['grammar', '语法', [['句子数', o.grammar.sentences + ' 句'], ['主干正确率', pctf(o.grammar.trunkRate)]]]
  ].map(([mod, name, rows]) => `<div class="mcard">
      <h3 class="mhead mod-${mod}">${name}</h3>
      <div class="sum">${sumLine(rows)}</div>
    </div>`).join('');

  return `<div class="card">
    <h2>① 本周记录概览</h2>
    <div class="hero-row">${hero}</div>
    <div class="hr"></div>
    <div class="mgrid">${mods}</div>
    <div class="muted" style="margin-top:12px">只写事实，不做评价。</div>
  </div>`;
}

function abilityCard(r) {
  const deltaOf = c => {
    const cls = c.good === null ? 'flat' : c.good ? 'up' : 'down';
    const arr = c.dir === 'up' ? '↑' : c.dir === 'down' ? '↓' : '';
    return `<i class="delta ${cls}">${c.delta == null ? '' : arr + c.delta}</i>`;
  };
  const bars = r.change.filter(c => c.bar).map(c => `<div class="cmp mod-${c.mod}">
      <div class="cmph"><span>${c.k}</span><b>${c.now} ${deltaOf(c)}</b></div>
      <div class="cmpt"><i class="f" style="width:${c.pct}%"></i>${c.basePct == null ? '' : `<i class="g" style="left:${c.basePct}%"></i>`}</div>
      <div class="cmps">${c.hint}</div>
    </div>`).join('');
  const rest = r.change.filter(c => !c.bar).map(c => `<span class="si">${c.k} <b>${c.now}</b> ${deltaOf(c)}</span>`).join('');

  return `<div class="card">
    <h2>② 能力变化 ${r.week === 1 ? '· 第 1 周为基线' : '· 与第 1 周对比'}</h2>
    ${r.week === 1 ? '<div class="empty">第 1 周是基线，从第 2 周开始显示变化量。</div>' : ''}
    ${bars}
    <div class="muted" style="margin-top:10px">灰色竖线是第 1 周的位置，实色条是本周。</div>
    <div class="hr"></div>
    <div class="sum">${rest}</div>
    <div class="muted" style="margin-top:12px">阅读速度必须和理解评分一起看，单看速度变快不构成进步。</div>
  </div>`;
}

function evidenceList(r) {
  if (!r.evidence.hasTest) return '<div class="empty">本周无测试数据，不出能力结论。</div>';
  const t = r.evidence.tests;
  const rows = [];
  if (t.reading) rows.push(`<span class="si">阅读周测 <b>${t.reading.score} / ${t.reading.total}</b></span>${t.reading.usedHelp ? ' <span class="muted">（用了文本/翻译）</span>' : ''}`);
  if (t.listening) rows.push(`<span class="si">听力周测 <b>${t.listening.score} / ${t.listening.total}</b></span>${t.listening.usedHelp ? ' <span class="muted">（用了文本/翻译）</span>' : ''}`);
  if (r.evidence.retold.length) rows.push(`<span class="si">可独立复述 <b>${esc(r.evidence.retold.join('、'))}</b></span>`);
  if (r.evidence.intensiveCount) rows.push(`<span class="si">完成精读 <b>${r.evidence.intensiveCount} 次</b></span>`);
  return `<div class="sum stack">${rows.join('')}</div>` +
    (r.evidence.retold.length ? '' : '<div class="muted" style="margin-top:9px">本周没有「独立理解并复述」的记录。</div>');
}

function evidenceCard(r) {
  return `<div class="card"><h2>③ 证据</h2><div id="ev-list">${evidenceList(r)}</div>${testForm(r)}</div>`;
}

function adviceCard(r) {
  return `<div class="card"><h2>④ 下周建议</h2>
    <div class="sum">最明显的薄弱环节 <b>${esc(r.advice.weak)}</b></div>
    <div class="sum" style="margin-top:10px">一条可执行调整 <b>${esc(r.advice.act)}</b></div>
    <div class="muted" style="margin-top:12px">由固定规则与历史数据生成，不调用 AI，也不根据自填文字判定「已掌握」。</div>
  </div>`;
}

function viewReport() {
  const r = EJ.report(state, ui.week);
  return `<div class="pagehead"><h1>周报</h1><div class="sub">${r.range[0]} ~ ${r.range[1].slice(5)}</div></div>
  ${weekStrip()}
  <div id="report-body">${overviewCard(r)}${abilityCard(r)}</div>
  ${evidenceCard(r)}
  ${adviceCard(r)}
  <div style="height:8px"></div>`;
}

/* ── 记录 ── */
function calendarHTML() {
  const cells = ['<div class="cal">'];
  for (let w = 1; w <= 8; w++) {
    cells.push(`<div class="wk">第 ${w} 周</div>`);
    ['一', '二', '三', '四', '五', '六', '日'].forEach(x => cells.push(`<div class="hd">${x}</div>`));
    EJ.weekDates(state.start, w).forEach(d => {
      const has = dayHasRecord(d);
      const dt = EJ.parse(d);
      cells.push(`<button class="${has ? 'has' : ''} ${d === EJ.todayStr() ? 'today' : ''}" data-act="pick" data-d="${d}">${dt.getDate() === 1 ? '1月' : dt.getDate()}</button>`);
    });
  }
  cells.push('</div>');
  return `<div class="card"><h2>八周日历 · 补录入口</h2>${cells.join('')}
    <div class="muted" style="margin-top:9px">绿色为当天有记录。日历只用于查看和补录，不作完成率考核，也不显示连续天数。</div></div>`;
}

function viewRecords() {
  if (ui.recSub === 'assess') return viewAssess();
  const w = ui.week;
  const ls = state.listening.filter(r => EJ.weekOf(r.date, state.start) === w);
  const rs = state.reading.filter(r => EJ.weekOf(r.date, state.start) === w);
  const t = EJ.testsOf(state, w);
  const rowOf = (r, kind) => `<div class="rec"><div class="row" style="align-items:flex-start;gap:12px">
    <div class="grow"><div class="t">${esc(r.title || '(未填标题)')}</div>
      <div class="m"><span>${r.date}</span>${kind === 'l' ? `<span>${r.minutes || 0} 分钟</span><span>理解 ${r.level || '—'}</span>` : `<span>${r.words || 0} 词</span><span>${r.minutes || 0} 分钟</span><span>理解 ${r.level || '—'}</span><span>${esc(r.difficulty || '')}</span>`}</div>
    </div>
    <span class="pill n" style="flex:none" data-act="pick" data-d="${r.date}">编辑</span>
  </div></div>`;

  const assess = EJ.assessment(state);
  const cnt = [assess.vocab.ok, assess.listening.ok, assess.reading.ok].filter(Boolean).length;

  return `<h1 style="margin-bottom:12px">记录</h1>
  ${weekStrip()}
  <div class="card">
    <h2>第 ${w} 周记录</h2>
    <div class="muted" style="margin-bottom:4px">听力 ${ls.length} 条 · 阅读 ${rs.length} 条 · 测试 ${(t.reading ? 1 : 0) + (t.listening ? 1 : 0)}/2</div>
    <div class="hr"></div>
    ${ls.map(r => rowOf(r, 'l')).join('') || '<div class="empty">本周没有听力记录</div>'}
    ${rs.map(r => rowOf(r, 'r')).join('') || '<div class="empty">本周没有阅读记录</div>'}
  </div>
  ${calendarHTML()}
  <div class="card">
    <div class="row" style="justify-content:space-between">
      <div><h2 style="margin:0">第 8 周阶段考核</h2><div class="muted">三项中已完成 ${cnt} / 3</div></div>
      <button class="gho" style="width:auto;padding:9px 14px" data-act="assess">进入</button>
    </div>
  </div>
  <div style="height:8px"></div>`;
}

function viewAssess() {
  const a = state.assess || {};
  const p = EJ.phaseSummary(state);
  const r = EJ.assessment(state);
  const filled = v => v !== undefined && v !== null && v !== '' && v !== false;
  const okPill = (ok, done) => !done ? '<span class="pill n">未填写</span>'
    : `<span class="pill ${ok ? 'g' : 'a'}">${ok ? '达标' : '未达标'}</span>`;
  const hasV = filled(a.vocabCorrect), hasL = filled(a.listeningMain) || filled(a.listeningRetell), hasR = filled(a.readingScore);
  return `<div class="row" style="margin-bottom:12px"><button class="gho" style="width:auto;padding:8px 12px" data-act="recback">‹ 返回</button>
    <h1 style="margin:0;font-size:20px">阶段考核</h1></div>

  <div class="card" data-type="assess" data-date="1">
    <h2>词汇考核 ${okPill(r.vocab.ok, hasV)}</h2>
    <div class="muted" style="margin-bottom:8px">从近期学过的单词中随机抽 20 个，自己默写或口述后记录正确数量。目标 ${r.vocab.need} / 20（80%）。</div>
    ${FLD('正确数量（满分 20）', NI('vocabCorrect', a.vocabCorrect, '0'))}
  </div>

  <div class="card" data-type="assess" data-date="1">
    <h2>听力考核 ${okPill(r.listening.ok, hasL)}</h2>
    <div class="muted" style="margin-bottom:8px">选一集之前没精听过的 All Ears English，盲听一遍后填写。</div>
    ${CK('listeningMain', a.listeningMain, '理解了主要主题和观点')}
    ${CK('listeningRetell', a.listeningRetell, '能独立复述主要内容')}
    ${FLD('节目标题', TI('listeningTitle', a.listeningTitle, ''))}
  </div>

  <div class="card" data-type="assess" data-date="1">
    <h2>阅读考核 ${okPill(r.reading.ok, hasR)}</h2>
    <div class="muted" style="margin-bottom:8px">一篇没读过的 300—450 词英文短文，首次阅读不用中文翻译，读完后完成 10 道理解题。目标理解率 75%。</div>
    ${FLD('文章标题', TI('readingTitle', a.readingTitle, ''))}
    <div class="grid3">
      ${FLD('得分', NI('readingScore', a.readingScore, '0'))}
      ${FLD('总题数', NI('readingTotal', a.readingTotal == null ? 10 : a.readingTotal, '10'))}
      ${FLD('阅读时长', NI('readingMinutes', a.readingMinutes, '25'))}
    </div>
    <div class="hr"></div>
    <div class="muted">这场独立阅读测试是进入第二阶段的主要依据，单独归档保存，不用日常记录或自评代替。</div>
  </div>

  <div class="card">
    <h2>八周阶段总结</h2>
    <div class="muted" style="margin-bottom:8px">从全部 8 周记录汇总，与第 1 周基线并列显示。</div>
    ${kv('有记录的天数', `${p.activeDays} / ${EJ.WEEKS * 7} 天`)}
    ${kv('新增 / 复习词汇', `${p.newWords} / ${p.reviewWords} 个`)}
    ${kv('词汇抽查正确率', pctf(p.checkRate))}
    ${kv('听力 节目 / 可复述', `${p.episodes} 集 / ${p.retoldTitles} 集`)}
    ${kv('听力 总时长', `${p.listenMinutes} 分钟`)}
    ${kv('听力理解自评', arrow(p.listenStart, p.listenEnd))}
    ${kv('阅读记录数', `${p.readRecords} 次`)}
    ${kv('阅读 总词数 / 平均速度', `${p.words} 词 / ${p.wpm == null ? '—' : p.wpm + ' WPM'}`)}
    ${kv('阅读理解自评', arrow(p.readStart, p.readEnd))}
    ${kv('语法 句子数 / 主干正确率', `${p.sentences} 句 / ${pctf(p.trunkRate)}`)}
    ${kv('最薄弱的能力模块', p.weakest || '—')}
  </div>

  <div class="card">
    <h2>结果</h2>
    ${kv('词汇', hasV ? `${r.vocab.correct} / 20` : '—', r.vocab.ok ? 'up' : '')}
    ${kv('听力', !hasL ? '—' : r.listening.ok ? '可复述' : '未完成', r.listening.ok ? 'up' : '')}
    ${kv('阅读理解率', r.reading.rate == null ? '—' : Math.round(r.reading.rate * 100) + '%', r.reading.ok ? 'up' : '')}
    <div class="muted" style="margin-top:8px">${r.finished ? '考核结果只陈述事实，达到目标不自动进入第二阶段，由你自己决定。' : '还没有填写考核结果。'}</div>
  </div>
  <div style="height:8px"></div>`;
}

/* ── 我的 ── */
function viewMe() {
  const s = state.settings || {};
  const total = state.listening.length + state.reading.length + Object.keys(state.vocab).length + Object.keys(state.grammar).length + state.tests.length;
  return `<h1 style="margin-bottom:12px">我的</h1>

  <div class="card">
    <h2>计划</h2>
    <div class="fld"><label class="f">第一阶段开始日期（第 1 周周一）</label>
      <input type="date" data-act="start" value="${state.start}"></div>
    ${FLD('每日新增词汇目标', `<select data-k="x">
      <option value="" ${s.newWords ? '' : 'selected'}>自动（前 2 周 15，第 3 周起 20）</option>
      ${[10, 15, 20].map(v => `<option value="${v}" ${s.newWords === v ? 'selected' : ''}>每天 ${v} 个</option>`).join('')}
    </select>`)}
    <div class="muted">自动档按周推进；如果复习压力大，锁定 10 或 15 更稳妥。</div>
  </div>

  <div class="card">
    <h2>数据</h2>
    <div class="muted" style="margin-bottom:10px">共 ${total} 条记录，全部保存在本机。没有账号，没有服务器。</div>
    <div style="display:grid;gap:8px">
      <button class="gho" data-act="export-json">导出 JSON 备份</button>
      <button class="gho" data-act="export-csv">导出 CSV（Excel 可读）</button>
      <button class="gho" data-act="import">从 JSON 导入</button>
      <input type="file" id="imp" accept=".json,application/json" style="display:none">
      <button class="gho" data-act="demo">载入示例数据（会覆盖当前数据）</button>
      <button class="gho" data-act="clear" style="color:var(--red)">清空全部数据</button>
    </div>
  </div>

  <div class="card">
    <h2>口径说明</h2>
    <div class="muted" style="line-height:1.65">
      本软件只记录学习结果，不开发背词功能；记忆和复习由「不背单词」负责。<br>
      不做连续打卡、不做排行榜、不做 AI 自动评价。<br>
      能力是否提升只看固定测试题得分与可复述记录；自评 1—5 级仅作趋势参考。<br>
      周报由固定规则和历史数据计算得出。
    </div>
  </div>
  <div class="muted" style="text-align:center;margin:8px 0 16px">English Journey · v1</div>`;
}

/* ── 事件 ── */
function recOf(host) {
  const t = host.dataset.type;
  if (t === 'assess') { state.assess = state.assess || {}; return state.assess; }
  if (host.dataset.week) {
    const w = +host.dataset.week, kind = host.dataset.testkind;
    let r = state.tests.find(x => x.week === w && x.kind === kind);
    if (!r) {
      r = { id: EJ.uid(), week: w, kind, score: '', total: kind === 'reading' ? 5 : 3, usedHelp: false };
      state.tests.push(r);
    }
    return r;
  }
  if (host.dataset.date) { state[t] = state[t] || {}; return (state[t][host.dataset.date] = state[t][host.dataset.date] || {}); }
  return (state[t] || []).find(r => r.id === host.dataset.id);
}

function readInto(el) {
  const host = el.closest('[data-type]');
  if (!host) return false;
  const rec = recOf(host);
  if (!rec) return false;
  rec[el.dataset.k] = el.type === 'checkbox' ? el.checked
    : (el.type === 'number' || el.dataset.num) ? (el.value === '' ? null : Number(el.value))
      : el.value;
  save();
  return true;
}

function refreshLive() {
  const lt = document.getElementById('live-tasks');
  if (lt) lt.innerHTML = taskListHTML(EJ.tasks(state, ui.date));
  const lp = document.getElementById('live-prog');
  if (lp) lp.innerHTML = progHTML(ui.date);

  // 只重写照这里列的容器，测试题输入框在 #ev-list 外面，重绘不会丢焦点
  const rb = document.getElementById('report-body');
  const ev = document.getElementById('ev-list');
  if (rb || ev) {
    const r = EJ.report(state, ui.week);
    if (rb) rb.innerHTML = overviewCard(r) + abilityCard(r);
    if (ev) ev.innerHTML = evidenceList(r);
  }
  document.querySelectorAll('[data-testkind]').forEach(el => {
    const has = state.tests.some(t => t.week === +el.dataset.week && t.kind === el.dataset.testkind);
    const pill = el.querySelector('.pill');
    if (pill) { pill.className = 'pill ' + (has ? 'g' : 'n'); pill.textContent = has ? '已记录' : '未记录'; }
  });
}

document.getElementById('app').addEventListener('input', e => {
  const el = e.target.closest('[data-k]');
  if (!el) return;
  if (readInto(el)) refreshLive();
});

document.getElementById('app').addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.act === 'dset') { ui.date = clampDate(el.value); render(); return; }
  if (el.dataset.act === 'start') {
    if (!el.value) return;
    if (!confirm('修改开始日期会重新映射所有记录的周次，统计会随之变化。继续？')) { render(); return; }
    state.start = el.value; ui.date = clampDate(ui.date); ui.week = currentWeek(); save(); render(); return;
  }
  if (el.dataset.k === 'x') {   // 新增目标
    const v = el.value;
    state.settings.newWords = v === '10' || v === '15' || v === '20' ? Number(v) : null;
    save(); render(); return;
  }
  if (el.matches('[data-k]') && readInto(el)) refreshLive();
});

document.getElementById('app').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'jump') {
    const el = document.getElementById('rec-' + b.dataset.mod);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1000);
    }
    return;
  }
  if (act === 'add') {
    const kind = b.dataset.kind;
    if (kind === 'listening') state.listening.push({ id: EJ.uid(), date: ui.date, kind: 'podcast', show: 'All Ears English', title: '', minutes: '', blind: false, script: false, level: null, hardest: '', expressions: '', canRetell: false, note: '' });
    else state.reading.push({ id: EJ.uid(), date: ui.date, title: '', source: 'LearnAndRecord', url: '', topic: '', words: '', minutes: '', unknown: '', lookups: '', translation: false, intensive: false, level: null, difficulty: '中级分级材料', mainIdea: '', facts: '', expressions: '', hardest: '' });
    save(); render(); return;
  }
  if (act === 'del') {
    if (!confirm('删除这条记录？')) return;
    const t = b.dataset.type;
    state[t] = state[t].filter(r => r.id !== b.dataset.id);
    save(); render(); return;
  }
  if (act === 'dprev' || act === 'dnext') {
    ui.date = clampDate(EJ.addDays(ui.date, act === 'dprev' ? -1 : 1)); render(); return;
  }
  if (act === 'pick') { ui.date = clampDate(b.dataset.d); ui.tab = 'today'; render(); window.scrollTo(0, 0); return; }
  if (act === 'wk') { ui.week = +b.dataset.w; render(); window.scrollTo(0, 0); return; }
  if (act === 'assess') { ui.recSub = 'assess'; render(); window.scrollTo(0, 0); return; }
  if (act === 'recback') { ui.recSub = 'list'; render(); return; }
  if (act === 'export-corrupt') {
    let raw = '';
    try { raw = localStorage.getItem(CORRUPT_KEY) || ''; } catch (e) { raw = ''; }
    if (!raw) { alert('浏览器里已经找不到这份数据了'); return; }
    download('ej-corrupt-' + EJ.todayStr() + '.txt', raw, 'text/plain');
    return;
  }
  if (act === 'export-json') { download('english-journey-' + EJ.todayStr() + '.json', JSON.stringify(state, null, 2), 'application/json'); return; }
  if (act === 'export-csv') { download('english-journey-' + EJ.todayStr() + '.csv', '\ufeff' + EJ.toCSV(state), 'text/csv'); return; }
  if (act === 'import') { document.getElementById('imp').click(); return; }
  if (act === 'demo') {
    if (!confirm('载入示例数据会覆盖当前全部记录。继续？')) return;
    state = EJ.demo(state.start); save(); ui.date = clampDate(ui.date); ui.week = currentWeek(); render(); toast('已载入 3 周示例数据'); return;
  }
  if (act === 'clear') {
    if (!confirm('清空全部本地记录？此操作不可恢复，请先导出备份。')) return;
    state = EJ.emptyState(state.start); save(); render(); toast('已清空'); return;
  }
});

document.getElementById('app').addEventListener('change', e => {
  if (e.target.id !== 'imp') return;
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const s = EJ.validate(JSON.parse(String(rd.result)));
      if (!confirm('导入会覆盖当前全部记录。继续？')) return;
      state = s; save(); ui.date = clampDate(ui.date); ui.week = currentWeek(); render(); toast('导入成功');
    } catch (err) { alert('导入失败：' + err.message); }
  };
  rd.readAsText(f);
});

document.getElementById('tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-nav]');
  if (b) { ui.recSub = 'list'; go(b.dataset.nav); }
});

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ── 启动 ── */
ui.date = clampDate(EJ.todayStr());
ui.week = currentWeek();
render();
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

