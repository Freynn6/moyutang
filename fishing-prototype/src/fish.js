// 鱼与破烂的数据，以及“出什么鱼”的判定。
// 原型阶段在本地判定；正式版这部分搬到服务器，咬钩时由服务器决定。

export const RARITY = [
  null,
  { name: '普通', color: '#8f9a96' },
  { name: '常见', color: '#3fae78' },
  { name: '少见', color: '#3d8bfd' },
  { name: '稀有', color: '#a56bff' },
  { name: '传说', color: '#ff9f1a' },
];

// weight: 出现权重；fakes: 假口次数范围；window: 刺鱼窗口(秒)
// stamina: 搏鱼基础时长(秒)；surge: 冲刺频率 0~1；pull: 鱼持续拉力
// minDepth: 落点至少多深才会出现（0=岸边，1=塘心）；maxDepth: 最深到哪（只在岸边缓流活动的鱼）
// where: 出现在哪片水域（pond=渔场水塘，river=长江，wild=野塘和洲心小湖，stream=支流小河）
// spots: 只在钓点才出的鱼，值是它可能待的几个钓点（按习性挑的）。每天零点重新抽一次今天待在哪个，见 spotOf()。
//        稀有和传说鱼全部是钓点鱼，普通水域最高只出少见
// protect: 国家保护鱼类，钓到后自动放流
export const FISH = [
  { id: 'baitiao', name: '白条', rarity: 1, wMin: 0.02, wMax: 0.2, weight: 24, fakes: [0, 0], window: 1.2, stamina: 4, surge: 0, pull: 0.0, minDepth: 0, where: ['pond', 'river', 'wild', 'stream'], maxDepth: 0.5 },
  { id: 'jiyu', name: '鲫鱼', rarity: 1, wMin: 0.1, wMax: 1.2, weight: 28, fakes: [0, 1], window: 1.1, stamina: 6, surge: 0.15, pull: 0.02, minDepth: 0, where: ['pond', 'river', 'wild', 'stream'], maxDepth: 0.25 },
  { id: 'maisui', name: '麦穗鱼', rarity: 1, wMin: 0.005, wMax: 0.03, weight: 14, fakes: [0, 1], window: 1.2, stamina: 3, surge: 0, pull: 0.0, minDepth: 0, where: ['pond', 'wild'] },
  { id: 'niqiu', name: '泥鳅', rarity: 1, wMin: 0.01, wMax: 0.1, weight: 10, fakes: [0, 1], window: 1.1, stamina: 4, surge: 0.2, pull: 0.01, minDepth: 0, where: ['pond', 'wild'] },
  { id: 'luofei', name: '罗非鱼', rarity: 1, wMin: 0.2, wMax: 1.5, weight: 14, fakes: [0, 1], window: 1.1, stamina: 7, surge: 0.3, pull: 0.03, minDepth: 0, where: ['pond'] },
  { id: 'liyu', name: '鲤鱼', rarity: 2, wMin: 0.5, wMax: 8, weight: 18, fakes: [0, 2], window: 1.0, stamina: 11, surge: 0.4, pull: 0.05, minDepth: 0.1, where: ['pond', 'river', 'wild'] },
  { id: 'caoyu', name: '草鱼', rarity: 2, wMin: 1, wMax: 12, weight: 14, fakes: [1, 2], window: 1.0, stamina: 14, surge: 0.5, pull: 0.06, minDepth: 0.15, where: ['pond', 'river'] },
  { id: 'bianyu', name: '鳊鱼', rarity: 2, wMin: 0.3, wMax: 2.5, weight: 10, fakes: [0, 2], window: 1.0, stamina: 9, surge: 0.3, pull: 0.04, minDepth: 0.1, where: ['pond', 'river'] },
  { id: 'bailian', name: '白鲢', rarity: 2, wMin: 1, wMax: 10, weight: 9, fakes: [1, 2], window: 1.0, stamina: 14, surge: 0.5, pull: 0.07, minDepth: 0.25, where: ['pond', 'river'] },
  { id: 'heiyu', name: '黑鱼', rarity: 3, wMin: 0.5, wMax: 6, weight: 7, fakes: [1, 3], window: 0.8, stamina: 14, surge: 0.8, pull: 0.08, minDepth: 0.2, where: ['pond', 'wild'] },
  { id: 'hualian', name: '花鲢', rarity: 3, wMin: 2, wMax: 20, weight: 6, fakes: [1, 2], window: 0.9, stamina: 20, surge: 0.55, pull: 0.1, minDepth: 0.35, where: ['pond', 'river'] },
  { id: 'huangshan', name: '黄鳝', rarity: 3, wMin: 0.1, wMax: 0.8, weight: 5, fakes: [1, 3], window: 0.8, stamina: 9, surge: 0.6, pull: 0.05, minDepth: 0.1, where: ['pond', 'wild'] },
  { id: 'jinli', name: '锦鲤', rarity: 4, wMin: 1, wMax: 9, weight: 6, fakes: [2, 4], window: 0.7, stamina: 18, surge: 0.75, pull: 0.08, minDepth: 0.4, where: [], spots: ['lake', 'pondcore', 'wild'] },
  { id: 'jiayu', name: '甲鱼', rarity: 4, wMin: 0.5, wMax: 4, weight: 6, fakes: [2, 3], window: 0.75, stamina: 16, surge: 0.4, pull: 0.12, minDepth: 0.3, where: [], spots: ['wild', 'lake', 'pondcore', 'basin'] },
  { id: 'qingyuwang', name: '青鱼王', rarity: 5, wMin: 15, wMax: 60, weight: 3, fakes: [3, 5], window: 0.6, stamina: 34, surge: 1, pull: 0.14, minDepth: 0.6, where: [], spots: ['pondcore', 'wild', 'lake'] },
  // 长江：水大流急，鱼普遍更能冲；稀有的都在深水，得上码头才够得着
  { id: 'makou', name: '马口', rarity: 1, wMin: 0.03, wMax: 0.3, weight: 22, fakes: [0, 1], window: 1.0, stamina: 5, surge: 0.3, pull: 0.03, minDepth: 0, where: ['stream'] },
  { id: 'pangpi', name: '鳑鲏', rarity: 1, wMin: 0.005, wMax: 0.03, weight: 12, fakes: [0, 1], window: 1.2, stamina: 3, surge: 0, pull: 0.0, minDepth: 0, where: ['pond', 'wild'] },
  { id: 'chuandingzi', name: '船钉子', rarity: 1, wMin: 0.02, wMax: 0.2, weight: 20, fakes: [0, 1], window: 1.1, stamina: 4, surge: 0.1, pull: 0.01, minDepth: 0, where: ['river'] },
  { id: 'huangweigu', name: '黄尾鲴', rarity: 1, wMin: 0.1, wMax: 0.8, weight: 16, fakes: [0, 1], window: 1.0, stamina: 6, surge: 0.3, pull: 0.03, minDepth: 0.05, where: ['river'] },
  { id: 'huangsang', name: '黄辣丁', rarity: 1, wMin: 0.05, wMax: 0.5, weight: 16, fakes: [0, 1], window: 1.0, stamina: 6, surge: 0.3, pull: 0.03, minDepth: 0, where: ['river'] },
  { id: 'nianyu', name: '鲶鱼', rarity: 2, wMin: 0.5, wMax: 10, weight: 12, fakes: [1, 2], window: 1.0, stamina: 14, surge: 0.45, pull: 0.08, minDepth: 0.15, where: ['river'] },
  { id: 'chiyanzun', name: '赤眼鳟', rarity: 2, wMin: 0.3, wMax: 3, weight: 9, fakes: [0, 2], window: 0.95, stamina: 10, surge: 0.6, pull: 0.05, minDepth: 0.1, where: ['river'] },
  { id: 'tongyu', name: '铜鱼', rarity: 2, wMin: 0.3, wMax: 2.5, weight: 8, fakes: [1, 2], window: 1.0, stamina: 10, surge: 0.4, pull: 0.05, minDepth: 0.2, where: ['river'] },
  { id: 'qiaozui', name: '翘嘴', rarity: 3, wMin: 0.5, wMax: 9, weight: 8, fakes: [1, 3], window: 0.75, stamina: 15, surge: 0.9, pull: 0.07, minDepth: 0.25, where: ['river'] },
  { id: 'wuchangyu', name: '武昌鱼', rarity: 3, wMin: 0.3, wMax: 3, weight: 7, fakes: [1, 2], window: 0.9, stamina: 11, surge: 0.4, pull: 0.05, minDepth: 0.2, where: ['river'] },
  { id: 'hongwei', name: '红尾鲌', rarity: 3, wMin: 0.5, wMax: 8, weight: 6, fakes: [1, 3], window: 0.8, stamina: 14, surge: 0.8, pull: 0.07, minDepth: 0.3, where: ['river'] },
  { id: 'jiangtuan', name: '江团', rarity: 3, wMin: 0.5, wMax: 8, weight: 5, fakes: [1, 3], window: 0.85, stamina: 16, surge: 0.5, pull: 0.1, minDepth: 0.4, where: ['river'] },
  { id: 'qingyu', name: '青鱼', rarity: 3, wMin: 3, wMax: 40, weight: 4, fakes: [1, 3], window: 0.85, stamina: 24, surge: 0.6, pull: 0.12, minDepth: 0.5, where: ['river'] },
  { id: 'guiyu', name: '鳜鱼', rarity: 4, wMin: 0.3, wMax: 5, weight: 9, fakes: [2, 4], window: 0.7, stamina: 16, surge: 0.8, pull: 0.08, minDepth: 0.4, where: [], spots: ['steps', 'basin', 'bridge', 'wreck'] },
  { id: 'ganyu', name: '鳡鱼', rarity: 4, wMin: 3, wMax: 40, weight: 9, fakes: [2, 4], window: 0.65, stamina: 26, surge: 1, pull: 0.12, minDepth: 0.6, where: [], spots: ['wreck', 'north', 'bridge'] },
  { id: 'manli', name: '鳗鲡', rarity: 4, wMin: 0.3, wMax: 4, weight: 6, fakes: [2, 4], window: 0.7, stamina: 17, surge: 0.9, pull: 0.07, minDepth: 0.5, where: [], spots: ['fall', 'basin', 'steps', 'wreck'] },
  { id: 'daoyu', name: '长江刀鱼', rarity: 4, wMin: 0.05, wMax: 0.3, weight: 9, fakes: [2, 4], window: 0.6, stamina: 8, surge: 0.7, pull: 0.03, minDepth: 0.5, where: [], spots: ['north', 'steps', 'wreck'] },
  { id: 'yanzhiyu', name: '胭脂鱼', rarity: 4, wMin: 1, wMax: 20, weight: 9, fakes: [2, 4], window: 0.7, stamina: 22, surge: 0.6, pull: 0.1, minDepth: 0.6, where: [], spots: ['basin', 'north', 'steps', 'bridge'], protect: true },
  { id: 'shiyu', name: '鲥鱼', rarity: 5, wMin: 0.5, wMax: 3.5, weight: 3, fakes: [3, 5], window: 0.55, stamina: 18, surge: 1, pull: 0.08, minDepth: 0.75, where: [], spots: ['north', 'wreck'], protect: true },
  { id: 'dakounian', name: '大口鲶', rarity: 5, wMin: 8, wMax: 45, weight: 3, fakes: [3, 5], window: 0.6, stamina: 36, surge: 0.9, pull: 0.16, minDepth: 0.7, where: [], spots: ['wreck', 'bridge', 'basin'] },
  { id: 'zhonghuaxun', name: '中华鲟', rarity: 5, wMin: 30, wMax: 250, weight: 2, fakes: [3, 5], window: 0.6, stamina: 42, surge: 0.7, pull: 0.18, minDepth: 0.9, where: [], spots: ['bridge', 'wreck', 'north'], protect: true },
  // 隐藏钓点的专属鱼：只有抛进对应钓点的范围才会出
  { id: 'douyu', name: '中华斗鱼', rarity: 3, wMin: 0.005, wMax: 0.02, weight: 10, fakes: [1, 2], window: 0.85, stamina: 5, surge: 0.5, pull: 0.01, minDepth: 0, where: [], spots: ['wild', 'lake'] },
  { id: 'xishiban', name: '溪石斑', rarity: 3, wMin: 0.03, wMax: 0.3, weight: 10, fakes: [1, 2], window: 0.8, stamina: 7, surge: 0.7, pull: 0.03, minDepth: 0, where: [], spots: ['fall'] },
  { id: 'qingbo', name: '青波', rarity: 4, wMin: 0.5, wMax: 6, weight: 18, fakes: [2, 4], window: 0.7, stamina: 18, surge: 0.8, pull: 0.09, minDepth: 0, where: [], spots: ['steps', 'bridge', 'north'] },
  { id: 'tubuyu', name: '土步鱼', rarity: 3, wMin: 0.03, wMax: 0.25, weight: 22, fakes: [1, 3], window: 0.85, stamina: 6, surge: 0.3, pull: 0.03, minDepth: 0, where: [], spots: ['basin', 'steps', 'fall'] },
  { id: 'changjiangxun', name: '长江鲟', rarity: 5, wMin: 5, wMax: 30, weight: 7, fakes: [3, 5], window: 0.6, stamina: 32, surge: 0.8, pull: 0.15, minDepth: 0, where: [], spots: ['bridge', 'wreck', 'north'], protect: true },
  { id: 'yinyu', name: '银鱼', rarity: 3, wMin: 0.003, wMax: 0.015, weight: 10, fakes: [1, 2], window: 0.8, stamina: 4, surge: 0.4, pull: 0.0, minDepth: 0, where: [], spots: ['lake', 'wild', 'pondcore'] },
  { id: 'hetun', name: '河豚', rarity: 4, wMin: 0.2, wMax: 1.5, weight: 18, fakes: [2, 4], window: 0.7, stamina: 13, surge: 0.6, pull: 0.06, minDepth: 0, where: [], spots: ['wreck', 'north'] },
  { id: 'yuankoutongyu', name: '圆口铜鱼', rarity: 4, wMin: 0.3, wMax: 3, weight: 18, fakes: [2, 4], window: 0.7, stamina: 15, surge: 0.7, pull: 0.07, minDepth: 0, where: [], spots: ['north', 'bridge', 'steps'], protect: true },
];

