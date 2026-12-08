// 世界布局：哪里是水、哪里能走、路和钓点在哪。只有数据和判断，不涉及画面。
export const POND_R = 14; // 渔场水塘半径
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const SHOP = { x: 11, z: POND_R + 11 }; // 村口小卖部

// 北 = -z。长江自西向东横贯北侧。南岸从西到东五段：芦苇荡、支流河口、村口渔场、老镇、大桥下。
// 江上三处要开船才到得了：江心洲、沉船浅滩、对岸江滩。
export const BOUND = { x0: -450, x1: 450, z0: -90, z1: 72 };
export const bankZ = (x) => -52 + 3 * Math.sin(x / 30); // 长江南岸线
export const FAR_Z = -235; // 长江北岸
export const RIVER_DEEP = 65; // 离岸这么远就算到了深水区
export const PIER_X = 20, PIER_HALF = 1.8, PIER_LEN = 28; // 伸进江里的码头
export const PIER_BZ = bankZ(PIER_X);
export const onPierAt = (x, z) => Math.abs(x - PIER_X) <= PIER_HALF + 0.4 && z < PIER_BZ + 2 && z > PIER_BZ - PIER_LEN - 0.4;

export const WILD = { x: -360, z: -4, r: 9 }; // 芦苇荡深处的野塘
export const STREAM_HW = 3; // 支流小河：从瀑布潭向北流进长江
export const streamX = (z) => -200 + 5 * Math.sin(z / 13);
export const FALL = { x: streamX(48), z: 48, r: 8 }; // 瀑布潭
export const STREAM_BRIDGE_Z = bankZ(-200) + 6;
export const inStream = (x, z, m) => z < FALL.z && z > bankZ(x) - 1 && Math.abs(x - streamX(z)) < STREAM_HW + m;
export const BASIN = { x0: 282, x1: 298, z1: bankZ(290) + 20 }; // 废弃船厂的船坞
export const inBasin = (x, z, m) => x > BASIN.x0 - m && x < BASIN.x1 + m && z < BASIN.z1 + m && z > bankZ(x) - 1;
export const SHED = { x: 316, z: bankZ(290) + 14 };
export const HULL = { x: 268, z: bankZ(268) + 5 };
export const ISLE = { x: -60, z: -150, a: 42, b: 15 }; // 江心洲（椭圆）
export const isleK = (x, z) => Math.hypot((x - ISLE.x) / ISLE.a, (z - ISLE.z) / ISLE.b);
export const LAKE = { x: -74, z: -150, r: 6 }; // 洲上的小湖
export const NORTH = { x0: -250, x1: -100, z0: FAR_Z - 9, z1: FAR_Z - 1 }; // 对岸江滩
export const WRECK = { x: 130, z: -178 };
export const BRIDGE_X = 390;
export const TOWER_Z = [PIER_BZ - 48, FAR_Z + 48];
export const STEPS_X = 215; // 老镇的石阶码头
export const HOUSES = [];
for (let k = 0; k < 6; k++) for (const row of [15, 30]) { const x = 182 + k * 13 + (row === 30 ? 5 : 0); HOUSES.push({ x, z: bankZ(x) + row }); }

// 能上下船的地方：moor=船停的位置，land=人下船后站的位置
export const DOCKS = [
  { moor: [PIER_X + PIER_HALF + 1.6, PIER_BZ - PIER_LEN + 4], land: [PIER_X, PIER_BZ - PIER_LEN + 4] },
  { moor: [-45, -132.5], land: [-45, -138] },
  { moor: [-175, FAR_Z + 3.5], land: [-175, FAR_Z - 1.8] },
  { moor: [STEPS_X, bankZ(STEPS_X) - 4.2], land: [STEPS_X, bankZ(STEPS_X) + 1.6] },
];

// 钓点：走近或者抛进去就算发现。每个钓点都有别处钓不到的鱼，稀有和传说鱼只在钓点出
export const SPOTS = [
  { id: 'pondcore', name: '塘心深窝', water: 'pond', x: 0, z: 0, r: 4.5 },
  { id: 'wild', name: '芦苇野塘', water: 'wild', x: WILD.x, z: WILD.z, r: WILD.r },
  { id: 'fall', name: '瀑布潭', water: 'stream', x: FALL.x, z: FALL.z, r: FALL.r },
  { id: 'steps', name: '石阶回水湾', water: 'river', x: STEPS_X, z: bankZ(STEPS_X) - 9, r: 14 },
  { id: 'basin', name: '废弃船坞', water: 'river', x: 290, z: bankZ(290) + 9, r: 11 },
  { id: 'bridge', name: '桥墩深槽', water: 'river', x: BRIDGE_X, z: bankZ(BRIDGE_X) - 20, r: 20 },
  { id: 'lake', name: '洲心小湖', water: 'wild', x: LAKE.x, z: LAKE.z, r: LAKE.r },
  { id: 'wreck', name: '沉船浅滩', water: 'river', x: WRECK.x, z: WRECK.z, r: 17 },
  { id: 'north', name: '对岸江滩', water: 'river', x: -175, z: FAR_Z + 16, r: 18 },
];
export const spotAt = (x, z) => { for (const sp of SPOTS) if (Math.hypot(x - sp.x, z - sp.z) <= sp.r) return sp.id; return null; };

