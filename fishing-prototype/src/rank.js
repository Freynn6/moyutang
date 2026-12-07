// 排行榜（原型交互）：全国榜、本省榜、省份对抗、空军榜，外加个人资料和晒图卡片。
// 现在没有服务器，除了“我”以外的玩家全部是按周固定生成的模拟数据；正式版这些列表由服务器返回。
import { FISH, RARITY } from './fish.js';
import { CAPITALS } from './env.js';

const $ = (id) => document.getElementById(id);
const jin = (kg) => (kg * 2).toFixed(2) + ' 斤';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const AVATAR_COLORS = ['#e8573f', '#3d8bfd', '#3fae78', '#a56bff', '#ff9f1a', '#2f7f8f', '#c2553f', '#5b6a8a'];
const NICKS = ['空军一号', '今天必上鱼', '打窝仙人', '带薪钓鱼', '老板别看', '塘主克星', '鲫鱼杀手', '只钓不吃', '饵比鱼贵', '江边吹风', '夜钓不归', '线断人不断',
  '浮漂观察员', '摸鱼课代表', '小卖部常客', '工位钓手', '午休一竿', '甲鱼之友', '拖鞋收藏家', '易拉罐大师', '台钓王师傅', '路亚小陈', '鱼护空空', '报告老板在开会',
  '下班前上鱼', '长江一条龙', '阿伟又空军', '老张的马扎', '钓到天亮', '三号尼龙线', '蚯蚓批发', '回水湾钉子户', '桥墩守望者', '芦苇荡迷路', '周一综合征', '摸鱼不摸鱼',
  '饵料研究所', '黑坑老炮', '江心洲岛主', '沉船寻宝人', '鱼情播报员', '提竿就跑', '假口受害者', '绿区钉子户', '红区钢丝人'];
const WHERE = ['码头尽头', '江心', '渔场', '石阶回水湾', '桥墩深槽', '沉船浅滩', '对岸江滩', '芦苇野塘', '江心洲'];
const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const TABS = [['nation', '全国'], ['prov', '本省'], ['vs', '省份对抗'], ['skunk', '空军']];