export const JUNK = [
  { id: 'tuoxie', name: '拖鞋', weight: 40, desc: '左脚的。右脚还在塘里。' },
  { id: 'suliaodai', name: '塑料袋', weight: 35, desc: '里面有半袋塘水。' },
  { id: 'yilaguan', name: '易拉罐', weight: 20, desc: '上一位空军留下的。' },
  { id: 'danche', name: '共享单车', weight: 5, desc: '还能扫码，但没人敢骑。' },
  { id: 'piaoliuping', name: '漂流瓶', weight: 12, desc: '里面的纸条写着：别钓了，回去上班。' },
];

const NO_BITE_CHANCE = 0.12;
const JUNK_CHANCE = 0.1;

function pick(list, weightOf) {
  let total = 0;
  for (const it of list) total += weightOf(it);
  let r = Math.random() * total;
  for (const it of list) {
    r -= weightOf(it);
    if (r <= 0) return it;
  }
  return list[list.length - 1];
}

function randInt(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

// depth01: 落点深度，0=贴岸，1=塘心。越深，少见以上的鱼权重越高。
// ── 钓点鱼每天换地方 ──
// 按日期固定：同一天所有人看到的分布一样（正式版由服务器下发）。dayShift 只给测试预览用。
let dayShift = 0;
export function shiftDay(n) { dayShift = n; }
const dayId = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5) + dayShift;
const mix = (day, id) => { let h = (day * 2654435761) >>> 0; for (const c of id) h = (Math.imul(h ^ c.charCodeAt(0), 16777619)) >>> 0; return h; };
let spotCache = { day: null, map: null };
function dailySpots() {
  const day = dayId();
  if (spotCache.day === day) return spotCache.map;
  const list = FISH.filter((f) => f.spots), map = new Map(), count = {};
  for (const f of list) { const sp = f.spots[mix(day, f.id) % f.spots.length]; map.set(f.id, sp); count[sp] = (count[sp] || 0) + 1; }
  // 保证每个钓点当天至少有一种：空着的钓点，从鱼最多的钓点里调一种能来的过来
  for (const sp of [...new Set(list.flatMap((f) => f.spots))].sort()) {
    if (count[sp]) continue;
    const mover = list.filter((f) => f.spots.includes(sp) && count[map.get(f.id)] > 1)
      .sort((a, b) => count[map.get(b.id)] - count[map.get(a.id)] || mix(day, a.id) - mix(day, b.id))[0];
    if (!mover) continue;
    count[map.get(mover.id)]--; map.set(mover.id, sp); count[sp] = 1;
  }
  spotCache = { day, map };
  return map;
}
// 这种鱼今天在哪个钓点（不是钓点鱼返回 null）
export const spotOf = (f) => (f.spots ? dailySpots().get(f.id) : null);