// 路
export const roadZ = (x) => { const d = Math.abs(x - 290); return bankZ(x) + 6 + (d < 12 ? 22 : d < 28 ? (22 * (28 - d)) / 16 : 0); }; // 沿江步道，绕开船坞
export const RIVER_ROAD = [];
for (let x = -440; x <= 440; x += 10) RIVER_ROAD.push([x, roadZ(x)]);
export const ROADS = [
  [[0, 22], [16, 20], [24, 4], [23, -22], [PIER_X, PIER_BZ + 6]], // 渔场到码头
  RIVER_ROAD,
  [[-360, roadZ(-360)], [-363, -32], [-357, -15]], // 芦苇荡里的栈道
  [[-189, roadZ(-189)], [-188, -20], [-192, 5], [-190, 30], [-193, 41]], // 沿小河去瀑布
  [[172, roadZ(172)], [172, bankZ(172) + 22.5], [262, bankZ(262) + 22.5]], // 老街
];

// 某个点是不是能下钩的水面；返回水域、深度（0=贴岸，1=深水）、所在隐藏钓点
export function waterAt(x, z) {
  let w = null, d;
  if ((d = Math.hypot(x, z)) <= POND_R - 0.4) w = { id: 'pond', depth: 1 - d / POND_R, c: [0, 0, POND_R] };
  else if ((d = Math.hypot(x - WILD.x, z - WILD.z)) <= WILD.r - 0.4) w = { id: 'wild', depth: 1 - d / WILD.r, c: [WILD.x, WILD.z, WILD.r] };
  else if ((d = Math.hypot(x - LAKE.x, z - LAKE.z)) <= LAKE.r - 0.4) w = { id: 'wild', depth: 1 - d / LAKE.r, c: [LAKE.x, LAKE.z, LAKE.r] };
  else if (Math.hypot(x - FALL.x, z - FALL.z) <= FALL.r - 0.4) w = { id: 'stream', depth: 0.2, c: [FALL.x, FALL.z, FALL.r] };
  else if (inStream(x, z, -0.4)) w = { id: 'stream', depth: 0.2, narrow: true };
  else if (inBasin(x, z, -0.4)) w = { id: 'river', depth: 0.15, narrow: true };
  else {
    const off = bankZ(x) - z;
    if (off >= 0.4 && z > FAR_Z + 0.6 && !onPierAt(x, z) && isleK(x, z) > 1.03) w = { id: 'river', depth: clamp(Math.min(off, z - FAR_Z) / RIVER_DEEP, 0, 1) };
  }
  if (w) w.spot = spotAt(x, z);
  return w;
}
// 把一个点收进 w 这片水里（搏鱼时浮漂不能跑上岸）；收不进去返回 null
export function clampToWater(w, x, z, margin) {
  if (w.c) {
    const dx = x - w.c[0], dz = z - w.c[1], l = Math.hypot(dx, dz), m = w.c[2] - margin;
    return l > m ? [w.c[0] + (dx * m) / l, w.c[1] + (dz * m) / l] : [x, z];
  }
  let t = waterAt(x, z);
  if (t && t.id === w.id) return [x, z];
  if (w.id === 'river' && !w.narrow) {
    z = clamp(z, FAR_Z + margin, bankZ(x) - margin);
    t = waterAt(x, z);
    if (t && t.id === 'river') return [x, z];
  }
  return null;
}
export function nearWater(x, z) {
  return Math.hypot(x, z) < POND_R + 6 || z - bankZ(x) < 6 || Math.hypot(x - WILD.x, z - WILD.z) < WILD.r + 6 ||
    Math.hypot(x - FALL.x, z - FALL.z) < FALL.r + 6 || inStream(x, z, 6) || inBasin(x, z, 6);
}
export function distToRoad(x, z) {
  let best = 1e9;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
      best = Math.min(best, Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)));
    }
  }
  return best;
}
// 人能不能站在这个点上
export function landOK(x, z) {
  if (isleK(x, z) < 0.93) return Math.hypot(x - LAKE.x, z - LAKE.z) >= LAKE.r + 0.7; // 江心洲
  if (x >= NORTH.x0 && x <= NORTH.x1 && z >= NORTH.z0 && z <= NORTH.z1) return true; // 对岸江滩
  if (Math.abs(x - PIER_X) <= PIER_HALF && z <= PIER_BZ + 2 && z >= PIER_BZ - PIER_LEN + 0.6) return true; // 码头
  if (x < BOUND.x0 || x > BOUND.x1 || z > BOUND.z1 || z < bankZ(x) + 0.7) return false;
  if (Math.hypot(x, z) < POND_R + 0.7) return false;
  if (Math.hypot(x - WILD.x, z - WILD.z) < WILD.r + 0.7) return false;
  if (Math.hypot(x - FALL.x, z - FALL.z) < FALL.r + 0.7) return false;
  if (Math.abs(x - FALL.x) < 17.5 && z > FALL.z + FALL.r + 0.6) return false; // 瀑布后面的崖壁
  if (inStream(x, z, 0.7) && Math.abs(z - STREAM_BRIDGE_Z) > 1.5) return false; // 小河只能从桥上过
  if (inBasin(x, z, 0.7)) return false;
  if (Math.hypot(x - SHOP.x, z - SHOP.z) < 3.4) return false;
  if (Math.abs(x - SHED.x) < 8.7 && Math.abs(z - SHED.z) < 5.7) return false;
  if (Math.hypot(x - HULL.x, z - HULL.z) < 4.6) return false;
  for (const h of HOUSES) if (Math.abs(x - h.x) < 4.7 && Math.abs(z - h.z) < 3.7) return false;
  return true;
}

// 能卖鱼、买装备的店
export const SHOPS = [
  { x: SHOP.x, z: SHOP.z, r: 8, name: '村口小卖部' },
  { x: HOUSES[0].x, z: HOUSES[0].z, r: 9.5, name: '老镇渔具店' },
];