// 以周一 0 点为界的周编号，以及离本周结算还有多久
export function weekId(d = new Date()) {
  const t = new Date(d); t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return Math.round(t.getTime() / 864e5);
}
function weekLeft() {
  const now = new Date(), end = new Date(now);
  end.setHours(0, 0, 0, 0); end.setDate(end.getDate() - ((end.getDay() + 6) % 7) + 7);
  const h = Math.floor((end - now) / 36e5);
  return h >= 24 ? `${Math.floor(h / 24)} 天 ${h % 24} 小时` : h >= 1 ? `${h} 小时` : '不到 1 小时';
}
function rng(seed) { // 固定种子的随机数：同一周看到的榜单是一样的
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// ctx: { save, persist, toast(), province() }
export function initRank(ctx) {
  const { save } = ctx;
  const st = { open: false, tab: 'nation', period: 'week', species: '', skMode: 'streak', vsMode: 'fish', view: 'list', sel: null };
  const fishById = Object.fromEntries(FISH.map((f) => [f.id, f]));
  const big = FISH.filter((f) => f.wMax >= 8);

  const fakePlayer = (r, prov) => ({
    nick: NICKS[Math.floor(r() * NICKS.length)] + (r() < 0.35 ? Math.floor(r() * 90 + 10) : ''),
    color: AVATAR_COLORS[Math.floor(r() * AVATAR_COLORS.length)],
    prov: prov || CAPITALS[Math.floor(r() * CAPITALS.length)][0],
    when: `${DAYS[Math.floor(r() * 7)]} ${String(Math.floor(r() * 24)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}`,
    where: WHERE[Math.floor(r() * WHERE.length)],
    gear: 1 + Math.floor(r() * 5),
  });
  const me = () => ({ me: true, nick: save.nickname, color: AVATAR_COLORS[save.avatarColor % AVATAR_COLORS.length], img: save.avatarImg, prov: ctx.province() });

  // 生成一张榜：返回 { rows, mine, total, unit }
  function build() {
    const myProv = ctx.province(), all = st.period === 'all';
    const seed = hash([st.tab, st.period, st.species, st.skMode, st.vsMode, st.tab === 'prov' ? myProv : '', all ? 0 : weekId()].join('|'));
    const r = rng(seed);
    if (st.tab === 'vs') {
      const rows = CAPITALS.map((c) => ({ prov: c[0], players: Math.floor(200 + r() * r() * 9000), v: st.vsMode === 'fish' ? 5 + r() * 14 : 6 + r() * 20, me: c[0] === myProv }));
      rows.sort((a, b) => b.v - a.v);
      return { rows, vs: true };
    }
    const prov = st.tab === 'prov' ? myProv : null, scale = prov ? 0.8 : 1;
    let rows, mine = null, total = prov ? 3200 : 86000, fmt;
    if (st.tab === 'skunk') {
      const top = st.skMode === 'streak' ? (all ? 126 : 43) : 420;
      rows = Array.from({ length: 50 }, () => ({ ...fakePlayer(r, prov), v: Math.max(3, Math.round(top * scale * (0.3 + 0.7 * Math.pow(r(), 1.6)))) }));
      fmt = (x) => (st.skMode === 'streak' ? `连续 ${x.v} 竿` : `${x.v} 竿`);
      const w = save.week || {};
      const v = st.skMode === 'streak' ? (all ? save.maxStreak : w.maxStreak || 0) : w.skunk || 0;
      if (v > 0) mine = { ...me(), v };
    } else {
      const pool = st.species ? [fishById[st.species]] : big;
      rows = Array.from({ length: 50 }, () => {
        const f = pool[Math.floor(r() * pool.length)];
        return { ...fakePlayer(r, prov), fish: f, v: f.wMin + (f.wMax - f.wMin) * scale * (all ? 0.86 + 0.14 * r() : 0.45 + 0.5 * Math.pow(r(), 0.7)) };
      });
      fmt = (x) => `${x.fish.name} ${jin(x.v)}`;
      let rec = null;
      if (st.species) { if (save.records[st.species]) rec = { fish: fishById[st.species], v: save.records[st.species] }; }
      else {
        const b = all ? save.best : save.week && save.week.best;
        if (b) rec = { fish: FISH.find((f) => f.name === b.name) || big[0], v: b.kg };
      }
      if (rec) mine = { ...me(), ...rec };
    }
    rows.sort((a, b) => b.v - a.v);
    let myRank = null, gap = null;
    if (mine) {
      const above = rows.filter((x) => x.v > mine.v).length;
      if (above < rows.length) { myRank = above + 1; rows.splice(above, 0, mine); rows.length = 50; if (above > 0) gap = rows[above - 1].v - mine.v; }
      else { const last = rows[rows.length - 1].v; myRank = 50 + Math.max(1, Math.round(((last - mine.v) / last) * total)); gap = last - mine.v; }
    }
    return { rows, mine, myRank, gap, fmt, total };
  }

  const av = (p, size = 34) => (p.img
    ? `<img class="av" src="${p.img}" style="width:${size}px;height:${size}px" alt="">`
    : `<span class="av" style="width:${size}px;height:${size}px;background:${p.color};font-size:${Math.round(size * 0.45)}px">${esc([...p.nick][0] || '钓')}</span>`);

  function listHtml() {
    const b = build(), myProv = ctx.province();
    const tabs = `<div class="rtabs">${TABS.map(([id, n]) => `<button data-tab="${id}" class="${st.tab === id ? 'on' : ''}">${id === 'prov' ? myProv : n}</button>`).join('')}</div>`;
    const seg = (key, opts) => `<div class="rseg">${opts.map(([v, n]) => `<button data-seg="${key}:${v}" class="${st[key] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    let filters = '';
    if (st.tab === 'vs') filters = seg('vsMode', [['fish', '人均最大鱼'], ['skunk', '人均空军']]);
    else if (st.tab === 'skunk') filters = seg('skMode', [['streak', '最长连续空军'], ['total', '本周空军总数']]) + (st.skMode === 'streak' ? seg('period', [['week', '本周'], ['all', '历史']]) : '');
    else filters = seg('period', [['week', '本周'], ['all', '历史']]) +
      `<select id="rSpecies"><option value="">全部鱼种 · 比最重的一条</option>${FISH.map((f) => `<option value="${f.id}" ${st.species === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}</select>`;
    const weekly = st.tab === 'vs' || st.period === 'week' || (st.tab === 'skunk' && st.skMode === 'total');
    const sub = `<div class="rsub">${weekly ? `本周榜单 ${weekLeft()}后结算` : '历史纪录，不清零'}</div>`;
    let rows;
    if (b.vs) {
      rows = b.rows.map((x, i) => `<div class="rrow ${x.me ? 'me' : ''}"><i class="rk r${i + 1}">${i + 1}</i><b>${x.prov}</b><span class="rmeta">${x.players} 人参与</span>
        <em>${st.vsMode === 'fish' ? `人均 ${x.v.toFixed(1)} 斤` : `人均 ${x.v.toFixed(1)} 竿`}</em></div>`).join('');
    } else {
      rows = b.rows.map((x, i) => `<div class="rrow ${x.me ? 'me' : ''}" data-row="${i}"><i class="rk r${i + 1}">${i + 1}</i>${av(x)}
        <div class="rname"><b>${esc(x.nick)}${x.me ? '（我）' : ''}</b><span>${x.prov}</span></div><em>${b.fmt(x)}</em></div>`).join('');
      st.rows = b.rows; st.fmt = b.fmt;
    }
    let foot;
    if (b.vs) {
      const i = b.rows.findIndex((x) => x.me);
      foot = `<div class="rme"><div class="rname"><b>${myProv}排第 ${i + 1}</b><span>${i === 0 ? '本周第一，稳住' : `前面是${b.rows[i - 1].prov}`}</span></div><button data-act="share">晒一下</button></div>`;
    } else if (b.mine) {
      const gapText = b.gap === null ? '已经是第一名' : st.tab === 'skunk' ? `离${b.myRank > 50 ? '第 50 名' : '上一名'}还差 ${Math.ceil(b.gap) || 1} 竿` : `离${b.myRank > 50 ? '第 50 名' : '上一名'}还差 ${jin(b.gap)}`;
      foot = `<div class="rme">${av(b.mine, 38)}<div class="rname"><b>我 · 第 ${b.myRank.toLocaleString()} 名</b><span>${b.fmt(b.mine)} · ${gapText}</span></div><button data-act="share">晒一下</button></div>`;
      st.mine = b.mine; st.myRank = b.myRank;
    } else {
      foot = `<div class="rme">${av(me(), 38)}<div class="rname"><b>我 · 还没上榜</b><span>${st.tab === 'skunk' ? '空军一次就能上榜，这个不难' : st.species ? '钓到这种鱼就能上榜' : '本周钓到一条鱼就能上榜'}</span></div></div>`;
      st.mine = null;
    }
    return `<div class="rtop"><b>排行榜</b><button data-act="me" class="rprofile">${av(me(), 26)}<span>${esc(save.nickname)}</span></button></div>
      ${tabs}${filters}${sub}<div class="plist rlist">${rows}</div>${foot}
      <div class="rnote">原型演示：除了“我”，其他玩家都是模拟数据</div><button class="rclose" data-act="close">关闭</button>`;
  }

  function detailHtml() {
    const x = st.sel;
    return `<div class="rcard">${av(x, 64)}<h3>${esc(x.nick)}</h3><p>${x.prov}</p>
      <div class="rbig">${st.fmt(x)}</div>
      ${x.me ? '' : `<p>${x.when} · 钓于${x.where}<br>装备：${x.gear} 档竿</p>`}
      </div><button class="rclose" data-act="back">返回</button>`;
  }

  function shareHtml() {
    const skunk = st.tab === 'skunk', vs = st.tab === 'vs', myProv = ctx.province();
    const scope = st.tab === 'prov' ? `${myProv}省内` : vs ? '省份对抗' : '全国';
    let big2, line;
    if (vs) { big2 = `${myProv}加油`; line = '我在为家乡摸鱼'; }
    else if (skunk) { big2 = st.fmt(st.mine); line = `${scope}空军榜第 ${st.myRank.toLocaleString()} 名`; }
    else { big2 = st.fmt(st.mine); line = `${scope}第 ${st.myRank.toLocaleString()} 名`; }
    const roast = skunk ? '钓鱼人永不空军，只是今天没开张。' : vs ? '上班摸鱼，为省争光。' : '这条鱼，够我吹到下周一。';
    return `<div class="rshare"><div class="rs-top">摸鱼塘<span>今天空军了吗</span></div>
      <div class="rs-who">${av(me(), 44)}<b>${esc(save.nickname)}</b><span>${myProv}</span></div>
      <div class="rs-big">${big2}</div><div class="rs-line">${line}</div><div class="rs-roast">${roast}</div>
      <div class="rs-foot"><div class="rs-qr"></div><span>扫码来比一比<br>打开就能玩，不用下载</span></div></div>
      <div class="rnote">这是晒图卡片的样子。正式版会生成一张图片，可以长按保存或直接分享。</div>
      <button class="rclose" data-act="back">返回</button>`;
  }

  function meHtml() {
    return `<div class="rtop"><b>我的资料</b></div>
      <div class="rcard">${av(me(), 72)}
        <input id="rNick" maxlength="12" value="${esc(save.nickname)}" placeholder="昵称，最多 12 个字">
        <div class="rcolors">${AVATAR_COLORS.map((c, i) => `<button data-color="${i}" class="${!save.avatarImg && save.avatarColor === i ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
        <label class="rupload">上传头像<input type="file" id="rFile" accept="image/*" hidden></label>
        <p>头像和昵称会显示在排行榜上。<br>正式版里，上传的头像要通过审核才对别人显示。</p>
      </div><button class="rclose" data-act="saveme">保存</button>`;
  }

  function render() {
    $('rankBox').innerHTML = st.view === 'detail' ? detailHtml() : st.view === 'share' ? shareHtml() : st.view === 'me' ? meHtml() : listHtml();
  }

  $('rank').addEventListener('click', (e) => {
    if (e.target.id === 'rank') { close(); return; }
    const t = e.target.closest('[data-tab],[data-seg],[data-act],[data-row],[data-color]');
    if (!t) return;
    const d = t.dataset;
    if (d.tab) { st.tab = d.tab; if (d.tab === 'vs') st.species = ''; }
    else if (d.seg) { const [k, v] = d.seg.split(':'); st[k] = v; }
    else if (d.row !== undefined) { st.sel = st.rows[Number(d.row)]; st.view = 'detail'; }
    else if (d.color !== undefined) { save.avatarColor = Number(d.color); save.avatarImg = ''; save.nickname = $('rNick').value.trim() || save.nickname; ctx.persist(); }
    else if (d.act === 'close') { close(); return; }
    else if (d.act === 'back') st.view = 'list';
    else if (d.act === 'share') st.view = 'share';
    else if (d.act === 'me') st.view = 'me';
    else if (d.act === 'saveme') { save.nickname = $('rNick').value.trim().slice(0, 12) || save.nickname; ctx.persist(); st.view = 'list'; ctx.toast('资料已保存'); }
    render();
  });
  $('rank').addEventListener('change', (e) => {
    if (e.target.id === 'rSpecies') { st.species = e.target.value; render(); }
    if (e.target.id === 'rFile' && e.target.files[0]) { // 上传头像：缩成 96 像素的小图存在本地
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 96;
        const s = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96);
        save.avatarImg = c.toDataURL('image/jpeg', 0.8); save.nickname = $('rNick').value.trim() || save.nickname;
        ctx.persist(); URL.revokeObjectURL(img.src); render();
      };
      img.src = URL.createObjectURL(e.target.files[0]);
    }
  });

  function close() { st.open = false; st.view = 'list'; $('rank').style.display = 'none'; }
  return {
    open() { st.open = true; st.view = 'list'; $('rank').style.display = 'flex'; render(); },
    close,
    toggle() { if (st.open) close(); else this.open(); },
    get isOpen() { return st.open; },
    get state() { return st; },
  };
}