// 某种鱼在这个落点的出现权重（0 = 不会出）。出鱼判定和概率表都用它，保证两边一致。
// maxDepth 只管长江：有些鱼在江里只待在岸边缓流
function fishWeight(f, depth01, waterId, spotId, bait, mult) {
  const inPool = f.spots ? spotOf(f) === spotId
    : f.where.includes(waterId) && depth01 >= f.minDepth && (waterId !== 'river' || f.maxDepth === undefined || depth01 <= f.maxDepth);
  if (!inPool) return 0;
  return mult(f) * f.weight * (f.rarity >= 3 && !f.spots ? 0.4 + 1.8 * depth01 : 1) * (f.rarity >= 3 ? 1 + 0.25 * bait : 1);
}

// 一片水域里每种鱼的大致概率：从岸边到深水均匀取 20 个落点求平均。给了 spotId 就算上那个钓点的专属鱼
// depths: 指定用哪些落点深度来平均（钓点用它自己范围内真实的深度）；不给就从岸边到深水均匀取 20 个
export function catchTable(waterId, bait = 0, mult = () => 1, noBiteAdd = 0, spotId = null, depths = null) {
  const noBite = Math.max(0.02, NO_BITE_CHANCE - 0.02 * bait + noBiteAdd), hook = 1 - noBite - JUNK_CHANCE;
  const acc = new Map();
  let empty = 0;
  const ds = depths && depths.length ? depths : Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20);
  const N = ds.length;
  for (const depth of ds) {
    const ws = FISH.map((f) => [f, fishWeight(f, depth, waterId, spotId, bait, mult)]).filter(([, w]) => w > 0);
    const total = ws.reduce((a, [, w]) => a + w, 0);
    if (!total) { empty += 1 / N; continue; }
    for (const [f, w] of ws) acc.set(f, (acc.get(f) || 0) + w / total / N);
  }
  return {
    none: noBite + hook * empty,
    junk: JUNK_CHANCE,
    fish: [...acc].map(([fish, q]) => ({ fish, p: q * hook })).sort((a, b) => b.p - a.p),
  };
}

