// 经济：鱼值多少钱、装备有哪些、装备怎么影响钓鱼。
// 原型阶段在本地计算；正式版价格和结算搬到服务器。

export const CREEL_MAX = 30; // 鱼护最多装多少条

// 每档稀有度：每公斤单价、保底价
const PRICE = [null, [6, 2], [10, 5], [22, 15], [60, 50], [200, 300]];
export function priceOf(fish, kg) {
  const [perKg, flat] = PRICE[fish.rarity];
  return Math.max(1, Math.round(perKg * Math.pow(kg, 0.85) + flat));
}

// 四类装备各 5 档，第 0 档是开局自带的
const COST = [0, 80, 300, 1000, 3500];
export const GEAR = {
  rod: { name: '鱼竿', effect: '张力条的绿区更宽，更好控', tiers: ['竹竿', '玻璃钢竿', '碳素竿', '高碳竿', '大师定制竿'], cost: COST },
  line: { name: '鱼线', effect: '在红区能多撑一会儿才断', tiers: ['1 号尼龙线', '3 号尼龙线', '碳线', 'PE 编织线', '大力马线'], cost: COST },
  reel: { name: '渔轮', effect: '收线更快，鱼更快没力气', tiers: ['手摇小轮', '纺车轮', '水滴轮', '鼓轮', '电绞轮'], cost: COST },
  bait: { name: '饵料', effect: '空等更少，好鱼更爱咬', tiers: ['面团', '红蚯蚓', '商品饵', '活虾', '秘制老坛饵'], cost: [0, 60, 250, 800, 3000] },
};
export const GEAR_KEYS = ['rod', 'line', 'reel', 'bait'];

// 当前装备换算成钓鱼时用的数值
export function gearStats(g) {
  return {
    greenLo: 0.4 - 0.03 * g.rod, // 绿区下沿
    greenHi: 0.72 + 0.02 * g.rod, // 绿区上沿
    snapTime: 0.9 + 0.25 * g.line, // 红区里撑多久断线（秒）
    drain: 1 + 0.12 * g.reel, // 鱼掉体力的速度倍数
    bait: g.bait, // 饵料档位，出鱼判定时用
  };
}

// 积分：排行榜比的就是它。由鱼的种类（稀有度）和这一条的重量决定——同一种鱼，个头越大分越高。
// 这条换算规则不对玩家公开，玩家只看得到每种鱼的积分范围。
const POINT_BASE = [0, 10, 25, 60, 150, 500];
export function pointsOf(fish, kg) {
  const size = Math.max(0, Math.min(1, (kg - fish.wMin) / (fish.wMax - fish.wMin)));
  return Math.round(POINT_BASE[fish.rarity] * (0.5 + size));
}
export const pointsRange = (fish) => [Math.round(POINT_BASE[fish.rarity] * 0.5), Math.round(POINT_BASE[fish.rarity] * 1.5)];
