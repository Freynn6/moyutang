// 排行榜（原型交互）。只有两个榜：
//   全国 —— 个人排名；省份 —— 省与省之间的排名（本省所有玩家的成绩相加）。
// 每个榜都能在两个维度之间切换：积分（钓到鱼得分）和空军（提竿后没钓上来的竿数）。
// 另有一页“鱼与积分”：长江和渔场各能钓到哪些鱼、概率多少、值多少积分。
// 现在没有服务器，除了“我”以外的玩家和各省的数字都是按周固定生成的模拟数据。
import { RARITY, spotOf } from './fish.js';
import { CAPITALS } from './env.js';
import { pointsRange } from './economy.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => Math.round(v).toLocaleString();

export const AVATAR_COLORS = ['#e8573f', '#3d8bfd', '#3fae78', '#a56bff', '#ff9f1a', '#2f7f8f', '#c2553f', '#5b6a8a'];
const NICKS = ['空军一号', '今天必上鱼', '打窝仙人', '带薪钓鱼', '老板别看', '塘主克星', '鲫鱼杀手', '只钓不吃', '饵比鱼贵', '江边吹风', '夜钓不归', '线断人不断',
  '浮漂观察员', '摸鱼课代表', '小卖部常客', '工位钓手', '午休一竿', '甲鱼之友', '拖鞋收藏家', '易拉罐大师', '台钓王师傅', '路亚小陈', '鱼护空空', '报告老板在开会',
  '下班前上鱼', '长江一条龙', '阿伟又空军', '老张的马扎', '钓到天亮', '三号尼龙线', '蚯蚓批发', '回水湾钉子户', '桥墩守望者', '芦苇荡迷路', '周一综合征', '摸鱼不摸鱼',
  '饵料研究所', '黑坑老炮', '江心洲岛主', '沉船寻宝人', '鱼情播报员', '提竿就跑', '假口受害者', '绿区钉子户', '红区钢丝人'];
const TABS = [['nation', '全国'], ['prov', '省份'], ['fish', '鱼与积分']];
const TOTAL_PLAYERS = 86000; // 模拟的全国玩家数，用来估算 50 名以外的名次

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