// bait: 饵料档位 0~4。越好的饵空等越少，少见以上的鱼越爱咬
// mult(fish): 时间和天气对这种鱼的倍数（0=这时候不出）；noBiteAdd: 天气对空等概率的增减
export function rollCatch(depth01, waterId = 'pond', spotId = null, bait = 0, mult = () => 1, noBiteAdd = 0) {
  const r = Math.random(), noBite = Math.max(0.02, NO_BITE_CHANCE - 0.02 * bait + noBiteAdd);
  if (r < noBite) return { kind: 'none' };
  if (r < noBite + JUNK_CHANCE) {
    const item = pick(JUNK, (j) => j.weight);
    return { kind: 'junk', item, fakes: randInt(0, 1), window: 1.1, stamina: 3, surge: 0, pull: 0 };
  }
  const live = FISH.map((f) => [f, fishWeight(f, depth01, waterId, spotId, bait, mult)]).filter(([, w]) => w > 0);
  if (!live.length) return { kind: 'none' };
  const fish = pick(live, ([, w]) => w)[0];
  return makeRoll(fish, Math.pow(Math.random(), 2.2)); // 大个体少见
}

// 指定鱼种和个头（0~1），生成这一条鱼的全部参数
export function makeRoll(fish, size01) {
  const kg = fish.wMin + (fish.wMax - fish.wMin) * size01;
  return {
    kind: 'fish', fish, kg, cm: 38 * Math.cbrt(kg), size01,
    fakes: randInt(fish.fakes[0], fish.fakes[1]),
    window: fish.window,
    stamina: fish.stamina * (0.7 + 0.9 * size01) * (fish.rarity <= 2 ? 0.8 : 1), // 普通鱼拉得快一点，节奏不拖
    surge: fish.surge,
    pull: fish.pull,
  };
}

export const ROAST = {
  shore: ['鱼在水里，不在岸上。', '这一竿，钓的是草皮。', '地球也算一条大鱼。'],
  nobite: ['鱼今天集体请假。', '等了个寂寞。', '打窝的钱比鱼贵。'],
  early: ['手比鱼急。', '鱼只是路过看看，你就掀了桌子。', '那是试探，不是邀请。'],
  late: ['鱼吃饱了，谢谢款待。', '免费自助餐，鱼给了五星好评。', '你发呆的时候，鱼在干饭。'],
  snap: ['线断了，面子也断了。', '大力出奇迹，这次出的是事故。', '鱼带着你的钩回家炫耀去了。'],
  unhook: ['你松手的样子，像极了放生。', '鱼：感谢不杀之恩。', '太温柔了，鱼自己走了。'],
  junk: ['也算没白来。', '环保志愿者上线。', '塘主应该给你发工资。'],
};

export const FAIL_TITLE = {
  shore: '抛到岸上了',
  nobite: '等了一轮没口',
  early: '提竿早了',
  late: '鱼咬了没提竿',
  snap: '断线了',
  unhook: '脱钩了',
  junk: '钓到了破烂',
};