// ctx: { save, persist, toast(), province(), table(waterId), envText() }
export function initRank(ctx) {
  const { save } = ctx;
  const st = { open: false, tab: 'nation', dim: 'pts', period: 'week', view: 'list', sel: null };

  const me = () => ({ me: true, nick: save.nickname, color: AVATAR_COLORS[save.avatarColor % AVATAR_COLORS.length], img: save.avatarImg, prov: ctx.province() });
  const fmt = (v) => (st.dim === 'pts' ? `${num(v)} 分` : `空军 ${num(v)} 竿`);
  // 我的成绩：积分或空军数，本周或历史
  function myValue() {
    const w = save.week || {};
    if (st.dim === 'pts') return st.period === 'week' ? w.points || 0 : save.points || 0;
    return st.period === 'week' ? w.skunk || 0 : save.skunk || 0;
  }

  function build() {
    const all = st.period === 'all', myProv = ctx.province(), mine = myValue();
    const r = rng(hash([st.tab, st.dim, st.period, all ? 0 : weekId()].join('|')));
    if (st.tab === 'prov') {
      // 省份榜：本省所有玩家的成绩相加
      const per = st.dim === 'pts' ? [900, 1700] : [14, 32];
      const rows = CAPITALS.map((c) => {
        const players = Math.floor(300 + r() * r() * 9000);
        return { prov: c[0], players, v: players * (per[0] + r() * (per[1] - per[0])) * (all ? 14 : 1) + (c[0] === myProv ? mine : 0), me: c[0] === myProv };
      });
      rows.sort((a, b) => b.v - a.v);
      return { rows, mine };
    }
    // 全国榜：个人排名
    const top = st.dim === 'pts' ? (all ? 420000 : 32000) : (all ? 3100 : 260);
    const rows = Array.from({ length: 50 }, () => ({
      nick: NICKS[Math.floor(r() * NICKS.length)] + (r() < 0.35 ? Math.floor(r() * 90 + 10) : ''),
      color: AVATAR_COLORS[Math.floor(r() * AVATAR_COLORS.length)],
      prov: CAPITALS[Math.floor(r() * CAPITALS.length)][0],
      v: Math.round(top * (0.28 + 0.72 * Math.pow(r(), 1.5))),
      other: r(), // 详情里用来生成另一项成绩
    }));
    rows.sort((a, b) => b.v - a.v);
    let myRank = null, gap = null;
    if (mine > 0) {
      const above = rows.filter((x) => x.v > mine).length;
      if (above < rows.length) { myRank = above + 1; rows.splice(above, 0, { ...me(), v: mine }); rows.length = 50; if (above > 0) gap = rows[above - 1].v - mine; }
      else { const last = rows[rows.length - 1].v; myRank = 50 + Math.max(1, Math.round(((last - mine) / last) * TOTAL_PLAYERS)); gap = last - mine; }
    }
    return { rows, mine, myRank, gap };
  }

  const av = (p, size = 34) => (p.img
    ? `<img class="av" src="${p.img}" style="width:${size}px;height:${size}px" alt="">`
    : `<span class="av" style="width:${size}px;height:${size}px;background:${p.color};font-size:${Math.round(size * 0.45)}px">${esc([...p.nick][0] || '钓')}</span>`);
  const seg = (key, opts) => `<div class="rseg">${opts.map(([v, n]) => `<button data-seg="${key}:${v}" class="${st[key] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  const head = () => `<div class="rtop"><b>排行榜</b><button data-act="me" class="rprofile">${av(me(), 26)}<span>${esc(save.nickname)}</span></button></div>
    <div class="rtabs">${TABS.map(([id, n]) => `<button data-tab="${id}" class="${st.tab === id ? 'on' : ''}">${n}</button>`).join('')}</div>`;

  function listHtml() {
    const b = build(), myProv = ctx.province(), unit = st.dim === 'pts' ? '分' : '竿';
    const filters = seg('dim', [['pts', '积分'], ['skunk', '空军']]) + seg('period', [['week', '本周'], ['all', '历史']]);
    const what = st.tab === 'nation'
      ? (st.dim === 'pts' ? '个人排名 · 钓到鱼就得积分' : '个人排名 · 提竿之后没把鱼拉上来才算空军')
      : (st.dim === 'pts' ? '省份排名 · 本省所有人的积分加在一起' : '省份排名 · 本省所有人的空军数加在一起');
    const sub = `<div class="rsub">${what}<br>${st.period === 'week' ? `本周榜单 ${weekLeft()}后结算` : '历史累计，不清零'}</div>`;
    let rows, foot;
    if (st.tab === 'prov') {
      rows = b.rows.map((x, i) => `<div class="rrow ${x.me ? 'me' : ''}"><i class="rk r${i + 1}">${i + 1}</i>
        <div class="rname"><b>${x.prov}${x.me ? '（我的省）' : ''}</b><span>${num(x.players)} 人参与</span></div><em>${fmt(x.v)}</em></div>`).join('');
      const i = b.rows.findIndex((x) => x.me), mineRow = b.rows[i];
      const share = b.mine > 0 ? `我贡献了 ${num(b.mine)} ${unit}` : `我还没贡献，${st.dim === 'pts' ? '去钓一条' : '去空军一次'}`;
      const gapText = i === 0 ? '全国第一' : `离${b.rows[i - 1].prov}还差 ${num(b.rows[i - 1].v - mineRow.v)} ${unit}`;
      foot = `<div class="rme"><div class="rname"><b>${myProv} · 第 ${i + 1} 名</b><span>${share} · ${gapText}</span></div><button data-act="share">晒一下</button></div>`;
      st.share = { rank: i + 1, v: mineRow.v, prov: true };
    } else {
      rows = b.rows.map((x, i) => `<div class="rrow ${x.me ? 'me' : ''}" data-row="${i}"><i class="rk r${i + 1}">${i + 1}</i>${av(x)}
        <div class="rname"><b>${esc(x.nick)}${x.me ? '（我）' : ''}</b><span>${x.prov}</span></div><em>${fmt(x.v)}</em></div>`).join('');
      st.rows = b.rows;
      if (b.mine > 0) {
        const gapText = b.gap === null ? '已经是第一名' : `离${b.myRank > 50 ? '第 50 名' : '上一名'}还差 ${num(Math.max(1, b.gap))} ${unit}`;
        foot = `<div class="rme">${av(me(), 38)}<div class="rname"><b>我 · 第 ${b.myRank.toLocaleString()} 名</b><span>${fmt(b.mine)} · ${gapText}</span></div><button data-act="share">晒一下</button></div>`;
        st.share = { rank: b.myRank, v: b.mine };
      } else {
        foot = `<div class="rme">${av(me(), 38)}<div class="rname"><b>我 · 还没上榜</b><span>${st.dim === 'pts' ? '钓到一条鱼就有积分' : '提竿后空军一次就能上榜，这个不难'}</span></div></div>`;
        st.share = null;
      }
    }
    return `${head()}${filters}${sub}<div class="plist rlist">${rows}</div>${foot}
      <div class="rnote">原型演示：除了“我”，其他玩家和各省的数字都是模拟的</div><button class="rclose" data-act="close">关闭</button>`;
  }

  // 鱼与积分：两片主要水域各有哪些鱼、概率、积分
  function fishHtml() {
    const section = (title, waterId, tip) => {
      const t = ctx.table(waterId);
      const hook = t.fish.reduce((a, x) => a + x.p, 0);
      const rows = t.fish.map(({ fish: f, p }) => {
        const [lo, hi] = pointsRange(f);
        return `<tr><td><span class="dotc" style="background:${RARITY[f.rarity].color}"></span>${f.name}${f.protect ? '<small>保护·放流</small>' : ''}</td>
          <td>${p >= 0.001 ? (p * 100).toFixed(1) : '<0.1'}%</td><td>${lo}–${hi}</td></tr>`;
      }).join('');
      return `<div class="rh">${title}<span>${tip}</span></div>
        <div class="rsub">每一竿：上鱼 ${(hook * 100).toFixed(0)}% · 空等 ${(t.none * 100).toFixed(0)}% · 破烂 ${(t.junk * 100).toFixed(0)}%</div>
        <table class="rtable"><tr><th>鱼</th><th>概率</th><th>积分</th></tr>${rows}</table>`;
    };
    return `${head()}<div class="rsub">概率按现在的情况估算（${ctx.envText()}），时段、天气、饵料变了会跟着变。同一种鱼，个头越大积分越高。</div>
      <div class="plist rlist">${section('长江', 'river', '岸边到江心取平均，越深好鱼越多')}${section('渔场', 'pond', '村口水塘')}
      ${spotsHtml()}</div>
      <button class="rclose" data-act="close">关闭</button>`;
  }

  // 今日钓点：发现（解锁）了的钓点，列出今天在那里能钓到的全部鱼和概率；没发现的打问号
  function spotsHtml() {
    const spots = ctx.spots(), found = spots.filter((sp) => save.spots[sp.id]).length;
    const row = ({ fish: f, p }, own) => {
      const [lo, hi] = pointsRange(f);
      return `<tr class="${own ? 'own' : ''}"><td><span class="dotc" style="background:${RARITY[f.rarity].color}"></span>${f.name}<small>${own ? `${RARITY[f.rarity].name} · 今日限定` : ''}${f.protect ? ' · 保护' : ''}</small></td>
        <td>${p >= 0.001 ? (p * 100).toFixed(1) : '<0.1'}%</td><td>${lo}–${hi}</td></tr>`;
    };
    const blocks = spots.map((sp) => {
      if (!save.spots[sp.id]) return '<div class="rspot none"><b>？？？</b><span>还没发现的钓点</span></div>';
      const t = ctx.table(sp.water, sp.id);
      const own = t.fish.filter((x) => spotOf(x.fish) === sp.id), rest = t.fish.filter((x) => spotOf(x.fish) !== sp.id);
      const hook = t.fish.reduce((a, x) => a + x.p, 0);
      return `<details class="rspot"><summary><b>${sp.name}</b><span>今日：${own.map((x) => x.fish.name).join('、') || '无'}</span></summary>
        <div class="rsub">每一竿：上鱼 ${(hook * 100).toFixed(0)}% · 空等 ${(t.none * 100).toFixed(0)}% · 破烂 ${(t.junk * 100).toFixed(0)}%</div>
        <table class="rtable"><tr><th>鱼</th><th>概率</th><th>积分</th></tr>${own.map((x) => row(x, true)).join('')}${rest.map((x) => row(x, false)).join('')}</table></details>`;
    }).join('');
    return `<div class="rh">今日钓点<span>已发现 ${found}/${spots.length} · 每天零点刷新</span></div>
      <div class="rsub">稀有和传说鱼只在钓点才有，而且每天换地方。发现一个钓点，就能在这里看到它今天的全部鱼和概率，点开查看。要把竿抛进钓点的范围里才算。</div>${blocks}`;
  }

  function detailHtml() {
    const x = st.sel, pts = st.dim === 'pts';
    // 另一项成绩是模拟的，只为了让详情页有内容
    const other = x.me ? (pts ? (st.period === 'week' ? (save.week || {}).skunk || 0 : save.skunk) : (st.period === 'week' ? (save.week || {}).points || 0 : save.points))
      : Math.round((pts ? 180 : 20000) * (0.2 + x.other) * (st.period === 'all' ? 12 : 1));
    return `<div class="rcard">${av(x, 64)}<h3>${esc(x.nick)}</h3><p>${x.prov}</p>
      <div class="rbig">${fmt(x.v)}</div>
      <p>${st.period === 'week' ? '本周' : '历史'}${pts ? `空军 ${num(other)} 竿` : `积分 ${num(other)} 分`}</p>
      </div><button class="rclose" data-act="back">返回</button>`;
  }

  function shareHtml() {
    const s = st.share, myProv = ctx.province(), pts = st.dim === 'pts';
    const scope = st.period === 'week' ? '本周' : '历史';
    const line = s.prov ? `${myProv}${pts ? '积分' : '空军'}全国第 ${s.rank} 名` : `全国${pts ? '积分' : '空军'}榜第 ${s.rank.toLocaleString()} 名`;
    const roast = s.prov ? (pts ? '上班摸鱼，为省争光。' : '全省一起空军，也是一种团结。') : pts ? '这些积分，都是带薪攒的。' : '钓鱼人永不空军，只是今天没开张。';
    return `<div class="rshare"><div class="rs-top">摸鱼塘<span>今天空军了吗</span></div>
      <div class="rs-who">${av(me(), 44)}<b>${esc(save.nickname)}</b><span>${myProv}</span></div>
      <div class="rs-big">${fmt(s.v)}</div><div class="rs-line">${scope} · ${line}</div><div class="rs-roast">${roast}</div>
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
    $('rankBox').innerHTML = st.view === 'detail' ? detailHtml() : st.view === 'share' ? shareHtml() : st.view === 'me' ? meHtml() : st.tab === 'fish' ? fishHtml() : listHtml();
  }

  $('rank').addEventListener('click', (e) => {
    if (e.target.id === 'rank') { close(); return; }
    const t = e.target.closest('[data-tab],[data-seg],[data-act],[data-row],[data-color]');
    if (!t) return;
    const d = t.dataset;
    if (d.tab) st.tab = d.tab;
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
