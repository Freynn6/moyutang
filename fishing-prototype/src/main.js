import * as THREE from 'three';
import { FISH, RARITY, rollCatch, makeRoll, catchTable, shiftDay, ROAST, FAIL_TITLE } from './fish.js';
import { makeFishModel, setSilhouette } from './fishmodel.js';
import { CREEL_MAX, priceOf, pointsOf, gearStats } from './economy.js';
import { initPanel } from './panel.js';
import { initRank, weekId } from './rank.js';
import { CAPITALS, WEATHER_NAME, BAND_NAME, timeBand, fetchWeather, fishFactor, biteFactor, noBiteDelta, fishReport } from './env.js';
import {
  BASIN, BOUND, BRIDGE_X, DOCKS, FALL, FAR_Z, HOUSES, HULL, ISLE, LAKE, NORTH, PIER_BZ, PIER_HALF, PIER_LEN, PIER_X, POND_R, RIVER_DEEP, RIVER_ROAD, ROADS, SHED, SHOP, SHOPS, SPOTS, STEPS_X, STREAM_BRIDGE_Z, STREAM_HW, TOWER_Z, WILD, WRECK, bankZ, clamp, clampToWater, distToRoad, inBasin, inStream, isleK, landOK, nearWater, onPierAt, roadZ, spotAt, streamX, waterAt,
} from './world.js';

// ───────────────────────── 常量 ─────────────────────────
const CAST_MIN = 4;
const CAST_MAX = 36;
const WALK_SPEED = 5.5;

// 张力条分区（与 index.html 里的渐变一致）
const Z_SLACK = 0.12; // 低于此值：太松，会脱钩
const Z_RED = 0.88; // 高于此值：要断线
const UNHOOK_TIME = 1.2;

const S = { IDLE: 0, CHARGE: 1, FLY: 2, WAIT: 3, BITE: 4, FIGHT: 5, RESULT: 6, SHOW: 7 }; // SHOW = 上鱼的演出

const $ = (id) => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];
const isTouch = matchMedia('(pointer: coarse)').matches;

// 固定种子的随机数，保证每次打开场景布置一样
let seed = 20261123;
function srand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

// ───────────────────────── 存档（原型阶段放本地） ─────────────────────────
const SAVE_KEY = 'moyutang_proto_v1';
const save = Object.assign(
  { caught: 0, skunk: 0, streak: 0, maxStreak: 0, records: {}, junk: {}, best: null, tutorialDone: false, spots: {}, fog: '', coins: 0, earned: 0, creel: [], counts: {}, gear: { rod: 0, line: 0, reel: 0, bait: 0 }, province: '湖北', provinceSet: false,
    nickname: '钓鱼佬' + Math.floor(1000 + Math.random() * 9000), avatarColor: Math.floor(Math.random() * 8), avatarImg: '', week: null, points: 0 },
  JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'),
);
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 隐私模式下忽略 */ }
}
// 本周成绩（周一 0 点清零），排行榜的周榜用
function thisWeek() {
  const id = weekId();
  if (!save.week || save.week.id !== id) save.week = { id, best: null, skunk: 0, maxStreak: 0, points: 0 };
  return save.week;
}
const jin = (kg) => (kg * 2).toFixed(2) + ' 斤';
function refreshHud() {
  $('sCaught').textContent = save.caught;
  $('sSkunk').textContent = save.skunk;
  $('sStreak').textContent = save.streak;
  $('sPts').textContent = save.points.toLocaleString();
  $('sCoin').textContent = save.coins;
  $('bagBtn').textContent = `背包 ${save.creel.length}/${CREEL_MAX}`;
  $('sSpots').textContent = `${SPOTS.filter((sp) => save.spots[sp.id]).length}/${SPOTS.length}`;
}

// ───────────────────────── 渲染器与场景 ─────────────────────────
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));

const scene = new THREE.Scene();
const SKY = new THREE.Color('#a9d8ea');
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 90, 560); // 雾拉远，才能看见对岸的山和江上的桥

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);

const hemi = new THREE.HemisphereLight('#eaf6ff', '#6f8f5a', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3d6', 1.6);
sun.position.set(30, 50, 20);
scene.add(sun);

const flat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });

// 地面
const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), flat('#8cc071'));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// 水面着色器：色带流动 + 岸边泡沫。aEdge 是每个顶点离岸的程度（0=水心，1=岸边）
const uTime = { value: 0 };
const uDim = { value: 1 }; // 天色：夜里和阴雨天水面变暗
// 水面是自己写的着色器，不会自动起雾，这里手动把远处的水融进天色里
const uFogColor = { value: new THREE.Vector3(0.66, 0.85, 0.92) }, uFogNear = { value: 90 }, uFogFar = { value: 560 };
function makeWaterMat(flow, deep = [0.13, 0.42, 0.55], shallow = [0.33, 0.7, 0.74], scale = 1) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime, uDim, uFogColor, uFogNear, uFogFar, uFlow: { value: flow }, uScale: { value: scale },
      uDeep: { value: new THREE.Vector3(...deep) }, uShallow: { value: new THREE.Vector3(...shallow) },
    },
    vertexShader: /* glsl */ `
      attribute float aEdge;
      varying float vEdge; varying vec2 vW; varying float vDepth;
      void main() {
        vEdge = aEdge;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xz;
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime; uniform float uFlow; uniform float uScale;
      uniform vec3 uDeep; uniform vec3 uShallow; uniform float uDim;
      uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
      varying float vEdge; varying vec2 vW; varying float vDepth;
      void main() {
        vec2 p = (vW - vec2(uTime * uFlow, 0.0)) * uScale;
        vec3 col = mix(uDeep, uShallow, smoothstep(0.35, 1.0, vEdge));
        float w = sin(p.x * 1.3 + uTime * 1.1) * sin(p.y * 1.1 - uTime * 0.8);
        float band = smoothstep(0.82, 0.9, sin(p.x * 0.8 + p.y * 0.55 + uTime * 0.6 + w * 1.5));
        col += band * 0.07;
        float glint = smoothstep(0.985, 1.0, sin(p.x * 3.1 + uTime * 1.7) * sin(p.y * 2.7 - uTime * 1.3));
        col += glint * 0.25;
        float foam = smoothstep(0.94, 0.975, vEdge + 0.015 * sin(vW.x * 1.7 + vW.y * 1.3 + uTime * 1.6));
        col = mix(col, vec3(0.93, 0.97, 0.96), foam * 0.75);
        gl_FragColor = vec4(mix(col * uDim, uFogColor, smoothstep(uFogNear, uFogFar, vDepth)), 1.0);
      }`,
  });
}

// 渔场水塘
const bank = new THREE.Mesh(new THREE.RingGeometry(POND_R - 0.2, POND_R + 1.4, 48), flat('#c9b98a'));
bank.rotation.x = -Math.PI / 2;
bank.position.y = 0.03;
scene.add(bank);
const pondGeo = new THREE.CircleGeometry(POND_R, 64);
{
  const pos = pondGeo.attributes.position, e = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) e[i] = Math.hypot(pos.getX(i), pos.getY(i)) / POND_R;
  pondGeo.setAttribute('aEdge', new THREE.BufferAttribute(e, 1));
}
const water = new THREE.Mesh(pondGeo, makeWaterMat(0));
water.rotation.x = -Math.PI / 2;
water.position.y = 0.06;
scene.add(water);

// 长江：从南岸线一直铺到北岸，东西两头伸进雾里看不到尽头
{
  const xs = [];
  for (let x = -1050; x <= 1050; x += 10) xs.push(x);
  const rows = [[0, 1], [-2.5, 0.8], [-RIVER_DEEP, 0], [null, 0]]; // [离岸距离, aEdge]
  const wp = [], we = [], wi = [], bp = [], bi = [];
  xs.forEach((x, i) => {
    const b = bankZ(x);
    for (const [off, e] of rows) { wp.push(x, 0.06, off === null ? FAR_Z : b + off); we.push(e); }
    bp.push(x, 0.03, b - 1, x, 0.03, b + 3.5); // 江滩
    if (i < xs.length - 1) {
      for (let r = 0; r < 3; r++) {
        const a = i * 4 + r, c = a + 4;
        wi.push(a, a + 1, c, a + 1, c + 1, c);
      }
      const c = i * 2, d = c + 2;
      bi.push(c, c + 1, d, c + 1, d + 1, d);
    }
  });
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  rg.setAttribute('aEdge', new THREE.Float32BufferAttribute(we, 1));
  rg.setIndex(wi);
  // 江水偏黄绿、带泥沙，波纹比水塘大，自西向东流
  const river = new THREE.Mesh(rg, makeWaterMat(3.2, [0.16, 0.39, 0.42], [0.55, 0.62, 0.47], 0.45));
  river.frustumCulled = false;
  scene.add(river);
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bg.setIndex(bi);
  bg.computeVertexNormals();
  const rbank = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: '#c9b98a', side: THREE.DoubleSide }));
  rbank.frustumCulled = false;
  scene.add(rbank);
}

// 土路：每条路铺成一条带子，所有路合成一个模型
{
  const pos = [], idx = [];
  for (const road of ROADS) {
    const base = pos.length / 3;
    road.forEach(([x, z], i) => {
      const [px, pz] = road[Math.max(0, i - 1)], [qx, qz] = road[Math.min(road.length - 1, i + 1)];
      const tx = qx - px, tz = qz - pz, tl = Math.hypot(tx, tz) || 1;
      const nx = (-tz / tl) * 1.3, nz = (tx / tl) * 1.3;
      pos.push(x + nx, 0.045, z + nz, x - nx, 0.045, z - nz);
      if (i < road.length - 1) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const roads = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#d9c9a0', side: THREE.DoubleSide }));
  roads.frustumCulled = false;
  scene.add(roads);
}

// 码头：一条伸进江里的栈桥
{
  const conc = flat('#b9b4a6'), wood = flat('#9a7447');
  const len = PIER_LEN + 4, midZ = PIER_BZ + 2 - len / 2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(PIER_HALF * 2 + 0.8, 0.3, len), conc);
  deck.position.set(PIER_X, 0.3, midZ);
  scene.add(deck);
  for (const sx of [-1, 1]) {
    for (let k = 0; k <= 8; k++) {
      const pz = PIER_BZ - k * (PIER_LEN / 8);
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 6), wood); // 桩子，顶上露出一截
      pile.position.set(PIER_X + sx * (PIER_HALF + 0.3), 0.1, pz);
      scene.add(pile);
    }
  }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6), flat('#4a5560'));
  lamp.position.set(PIER_X + PIER_HALF, 2, PIER_BZ - PIER_LEN + 0.6);
  const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3c4' }));
  lampHead.position.set(PIER_X + PIER_HALF, 3.7, PIER_BZ - PIER_LEN + 0.6);
  scene.add(lamp, lampHead);
}

// 对岸：两层远山 + 一小片江城
{
  for (let i = 0; i < 50; i++) {
    const h = 55 + srand() * 55;
    const m = new THREE.Mesh(new THREE.ConeGeometry(48 + srand() * 28, h, 6), flat(srand() > 0.5 ? '#6f9f8f' : '#679688'));
    m.position.set(-1080 + i * 44 + srand() * 20, h / 2 - 2, FAR_Z - 55 - srand() * 30);
    m.rotation.y = srand() * 6;
    scene.add(m);
  }
  for (let i = 0; i < 25; i++) {
    const h = 120 + srand() * 80;
    const m = new THREE.Mesh(new THREE.ConeGeometry(95 + srand() * 40, h, 6), flat('#86aeb0'));
    m.position.set(-1100 + i * 92 + srand() * 30, h / 2 - 2, FAR_Z - 170 - srand() * 40);
    m.rotation.y = srand() * 6;
    scene.add(m);
  }
  const city = [];
  for (let i = 0; i < 22; i++) city.push({ x: -250 + i * 8 + srand() * 4, z: FAR_Z - 17 - srand() * 22, w: 6 + srand() * 7, h: 12 + srand() * srand() * 46 });
  const cityGeo = new THREE.BoxGeometry(1, 1, 1); cityGeo.translate(0, 0.5, 0);
  const cm = new THREE.InstancedMesh(cityGeo, flat('#c9d2d3'), city.length);
  const d = new THREE.Object3D();
  city.forEach((b, i) => { d.position.set(b.x, 0, b.z); d.scale.set(b.w, b.h, b.w); d.updateMatrix(); cm.setMatrixAt(i, d.matrix); });
  cm.frustumCulled = false;
  scene.add(cm);
}

// 长江大桥：下游的一座斜拉桥，南岸可以走到桥底下
{
  const BX = BRIDGE_X, DECK_Y = 26, TOP_Y = 92;
  const z0 = PIER_BZ + 22, z1 = FAR_Z - 40;
  const red = flat('#d9573f'), grey = flat('#c8cdd0');
  const deck = new THREE.Mesh(new THREE.BoxGeometry(11, 1.8, z0 - z1), grey);
  deck.position.set(BX, DECK_Y, (z0 + z1) / 2);
  scene.add(deck);
  const towers = TOWER_Z;
  const cable = [];
  for (const tz of towers) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, TOP_Y, 3.2), red);
      leg.position.set(BX + sx * 7, TOP_Y / 2, tz);
      scene.add(leg);
      for (let k = 1; k <= 8; k++) {
        for (const dir of [-1, 1]) cable.push(BX + sx * 6, TOP_Y - 4 - k * 2.2, tz, BX + sx * 5.2, DECK_Y + 1, tz + dir * k * 5.4);
      }
    }
    for (const y of [DECK_Y - 6, TOP_Y - 18, TOP_Y - 2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(16.6, 3, 3), red);
      beam.position.set(BX, y, tz);
      scene.add(beam);
    }
  }
  for (let z = z0 - 8; z > z1; z -= 26) {
    if (towers.some((tz) => Math.abs(z - tz) < 46)) continue;
    if (z < towers[0] && z > towers[1]) continue; // 主跨下面不立墩，船要过
    const p = new THREE.Mesh(new THREE.BoxGeometry(5, DECK_Y, 3), grey);
    p.position.set(BX, DECK_Y / 2, z);
    scene.add(p);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3));
  const cables = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#f4f6f6' }));
  cables.frustumCulled = false;
  scene.add(cables);
}

// 江上的货船：来回跑，开出视野后从另一头回来。航线避开江心洲、沉船和桥塔：南航道 z -108~-122，北航道 z -200~-217
const ships = [];
{
  const palette = ['#c2553f', '#3f7f8f', '#e0a83a', '#4f7a55', '#5b6a8a'];
  const defs = [
    { z: -115, dir: 1, speed: 4.2, len: 36, x: -90, hull: '#7d2f2a' },
    { z: -122, dir: -1, speed: 3.2, len: 50, x: 140, hull: '#27455c' },
    { z: -200, dir: 1, speed: 5, len: 30, x: 260, hull: '#3d3d3d' },
    { z: -108, dir: 1, speed: 3.6, len: 44, x: -620, hull: '#27455c' },
    { z: -208, dir: -1, speed: 4.4, len: 32, x: 700, hull: '#7d2f2a' },
    { z: -217, dir: -1, speed: 3, len: 40, x: -300, hull: '#3d3d3d' },
  ];
  for (const s of defs) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(s.len, 3.4, 8), flat(s.hull));
    hull.position.y = 1.2;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(4, 9, 4), flat(s.hull));
    bow.rotation.set(0, Math.PI / 4, -Math.PI / 2);
    bow.scale.set(1, 1, 0.42);
    bow.position.set(s.len / 2 + 4.4, 1.2, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(5, 5.5, 6.4), flat('#f1efe6'));
    cabin.position.set(-s.len / 2 + 4, 5.6, 0);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 2.4, 6), flat('#c2553f'));
    funnel.position.set(-s.len / 2 + 3, 9.4, 0);
    g.add(hull, bow, cabin, funnel);
    for (let cx = -s.len / 2 + 10; cx < s.len / 2 - 3; cx += 5.4) {
      for (const cz of [-1.9, 1.9]) {
        const layers = 1 + Math.floor(srand() * 2.4);
        for (let l = 0; l < layers; l++) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(5, 2.3, 3.4), flat(palette[Math.floor(srand() * palette.length)]));
          box.position.set(cx, 4.1 + l * 2.35, cz);
          g.add(box);
        }
      }
    }
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.dir > 0 ? 0 : Math.PI;
    scene.add(g);
    ships.push({ g, dir: s.dir, speed: s.speed, len: s.len });
  }
}

// 渔船：一条乌篷小木船，平时拴在码头尽头。船头朝本地 +z
const BOAT_HOME = { x: DOCKS[0].moor[0], z: DOCKS[0].moor[1] };
const BOAT_SPEED = 9;
const BOAT_X = 430; // 开船能到的东西范围
const BIKE_SPEED = 15;
const boat = { x: BOAT_HOME.x, z: BOAT_HOME.z };
const boatMesh = new THREE.Group();
{
  const wood = flat('#8a6238'), dark = flat('#5e4226');
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 4.6), wood);
  hull.position.y = 0.15;
  const bowGeo = new THREE.ConeGeometry(1.2, 1.7, 4);
  bowGeo.rotateY(Math.PI / 4); bowGeo.rotateX(Math.PI / 2); bowGeo.scale(1, 0.295, 1);
  const bow = new THREE.Mesh(bowGeo, wood);
  bow.position.set(0, 0.15, 3.15);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 4.6), dark);
  rim.position.y = 0.44;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 4.4), flat('#b08a58'));
  floor.position.y = 0.46;
  const awnGeo = new THREE.CylinderGeometry(0.9, 0.9, 1.7, 8, 1, true, 0, Math.PI);
  awnGeo.rotateZ(Math.PI / 2); awnGeo.rotateY(Math.PI / 2);
  const awning = new THREE.Mesh(awnGeo, new THREE.MeshLambertMaterial({ color: '#3a3a36', flatShading: true, side: THREE.DoubleSide }));
  awning.position.set(0, 0.45, -1.35);
  boatMesh.add(hull, bow, rim, floor, awning);
}
boatMesh.position.set(boat.x, 0, boat.z);
boatMesh.rotation.y = Math.PI;
scene.add(boatMesh);

// 批量摆放：同一种模型只占一次绘制
function instanced(geo, mat, list, place) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const d = new THREE.Object3D();
  list.forEach((it, i) => { place(d, it); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
  m.frustumCulled = false;
  scene.add(m);
  return m;
}

// 树：地图内随机散布，避开水、路、建筑；地图外围再种两圈当边界
{
  const trees = [];
  let guard = 0;
  while (trees.length < 430 && guard++ < 9000) {
    const x = lerp(BOUND.x0, BOUND.x1, srand()), z = lerp(-60, BOUND.z1, srand());
    if (z < bankZ(x) + 5) continue;
    if (x < -268 && srand() > 0.1) continue; // 芦苇荡里树很少
    if (Math.hypot(x, z) < POND_R + 5) continue;
    if (Math.hypot(x - WILD.x, z - WILD.z) < WILD.r + 4 || Math.hypot(x - FALL.x, z - FALL.z) < FALL.r + 4) continue;
    if (inStream(x, z, 3.5) || inBasin(x, z, 9)) continue;
    if (Math.abs(x - FALL.x) < 20 && z > FALL.z + 4) continue;
    if (x > 168 && x < 262 && z < bankZ(x) + 38) continue; // 老镇
    if (Math.abs(x - SHED.x) < 12 && Math.abs(z - SHED.z) < 9) continue;
    if (Math.hypot(x - HULL.x, z - HULL.z) < 9) continue;
    if (distToRoad(x, z) < 5) continue;
    if (Math.hypot(x - 11, z - 25) < 7 || Math.hypot(x + 9, z - 23) < 6) continue;
    if (Math.abs(x) < 6 && z > POND_R && z < POND_R + 16) continue; // 出生点前方留空
    trees.push({ x, z, s: 0.8 + srand() * 0.9, r: srand() * 6.28 });
  }
  for (let i = 0; i < 9; i++) { // 江心洲上的几棵
    const a = srand() * 6.28, k = 0.25 + srand() * 0.5;
    const x = ISLE.x + Math.cos(a) * ISLE.a * k, z = ISLE.z + Math.sin(a) * ISLE.b * k;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3 || Math.abs(x + 45) < 4) continue;
    trees.push({ x, z, y: 0.3, s: 0.8 + srand() * 0.6, r: srand() * 6.28 });
  }
  const edge = (x, z) => {
    if (z < bankZ(x) + 4) return;
    trees.push({ x: x + (srand() - 0.5) * 3, z: z + (srand() - 0.5) * 3, s: 1.2 + srand() * 1.1, r: srand() * 6.28 });
  };
  for (const off of [3.5, 9]) {
    for (let x = BOUND.x0 - off; x <= BOUND.x1 + off; x += 5) if (Math.abs(x - FALL.x) > 18) edge(x, BOUND.z1 + off);
    for (let z = -60; z <= BOUND.z1 + off; z += 5) { edge(BOUND.x0 - off, z); edge(BOUND.x1 + off, z); }
  }
  const place = (d, t) => { d.position.set(t.x, t.y || 0, t.z); d.rotation.set(0, t.r, 0); d.scale.setScalar(t.s); };
  const trunk = new THREE.CylinderGeometry(0.18, 0.26, 1.4, 6); trunk.translate(0, 0.7, 0);
  const c1 = new THREE.ConeGeometry(1.5, 2.4, 7); c1.translate(0, 2.3, 0);
  const c2 = new THREE.ConeGeometry(1.05, 1.9, 7); c2.translate(0, 3.5, 0);
  instanced(trunk, flat('#7a5a3c'), trees, place);
  instanced(c1, flat('#55a45e'), trees, place);
  instanced(c2, flat('#6cbb69'), trees, place);
}

// 石头与芦苇：各处水边
{
  const rocks = [], reeds = [], tall = [];
  const ring = (c, nRock, nReed) => {
    for (let i = 0; i < nRock; i++) {
      const a = srand() * Math.PI * 2, r = c.r + 0.8 + srand() * 3;
      rocks.push({ x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r, s: 0.25 + srand() * 0.5 });
    }
    for (let i = 0; i < nReed; i++) {
      const a = srand() * Math.PI * 2, r = c.r - 0.9 + srand() * 1.3;
      reeds.push({ x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r, h: 0.7 + srand() * 0.9 });
    }
  };
  ring({ x: 0, z: 0, r: POND_R }, 16, 46);
  ring(WILD, 4, 60);
  ring(FALL, 14, 10);
  for (let i = 0; i < 620; i++) {
    const x = lerp(BOUND.x0 - 25, BOUND.x1 + 25, srand());
    if (Math.abs(x - PIER_X) < 4 || Math.abs(x - STEPS_X) < 6 || Math.abs(x + 200) < 6 || (x > 278 && x < 302)) continue;
    const b = bankZ(x);
    if (srand() < 0.3) rocks.push({ x, z: b + 0.5 + srand() * 3, s: 0.3 + srand() * 0.8 });
    else reeds.push({ x, z: b - 0.9 + srand() * 1.6, h: 0.7 + srand() * 1.0 });
  }
  for (let z = FALL.z - 9; z > -44; z -= 2.2) { // 小河两岸
    const side = srand() > 0.5 ? 1 : -1, x = streamX(z) + side * (STREAM_HW + 0.2 + srand() * 1.4);
    if (Math.abs(z - STREAM_BRIDGE_Z) < 3) continue;
    if (srand() < 0.5) rocks.push({ x, z, s: 0.25 + srand() * 0.5 }); else reeds.push({ x, z, h: 0.6 + srand() * 0.7 });
  }
  // 芦苇荡：一大片比人高的芦苇，只有栈道和步道是空的
  let guard = 0;
  while (tall.length < 1500 && guard++ < 9000) {
    const x = lerp(BOUND.x0, -272, srand()), z = bankZ(x) - 0.6 + srand() * 62;
    if (distToRoad(x, z) < 2.3 || Math.hypot(x - WILD.x, z - WILD.z) < WILD.r + 0.6) continue;
    tall.push({ x, z, h: 1.7 + srand() * 1.3, r: srand() * 6.28 });
  }
  instanced(new THREE.DodecahedronGeometry(1, 0), flat('#9aa3a0'), rocks, (d, t) => {
    d.position.set(t.x, t.s * 0.4, t.z); d.rotation.set(t.x, t.z, t.s * 9); d.scale.setScalar(t.s);
  });
  const reedGeo = new THREE.ConeGeometry(0.06, 1, 4); reedGeo.translate(0, 0.5, 0);
  instanced(reedGeo, flat('#5d9b4a'), reeds, (d, t) => {
    d.position.set(t.x, 0, t.z); d.rotation.set(0, 0, (t.h - 1.2) * 0.3); d.scale.set(1, t.h, 1);
  });
  const tallGeo = new THREE.ConeGeometry(0.1, 1, 4); tallGeo.translate(0, 0.5, 0);
  const placeTall = (d, t) => { d.position.set(t.x, 0, t.z); d.rotation.set(0.12 * Math.sin(t.r), t.r, 0.12 * Math.cos(t.r)); d.scale.set(1, t.h, 1); };
  instanced(tallGeo, flat('#8fae5c'), tall.filter((_, i) => i % 2 === 0), placeTall);
  instanced(tallGeo, flat('#b7b06c'), tall.filter((_, i) => i % 2 === 1), placeTall);
}

// 山：南边一排，东西两头各一段，是地图的自然边界
{
  const mount = (x, z) => {
    const h = 24 + srand() * 26;
    const m = new THREE.Mesh(new THREE.ConeGeometry(22 + srand() * 12, h, 5), flat(srand() > 0.5 ? '#7fae8e' : '#74a383'));
    m.position.set(x + srand() * 10, h / 2 - 1, z + srand() * 12);
    m.rotation.y = srand() * 6;
    scene.add(m);
  };
  for (let x = BOUND.x0 - 60; x <= BOUND.x1 + 60; x += 30) mount(x, BOUND.z1 + 36);
  for (let z = -8; z <= BOUND.z1 + 20; z += 30) { mount(BOUND.x0 - 38, z); mount(BOUND.x1 + 38, z); }
}

// 带文字的牌子
function textPlane(text, w, h, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round((512 * h) / w);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(c.height * 0.58)}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.fillText(text, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
}

// 小卖部
const shop = new THREE.Group();
const shopBody = new THREE.Mesh(new THREE.BoxGeometry(5, 2.8, 3.6), flat('#f1e3c4'));
shopBody.position.y = 1.4;
const shopRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.6, 4), flat('#c2553f'));
shopRoof.position.y = 3.6; shopRoof.rotation.y = Math.PI / 4; shopRoof.scale.set(1, 1, 0.78);
const shopSign = textPlane('小卖部', 2.6, 0.8, '#2f5d50', '#fff7dc');
shopSign.position.set(0, 2.2, 1.81);
const shopDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.7), new THREE.MeshBasicMaterial({ color: '#6b4a32' }));
shopDoor.position.set(0, 0.85, 1.81);
shop.add(shopBody, shopRoof, shopSign, shopDoor);
shop.position.set(11, 0, POND_R + 11);
shop.rotation.y = -2.5;
scene.add(shop);
const SHOP_POS = new THREE.Vector2(shop.position.x, shop.position.z);

// 渔场招牌
const gate = new THREE.Group();
for (const sx of [-1.9, 1.9]) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 6), flat('#7a5a3c'));
  post.position.set(sx, 1.6, 0);
  gate.add(post);
}
const gateSign = textPlane('村口渔场', 4.2, 1, '#7a5a3c', '#fff7dc');
gateSign.position.y = 3.1;
const gateBack = gateSign.clone(); gateBack.rotation.y = Math.PI;
gate.add(gateSign, gateBack);
gate.position.set(-9, 0, POND_R + 9);
gate.rotation.y = Math.PI + 0.6;
scene.add(gate);

// 路牌
function signPost(text, x, z, ry) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), flat('#7a5a3c'));
  post.position.y = 1.1;
  const front = textPlane(text, 2.4, 0.7, '#fff7dc', '#2f5d50');
  front.position.y = 2.2;
  const back = front.clone(); back.rotation.y = Math.PI;
  g.add(post, front, back);
  g.position.set(x, 0, z); g.rotation.y = ry;
  scene.add(g);
}
signPost('长江 ↑', 21, 15, Math.PI * 0.75);
signPost('长江码头', PIER_X - 4.5, PIER_BZ + 4.5, Math.PI);
signPost('渔场 ↓', PIER_X + 4.5, PIER_BZ + 4.5, Math.PI);

// ───────────────────────── 新区域的场景 ─────────────────────────
// 圆形小水面（野塘、瀑布潭、洲心小湖）
function makePool(c, y = 0.06) {
  const g = new THREE.CircleGeometry(c.r, 40);
  const pos = g.attributes.position, e = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) e[i] = Math.hypot(pos.getX(i), pos.getY(i)) / c.r;
  g.setAttribute('aEdge', new THREE.BufferAttribute(e, 1));
  const m = new THREE.Mesh(g, makeWaterMat(0));
  m.rotation.x = -Math.PI / 2; m.position.set(c.x, y, c.z);
  const b = new THREE.Mesh(new THREE.RingGeometry(c.r - 0.2, c.r + 1.2, 40), flat('#c9b98a'));
  b.rotation.x = -Math.PI / 2; b.position.set(c.x, y - 0.03, c.z);
  scene.add(m, b);
}
const boxAt = (w, h, d, color, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color));
  m.position.set(x, y, z);
  scene.add(m);
  return m;
};

// 一、芦苇荡：湿地地面 + 野塘
{
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(186, 66), flat('#86b56c'));
  wet.rotation.x = -Math.PI / 2; wet.position.set(-361, 0.02, -20);
  scene.add(wet);
  makePool(WILD);
}

// 二、支流小河 + 瀑布潭
{
  const wp = [], we = [], wi = [], bp = [], bi = [];
  let n = 0;
  for (let z = FALL.z; z >= -56; z -= 3, n++) {
    const cx = streamX(z);
    wp.push(cx - STREAM_HW, 0.055, z, cx, 0.055, z, cx + STREAM_HW, 0.055, z);
    we.push(1, 0, 1);
    bp.push(cx - STREAM_HW - 1.2, 0.03, z, cx + STREAM_HW + 1.2, 0.03, z);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 3, b = a + 3;
    wi.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    const c = i * 2, d = c + 2;
    bi.push(c, c + 1, d, c + 1, d + 1, d);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  sg.setAttribute('aEdge', new THREE.Float32BufferAttribute(we, 1));
  sg.setIndex(wi);
  const stream = new THREE.Mesh(sg, makeWaterMat(0.6));
  stream.frustumCulled = false;
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bg.setIndex(bi);
  bg.computeVertexNormals();
  const sbank = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: '#c9b98a', side: THREE.DoubleSide }));
  sbank.frustumCulled = false;
  scene.add(stream, sbank);
  boxAt(STREAM_HW * 2 + 4, 0.3, 3.4, '#9a7447', streamX(STREAM_BRIDGE_Z), 0.2, STREAM_BRIDGE_Z); // 小桥
  makePool(FALL);
  boxAt(36, 17, 9, '#8d948f', FALL.x, 8.5, FALL.z + FALL.r + 5.5); // 崖壁
  boxAt(14, 6, 7, '#7f8782', FALL.x - 14, 19, FALL.z + FALL.r + 6.5);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 16.5), new THREE.MeshBasicMaterial({ color: '#e4f5f6', side: THREE.DoubleSide }));
  fall.position.set(FALL.x, 8.3, FALL.z + FALL.r + 0.95);
  scene.add(fall);
}

// 四、老镇：白墙黑瓦的老街、石阶码头、废弃船厂
{
  const body = new THREE.BoxGeometry(1, 1, 1); body.translate(0, 0.5, 0);
  instanced(body, flat('#efe9dc'), HOUSES, (d, h) => { d.position.set(h.x, 0, h.z); d.rotation.set(0, 0, 0); d.scale.set(8, 4.2, 6); });
  const roof = new THREE.ConeGeometry(1, 1, 4); roof.rotateY(Math.PI / 4); roof.translate(0, 0.5, 0);
  instanced(roof, flat('#4a4f55'), HOUSES, (d, h) => { d.position.set(h.x, 4.2, h.z); d.rotation.set(0, 0, 0); d.scale.set(6.6, 2.3, 5.1); });
  const door = new THREE.BoxGeometry(1.2, 2, 0.1);
  instanced(door, flat('#6b4a32'), HOUSES, (d, h, i) => { const s = h.z - bankZ(h.x) < 20 ? 1 : -1; d.position.set(h.x, 1, h.z + s * 3.02); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); });
  const sb = bankZ(STEPS_X);
  boxAt(9, 0.3, 7, '#b9b4a6', STEPS_X, 0.08, sb - 0.8); // 石阶
  boxAt(9, 0.3, 3, '#a9a498', STEPS_X, -0.05, sb - 5);
  // 船厂
  const b0 = bankZ(290), len = BASIN.z1 - (b0 - 1);
  const quay = new THREE.Mesh(new THREE.PlaneGeometry(21, len + 3), flat('#a9a59a'));
  quay.rotation.x = -Math.PI / 2; quay.position.set(290, 0.04, (b0 - 1 + BASIN.z1) / 2 + 1.5);
  const wg = new THREE.PlaneGeometry(16, len);
  wg.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(wg.attributes.position.count).fill(0.45), 1));
  const basin = new THREE.Mesh(wg, makeWaterMat(0, [0.14, 0.33, 0.36], [0.4, 0.5, 0.42]));
  basin.rotation.x = -Math.PI / 2; basin.position.set(290, 0.062, (b0 - 1 + BASIN.z1) / 2);
  scene.add(quay, basin);
  boxAt(16, 8, 10, '#8d8f8a', SHED.x, 4, SHED.z);
  boxAt(17.5, 0.8, 11.5, '#9a5a3c', SHED.x, 8.4, SHED.z);
  boxAt(5, 3.6, 12, '#6b4a32', HULL.x, 2.1, HULL.z).rotation.z = 0.14; // 没造完的船壳
  boxAt(0.9, 18, 0.9, '#c8a13a', 301, 9, b0 + 5); // 吊机
  boxAt(14, 0.7, 0.7, '#c8a13a', 295, 17.6, b0 + 5);
}

// 江心洲 + 洲心小湖
{
  const disc = (a, b, h, y, color) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 32), flat(color));
    m.scale.set(a, h, b); m.position.set(ISLE.x, y, ISLE.z);
    scene.add(m);
  };
  disc(ISLE.a, ISLE.b, 0.6, 0, '#d6c79a');
  disc(ISLE.a - 6, ISLE.b - 3.5, 0.64, 0.01, '#8cc071');
  makePool(LAKE, 0.39);
  boxAt(1.6, 0.25, 6, '#9a7447', DOCKS[1].moor[0], 0.3, -134.5); // 小栈桥
}

// 沉船浅滩
{
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24), flat('#cdbf93'));
  sand.scale.set(22, 0.2, 9); sand.position.set(WRECK.x - 3, 0, WRECK.z + 2);
  scene.add(sand);
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(34, 6, 9), flat('#7a4a3a'));
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 7), flat('#b5b0a2'));
  cabin.position.set(-11, 5, 0);
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), flat('#5a4a40'));
  mast.position.set(4, 7, 0);
  g.add(hull, cabin, mast);
  g.position.set(WRECK.x, 0.6, WRECK.z);
  g.rotation.set(0.28, 0.5, 0.2);
  scene.add(g);
}

// 对岸江滩
{
  const prom = new THREE.Mesh(new THREE.PlaneGeometry(NORTH.x1 - NORTH.x0 + 4, 12), flat('#cfcabb'));
  prom.rotation.x = -Math.PI / 2; prom.position.set((NORTH.x0 + NORTH.x1) / 2, 0.05, FAR_Z - 5);
  scene.add(prom);
  boxAt(1.6, 0.25, 7, '#9a7447', DOCKS[2].moor[0], 0.3, FAR_Z + 2);
  for (let x = NORTH.x0 + 10; x < NORTH.x1; x += 22) {
    boxAt(0.16, 3.4, 0.16, '#4a5560', x, 1.7, FAR_Z - 9.6);
    const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3c4' }));
    lampHead.position.set(x, 3.5, FAR_Z - 9.6);
    scene.add(lampHead);
  }
}

// 各处的牌子
signPost('芦苇荡', -276, roadZ(-276) + 2.5, Math.PI);
signPost('野塘 ↑', -357, roadZ(-360) + 3, Math.PI);
signPost('瀑布 →', -186, roadZ(-186) + 3, Math.PI);
signPost('瀑布潭', FALL.x + 10.5, FALL.z - 6, Math.PI);
signPost('渔具店', SHOPS[1].x - 5.5, SHOPS[1].z + 4.2, 0);
signPost('老街', 168, bankZ(168) + 20, Math.PI * 0.5);
signPost('石阶码头', STEPS_X + 6, bankZ(STEPS_X) + 3.5, Math.PI);
signPost('船厂', 276, roadZ(276) - 3, Math.PI);
signPost('长江大桥', BRIDGE_X - 9, bankZ(BRIDGE_X) + 4, Math.PI);
signPost('江心洲', -41, -139, Math.PI);
signPost('江城江滩', -170, FAR_Z - 4, 0);

// ───────────────────────── 角色 ─────────────────────────
const player = new THREE.Group();
const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.22), flat('#3b4a5a'));
const legR = legL.clone();
legL.position.set(-0.14, 0.3, 0); legR.position.set(0.14, 0.3, 0);
const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.75, 8), flat('#d98b3a'));
torso.position.y = 0.97;
const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), flat('#f0c9a0'));
head.position.y = 1.55;
const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.04, 12), flat('#e3cf8e'));
brim.position.y = 1.72;
const crown = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.26, 10), flat('#e9d79a'));
crown.position.y = 1.86;
const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.16), flat('#d98b3a'));
armL.position.set(-0.36, 1.0, 0.05);
const armR = armL.clone();
armR.position.set(0.36, 1.05, 0.14); armR.rotation.x = -0.9;
const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.24), flat('#3f7f8f')); // 背上的钓箱
box.position.set(0, 1.0, -0.36);
player.add(legL, legR, torso, head, brim, crown, armL, armR, box);

// 鱼竿：竿底在原点，沿 +Y 伸出；绕 X 轴转动=向前压低
const rodPivot = new THREE.Group();
rodPivot.position.set(0.36, 1.05, 0.38);
const ROD_LEN = 3.4;
const rodGeo = new THREE.CylinderGeometry(0.012, 0.035, ROD_LEN, 5);
rodGeo.translate(0, ROD_LEN / 2, 0);
const rod = new THREE.Mesh(rodGeo, flat('#2c2c2c'));
const rodTip = new THREE.Object3D();
rodTip.position.y = ROD_LEN;
rodPivot.add(rod, rodTip);
rodPivot.rotation.x = 0.9;
player.add(rodPivot);
// 电动车：骑上去跑得快，抛竿会自动下车
const bike = new THREE.Group();
{
  const part = (w, h, d, color, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color)); m.position.set(x, y, z); bike.add(m); };
  part(0.34, 0.26, 1.3, '#3f7f8f', 0, 0.36, 0);
  part(0.3, 0.5, 0.12, '#3f7f8f', 0, 0.6, 0.58);
  part(0.08, 0.7, 0.08, '#2c2c2c', 0, 1.0, 0.56);
  part(0.62, 0.06, 0.06, '#2c2c2c', 0, 1.34, 0.56);
  part(0.36, 0.1, 0.5, '#2c2c2c', 0, 0.56, -0.38);
  for (const z of [-0.62, 0.66]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), flat('#222'));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(0, 0.24, z);
    bike.add(wheel);
  }
}
bike.visible = false;
player.add(bike);
scene.add(player);

// 脚下的圆影
const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.5, 16),
  new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false }),
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.05;
scene.add(shadow);

// 浮漂
const bobber = new THREE.Group();
const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: '#e8573f' }));
const bobStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
bobStem.position.y = 0.26;
const bobCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
bobCap.position.y = 0.48;
bobber.add(bobTop, bobStem, bobCap);
bobber.scale.setScalar(1.9); // 放大一些，竖屏远距离也看得清真假口
bobber.visible = false;
scene.add(bobber);

// 鱼线
const LINE_N = 12;
const linePos = new Float32Array(LINE_N * 3);
const lineGeo = new THREE.BufferGeometry();
lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
const fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
fishLine.frustumCulled = false;
fishLine.visible = false;
scene.add(fishLine);

// 落点标记：蓄力时显示这一竿会落在哪
const landMark = new THREE.Mesh(
  new THREE.RingGeometry(0.55, 0.8, 28),
  new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }),
);
landMark.rotation.x = -Math.PI / 2;
landMark.position.y = 0.09;
landMark.renderOrder = 5;
landMark.visible = false;
scene.add(landMark);

// 涟漪池
const ripples = [];
for (let i = 0; i < 8; i++) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 24),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.06;
  m.userData = { t: 1, size: 1 };
  scene.add(m);
  ripples.push(m);
}
let rippleIdx = 0;
function ripple(x, z, size = 1) {
  const m = ripples[rippleIdx++ % ripples.length];
  m.position.x = x; m.position.z = z;
  m.userData.t = 0; m.userData.size = size;
}

// ───────────────────────── 装备与背包面板 ─────────────────────────
let gs = gearStats(save.gear);
// 装备变了：重算数值，并把张力条的颜色分区画成新的宽度
function applyGear() {
  gs = gearStats(save.gear);
  const p = (v) => (v * 100).toFixed(1) + '%';
  $('tension').style.background = `linear-gradient(90deg, #c9d3d6 0%, #c9d3d6 ${p(Z_SLACK)}, #a9c4cf ${p(Z_SLACK)}, #a9c4cf ${p(gs.greenLo)}, ` +
    `#4bbf73 ${p(gs.greenLo)}, #4bbf73 ${p(gs.greenHi)}, #f2c14e ${p(gs.greenHi)}, #f2c14e ${p(Z_RED)}, #e8573f ${p(Z_RED)}, #e8573f 100%)`;
}
applyGear();
const shopNear = () => (aboard ? null : SHOPS.find((sh) => Math.hypot(player.position.x - sh.x, player.position.z - sh.z) < sh.r)) || null;
const panel = initPanel({ save, persist, refreshHud, shopNear, onGearChange: applyGear, toast });
// 一个钓点范围内真实的落点深度：在圆里均匀取点，只留确实落在这个钓点水面上的
function spotDepths(spotId) {
  const sp = SPOTS.find((x) => x.id === spotId), out = [];
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const x = sp.x + (i / 4) * sp.r, z = sp.z + (j / 4) * sp.r, w = waterAt(x, z);
    if (w && w.spot === spotId) out.push(w.depth);
  }
  return out;
}
const rank = initRank({
  save, persist, toast, province: () => save.province,
  // 鱼情表：按现在的时段、天气和饵料估算长江和渔场各种鱼的概率
  table: (waterId, spotId = null) => catchTable(waterId, gs.bait, (f) => fishFactor(f, env.band, env.cur), noBiteDelta(env.cur), spotId, spotId ? spotDepths(spotId) : null),
  spots: () => SPOTS,
  envText: () => `${BAND_NAME[env.band]} · ${WEATHER_NAME[env.cur]}`,
});
$('rankBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (canBrowse()) rank.toggle(); });
$('bagBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (canBrowse()) panel.toggle(); });

// ───────────────────────── 输入 ─────────────────────────
const keys = {};
const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
let holding = false; // 主按钮是否按住

addEventListener('keydown', (e) => {
  if (rank.isOpen) { if (e.code === 'Escape') rank.close(); return; }
  if (panel.isOpen) { if (e.code === 'Escape' || e.code === 'KeyB') panel.close(); return; }
  if (e.code === 'Escape') { toggleBoss(); return; }
  if (bossOn) return;
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) actDown();
    return;
  }
  if (e.code === 'KeyE' && !e.repeat) { act2Action(); return; }
  if (e.code === 'KeyM' && !e.repeat) { toggleBigMap(); return; }
  if (e.code === 'KeyB' && !e.repeat) { if (canBrowse()) panel.open(); return; }
  if (e.code === 'KeyL' && !e.repeat) { if (canBrowse()) rank.open(); return; }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => {
  if (rank.isOpen) return;
  if (e.code === 'Space' || e.code === 'Enter') { actUp(); return; }
  keys[e.code] = false;
});
addEventListener('blur', () => { for (const k in keys) keys[k] = false; actUp(); });
addEventListener('contextmenu', (e) => e.preventDefault());

const stickZone = $('stickZone'), stickEl = $('stick'), knobEl = $('knob');
const STICK_R = 48;
stickZone.addEventListener('pointerdown', (e) => {
  if (stick.id !== null) return;
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
  stickZone.setPointerCapture(e.pointerId);
  stickEl.style.left = e.clientX - 56 + 'px';
  stickEl.style.top = e.clientY - 56 + 'px';
  stickEl.style.bottom = 'auto';
});
stickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
  const len = Math.hypot(dx, dy);
  if (len > STICK_R) { dx *= STICK_R / len; dy *= STICK_R / len; }
  stick.x = dx / STICK_R; stick.y = -dy / STICK_R;
  knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
});
function stickEnd(e) {
  if (e.pointerId !== stick.id) return;
  stick.id = null; stick.x = 0; stick.y = 0;
  knobEl.style.transform = '';
  stickEl.style.left = ''; stickEl.style.top = ''; stickEl.style.bottom = '';
}
stickZone.addEventListener('pointerup', stickEnd);
stickZone.addEventListener('pointercancel', stickEnd);

const actEl = $('act');
actEl.addEventListener('pointerdown', (e) => { e.preventDefault(); actEl.setPointerCapture(e.pointerId); actDown(); });
actEl.addEventListener('pointerup', actUp);
// 搏鱼时不一定要点按钮：点屏幕任何地方、点鼠标都算一下（办公室里敲空格太响，可以改点鼠标）
addEventListener('pointerdown', (e) => { if (state === S.FIGHT && e.target !== actEl && !bossOn) fightTap(); });
actEl.addEventListener('pointercancel', actUp);
actEl.addEventListener('keydown', (e) => e.preventDefault()); // 避免空格重复触发按钮点击

const act2El = $('act2');
act2El.addEventListener('pointerdown', (e) => { e.preventDefault(); act2Action(); });

function vibrate(p) {
  if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* 部分浏览器不支持 */ } }
}

// ───────────────────────── 钓鱼状态机 ─────────────────────────
let state = S.IDLE;
let stateT = 0;
let yaw = Math.PI; // 角色朝向，forward = (sin yaw, 0, cos yaw)
let camYaw = Math.PI;
let walkPhase = 0;
let power = 0, powerDir = 1;
let rodAngle = 0.9;

const cast = { from: new THREE.Vector3(), to: new THREE.Vector3(), dur: 0.7 };
let wait = null; // { roll, biteAt, fakes:[t...], fakeUntil, noBiteAt }
let fight = null;
const bobPos = new THREE.Vector3();
let resultLock = 0;
let edgeToastT = 0;
let baseY = 0;
let aboard = false; // 是否在渔船上
let riding = false; // 是否骑着电动车
let boatYaw = Math.PI;

player.position.set(0, 0, POND_R + 4.5);

function setState(s) { state = s; stateT = 0; }

function setHint(text, warn = false) {
  const el = $('hint');
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('warn', warn);
  el.classList.toggle('guide', !save.tutorialDone && text !== '');
}
// 新手引导：第一条鱼钓上来之前，每个阶段给一句大字提示
const btnName = isTouch ? '右下角的红色按钮' : '空格键';
const GUIDE = {
  idle: `第 1 步：按住${btnName}不放，开始蓄力`,
  far: '先走到水边',
  charge: '第 2 步：看水面上的黄圈，圈到了想要的位置就松手',
  wait: '第 3 步：等浮漂猛地沉下去。小抖动是假口，先别动',
  bite: `第 4 步：就是现在！按一下${btnName}`,
  fight: `第 5 步：连续${isTouch ? '点按钮' : '敲空格'}收线。敲得快线就紧，敲得慢线就松，让黑色指针留在绿色区域，直到蓝条清空`,
};
const tut = () => !save.tutorialDone;
let toastTimer = 0;
function toast(text, ms = 1400) {
  const el = $('toast');
  el.textContent = text; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), ms);
}
function discover(id) {
  if (save.spots[id]) return;
  save.spots[id] = true;
  persist(); refreshHud();
  toast(`发现钓点：${SPOTS.find((sp) => sp.id === id).name}　这里有别处钓不到的鱼`, 3600);
  vibrate([40, 40, 90]);
}
const BASE_TITLE = document.title;
function setTitle(t) { if (!bossOn) document.title = t; }

function actDown() {
  if (bossOn || panel.isOpen || rank.isOpen || envOpen) return;
  holding = true;
  actEl.classList.add('down');
  if (state === S.IDLE) {
    riding = false;
    power = 0; powerDir = 1;
    setState(S.CHARGE);
  } else if (state === S.WAIT) {
    if (stateT < wait.fakeUntil && !wait.bell) fail('early'); // 挂着铃铛时不会被假口骗
    else if (stateT > 0.6) reelInQuietly();
  } else if (state === S.BITE) {
    startFight();
  } else if (state === S.FIGHT) {
    fightTap();
  } else if (state === S.SHOW) {
    skipShow();
  } else if (state === S.RESULT) {
    closeResult();
  }
}
function actUp() {
  if (!holding) return;
  holding = false;
  actEl.classList.remove('down');
  if (state === S.CHARGE) doCast();
}

// 副按钮：靠近船是上船，在船上靠近码头是下船，其余时候是骑车 / 下车
const nearBoat = () => Math.hypot(player.position.x - boat.x, player.position.z - boat.z) < 6.5;
const dockNear = () => DOCKS.find((d) => Math.hypot(player.position.x - d.moor[0], player.position.z - d.moor[1]) < 8);
function act2Action() {
  if (bossOn) return;
  if (state === S.WAIT && wait && !tut()) { // 等口时：挂上或取下铃铛
    wait.bell = !wait.bell;
    toast(wait.bell ? '铃铛挂上了：不用盯浮漂，积分打八折' : '铃铛取下了，自己盯浮漂', 2200);
    return;
  }
  if (state !== S.IDLE) return;
  if (aboard || nearBoat()) toggleBoat();
  else if (shopNear()) panel.open('creel');
  else riding = !riding;
}
function toggleBoat() {
  if (state !== S.IDLE || bossOn) return;
  const p = player.position;
  if (!aboard) {
    if (!nearBoat()) return;
    aboard = true; riding = false;
    p.x = boat.x; p.z = boat.z;
    toast('开船吧。靠近码头或小栈桥可以下船', 2200);
  } else {
    const d = dockNear();
    if (!d) { toast('靠近码头或小栈桥才能下船'); return; }
    aboard = false;
    boat.x = d.moor[0]; boat.z = d.moor[1];
    p.x = d.land[0]; p.z = d.land[1];
  }
}
// 船能去的地方：整片江面，但不能上岸、不能穿码头、江心洲、沉船、桥塔和货船
const BOAT_ROCKS = [[WRECK.x, WRECK.z, 12], [BRIDGE_X, TOWER_Z[0], 11], [BRIDGE_X, TOWER_Z[1], 11]];
function boatLimits(p) {
  p.z = clamp(p.z, FAR_Z + 2.5, bankZ(p.x) - 3.5);
  if (p.x < -BOAT_X || p.x > BOAT_X) {
    p.x = clamp(p.x, -BOAT_X, BOAT_X);
    if (edgeToastT <= 0) { toast('再往前就出航道了'); edgeToastT = 3; }
  }
  const px = p.x - PIER_X, side = PIER_HALF + 1.6, front = PIER_BZ - PIER_LEN - 1.6;
  if (Math.abs(px) < side && p.z > front) {
    if (side - Math.abs(px) < p.z - front) p.x = PIER_X + (px < 0 ? -1 : 1) * side;
    else p.z = front;
  }
  const k = isleK(p.x, p.z);
  if (k < 1.12) { const f = 1.12 / (k || 0.01); p.x = ISLE.x + (p.x - ISLE.x) * f; p.z = ISLE.z + (p.z - ISLE.z) * f; }
  for (const [cx, cz, r] of BOAT_ROCKS) {
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz) || 0.01;
    if (d < r) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; }
  }
  for (const s of ships) {
    const sx = p.x - s.g.position.x, sz = p.z - s.g.position.z;
    if (Math.abs(sx) < s.len / 2 + 8 && Math.abs(sz) < 6.5) p.z = s.g.position.z + (sz < 0 ? -1 : 1) * 6.5;
  }
}

function doCast() {
  const dist = lerp(CAST_MIN, CAST_MAX, power);
  rodTip.getWorldPosition(cast.from);
  cast.to.set(player.position.x + Math.sin(yaw) * dist, 0.1, player.position.z + Math.cos(yaw) * dist);
  cast.dur = 0.55 + power * 0.65;
  bobber.visible = true; fishLine.visible = true;
  setState(S.FLY);
}

function onLand() {
  bobPos.copy(cast.to);
  const w = waterAt(cast.to.x, cast.to.z);
  if (!w) { fail('shore'); return; }
  ripple(bobPos.x, bobPos.z, 1.3);
  vibrate(15);
  if (w.spot) discover(w.spot);
  let roll = rollCatch(w.depth, w.id, w.spot, gs.bait, (f) => fishFactor(f, env.band, env.cur), noBiteDelta(env.cur));
  roll.w = w;
  if (tut()) {
    // 引导中的第一条鱼：必定是一条好钓的鲫鱼，没有假口，刺鱼窗口很宽
    const f = FISH.find((x) => x.id === 'jiyu');
    const kg = rand(0.3, 0.6);
    roll = { kind: 'fish', fish: f, kg, cm: 38 * Math.cbrt(kg), size01: 0.4, fakes: 0, window: 3, stamina: 6, surge: 0, pull: 0.02, w };
  }
  wait = { roll, fakes: [], fakeUntil: -1, biteAt: Infinity, noBiteAt: Infinity, bell: false, starAt: Infinity, starRate: 0 };
  if (roll.kind === 'none') {
    wait.noBiteAt = rand(20, 40) * waitScale;
    // 没鱼的时候也可能有一两下假动作，骗你出手
    if (Math.random() < 0.6) wait.fakes.push(rand(3, wait.noBiteAt - 3));
  } else {
    // 等多久看来的是什么：越好的鱼等得越久。好饵、隐藏钓点、窗口期和雨天会缩短；前三条鱼压短，别把新手等跑
    const rarity = roll.kind === 'fish' ? roll.fish.rarity : 0;
    const [lo, hi] = WAIT_RANGE[rarity];
    const k = biteFactor(env.band, env.cur) * (1 - 0.08 * gs.bait) * (w.spot ? 0.8 : 1) * (save.caught < 3 ? 0.4 : 1) * waitScale;
    wait.biteAt = tut() ? 3 : Math.max(2.5, rand(lo, hi) * k);
    for (let i = 0; i < roll.fakes; i++) wait.fakes.push(rand(1.5, Math.max(2, wait.biteAt - 1.2)));
    // 鱼星：少见以上的鱼，等到一半左右水面开始冒泡，越好的鱼泡越密
    if (rarity >= 3 && !tut()) { wait.starAt = wait.biteAt * rand(0.35, 0.55); wait.starRate = 0.5 + (rarity - 3) * 0.6; }
    wait.fakes.sort((a, b) => a - b);
  }
  setState(S.WAIT);
}

// 各稀有度的等待时间（秒）：下标 0 是破烂
const WAIT_RANGE = [[6, 18], [4, 10], [10, 25], [25, 50], [50, 80], [80, 120]];
const BELL_WINDOW = 5; // 挂铃铛时的提竿窗口（秒）
const BELL_POINTS = 0.8; // 挂铃铛钓到的鱼，积分打八折
let waitScale = 1; // 调试用：把等待整体缩短
// 挂着铃铛等口时，可以翻背包、看排行榜
const canBrowse = () => state === S.IDLE || state === S.RESULT || (state === S.WAIT && wait && wait.bell);

// 离开页面再回来：等待按真实时间走，不因为切走而暂停。
// 挂着铃铛切走时，到点了就闪标签页标题提醒；不管哪种情况，回来后至少留 2 秒反应时间。
let hiddenAt = 0, bellTimer = 0, flashTimer = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = performance.now();
    if (state === S.WAIT && wait && wait.bell && wait.biteAt < Infinity) {
      bellTimer = setTimeout(() => {
        let on = true;
        document.title = '● 铃响了！回来提竿';
        vibrate([200, 100, 200]);
        flashTimer = setInterval(() => { on = !on; document.title = on ? '● 铃响了！回来提竿' : BASE_TITLE; }, 1000);
      }, Math.max(0, wait.biteAt - stateT) * 1000);
    }
  } else {
    clearTimeout(bellTimer); clearInterval(flashTimer);
    if (!bossOn) document.title = BASE_TITLE;
    if (state === S.WAIT && wait && hiddenAt) {
      const away = (performance.now() - hiddenAt) / 1000;
      const limit = Math.min(wait.biteAt, wait.noBiteAt) - 2;
      stateT = Math.max(stateT, Math.min(stateT + away, limit));
    }
    hiddenAt = 0;
  }
});

function reelInQuietly() {
  toast('收竿了，这竿不算');
  endCast();
  setState(S.IDLE);
}

function endCast() {
  bobber.visible = false; fishLine.visible = false;
  wait = null; fight = null;
  $('fight').style.display = 'none';
  $('fight').classList.remove('shake');
  actEl.classList.remove('pulse');
  setTitle(BASE_TITLE);
}

// 搏鱼时冒出来的话：不直接说是什么鱼，只给手感和猜测，让人越拉越期待
const TALK = {
  start: [[8, ['有了！手感不重，稳着收', '中了！别大意，小鱼也会跑']], [18, ['有分量！竿子弯下去了', '这手感…不是小鱼']], [1e9, ['好沉！竿都弯成弓了', '这是挂底了，还是大货？！']]],
  junk: ['手感怪怪的…不太像鱼', '怎么一点都不挣扎？'],
  surge: ['它发力了！慢！慢点敲！', '好大的劲！先别收', '还想跑？没门', '这一冲，线都在叫'],
  slack: ['它回头了！快敲快敲！', '线松了，赶紧收！', '冲着你来了，别让它吐钩！'],
  safe: ['好险！稳住了', '漂亮，拉回来了', '刚才心跳都停了'],
  time: [[10, '拉了十秒还不服，个头小不了'], [20, '二十秒了！这条绝对是大货'], [35, '手都酸了…今天怕是要破纪录'], [50, '稳住！千万别在最后空军']],
  half: ['它慢下来了，再坚持一下', '体力过半，胜利在望'],
  near: ['快了快了！看到鱼影了', '最后一点！别松劲'],
  nearRare: ['这颜色…不是普通鱼！', '水下那个影子有点东西'],
  nearLegend: ['水下好大一团黑影！！', '这…难道是传说里的那条？！'],
  nearJunk: ['等等…怎么越看越不像鱼'],
};
function say(f, list, hold = 1.9) {
  const text = Array.isArray(list) ? pickOne(list) : list;
  f.talkHold = hold;
  const el = $('fightTalk');
  el.textContent = text;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}

function startFight() {
  const r = wait.roll;
  r.bell = wait.bell;
  fight = {
    roll: r, tension: 0.5, stamina: 0, max: 0,
    redT: 0, slackT: 0,
    acc: 0.5 * RATE_FULL * TAP_TAU, // 敲击的“余量”：每敲一下加一点，随时间衰减，换算出当前的敲击速度
    off: 0, mode: '', modeLeft: 0, warn: 0, warnMode: '', // 鱼的动作：surge 发力 / slack 回头
    nextSurge: r.surge > 0 ? lerp(5, 2.2, r.surge) * rand(0.5, 1.1) : Infinity,
    from: bobPos.clone(), side: rand(0, 6.28),
    t: 0, talkHold: 0, timeIdx: 0, dangerT: 0, saidHalf: false, saidNear: false,
  };
  // 连击比长按累手，少见以上的鱼把搏斗缩短两成
  fight.stamina = fight.max = r.stamina * (r.kind === 'fish' && r.fish.rarity >= 3 ? 0.8 : 1);
  say(fight, r.kind === 'junk' ? TALK.junk : TALK.start.find(([lim]) => r.stamina < lim)[1], 2.4);
  // 收线的终点：靠近角色一侧的塘边
  // （朝浮漂方向留出两三米，鱼不会被拉到脚底下，站在码头上时人也不会乱转）
  const tx = bobPos.x - player.position.x, tz = bobPos.z - player.position.z, tl = Math.hypot(tx, tz) || 1;
  const [nx, nz] = clampToWater(r.w, player.position.x + (tx / tl) * 2.5, player.position.z + (tz / tl) * 2.5, 1) || [bobPos.x, bobPos.z];
  fight.near = new THREE.Vector3(nx, 0, nz);
  actEl.classList.remove('pulse');
  $('fight').style.display = 'block';
  setTitle(BASE_TITLE);
  vibrate([30, 40, 30]);
  ripple(bobPos.x, bobPos.z, 1.8);
  setState(S.FIGHT);
}

// 连续敲击：敲得快张力高，敲得慢张力低，停手就掉到底。
// 每秒敲几下能让张力满格；绿区（40%~72%）对应每秒约 2.5 到 4.5 下
const RATE_FULL = 6.3, TAP_TAU = 0.7;
function fightTap() {
  if (!fight) return;
  fight.acc += 1 + 0.06 * save.gear.reel; // 好轮每一下收得更多，手没那么累
  vibrate(6);
  const mk = $('marker');
  mk.classList.remove('tap'); void mk.offsetWidth; mk.classList.add('tap');
}

function updateFight(dt) {
  const f = fight;
  // 鱼的动作：先预警，再发生。发力时张力猛涨，要放慢；回头时线突然松，要加快
  if (f.modeLeft > 0) {
    f.modeLeft -= dt;
    if (f.modeLeft <= 0) f.mode = '';
  } else if (f.warn > 0) {
    f.warn -= dt;
    if (f.warn <= 0) {
      f.mode = f.warnMode; f.modeLeft = rand(0.9, 1.6);
      vibrate(f.mode === 'surge' ? 80 : [30, 30, 30]); ripple(bobPos.x, bobPos.z, 2);
      if (f.talkHold <= 0.6) say(f, f.mode === 'surge' ? TALK.surge : TALK.slack, 1.4);
    }
  } else {
    f.nextSurge -= dt;
    if (f.nextSurge <= 0) {
      f.warn = lerp(0.5, 0.28, f.roll.surge); // 越凶的鱼预警越短
      f.warnMode = Math.random() < 0.6 ? 'surge' : 'slack';
      f.nextSurge = lerp(5, 2.2, f.roll.surge) * rand(0.6, 1.4);
    }
  }
  const surging = f.mode === 'surge';
  f.acc *= Math.exp(-dt / TAP_TAU);
  f.off = lerp(f.off, surging ? 0.42 : f.mode === 'slack' ? -0.36 : 0, 1 - Math.exp(-dt * 7));
  const target = clamp(f.acc / TAP_TAU / RATE_FULL + f.roll.pull * 0.8 + f.off, 0, 1);
  f.tension = lerp(f.tension, target, 1 - Math.exp(-dt * 9)); // 指针平滑地跟着敲击速度走，不会一敲一跳

  let drain;
  if (f.tension > Z_RED) { drain = 1.3; f.redT += dt; } else f.redT = Math.max(0, f.redT - dt * 2);
  if (f.tension < Z_SLACK) { drain = -0.5; f.slackT += dt * (tut() ? 0.35 : 1); } else f.slackT = Math.max(0, f.slackT - dt * 2);
  if (f.tension >= Z_SLACK && f.tension < gs.greenLo) drain = -0.25;
  else if (f.tension >= gs.greenLo && f.tension <= gs.greenHi) drain = 1;
  else if (f.tension > gs.greenHi && f.tension <= Z_RED) drain = 1.3;
  f.stamina = clamp(f.stamina - drain * (drain > 0 ? gs.drain : 1) * dt, 0, f.max);

  if (f.redT > gs.snapTime) return fail('snap');
  if (f.slackT > UNHOOK_TIME) return fail('unhook');
  if (f.stamina <= 0) {
    if (f.roll.kind === 'junk') return fail('junk', f.roll.item);
    return success(f.roll);
  }

  // 浮漂随体力被拉近，并左右乱窜
  const prog = 1 - f.stamina / f.max;
  // 该说什么话
  f.t += dt; f.talkHold -= dt;
  const danger = f.tension > Z_RED || f.tension < Z_SLACK;
  if (danger) f.dangerT += dt;
  else { if (f.dangerT > 0.4) say(f, TALK.safe, 1.5); f.dangerT = 0; }
  if (f.timeIdx < TALK.time.length && f.t >= TALK.time[f.timeIdx][0]) { say(f, TALK.time[f.timeIdx][1], 2.6); f.timeIdx++; }
  const rarity = f.roll.kind === 'fish' ? f.roll.fish.rarity : 0;
  if (!f.saidNear && prog > 0.8 && f.max >= 5) {
    f.saidNear = true;
    say(f, rarity === 0 ? TALK.nearJunk : rarity >= 5 ? TALK.nearLegend : rarity >= 4 ? TALK.nearRare : TALK.near, 3);
  } else if (!f.saidHalf && prog > 0.5 && f.max >= 9 && f.talkHold <= 0) { f.saidHalf = true; say(f, TALK.half); }
  f.side += dt * (surging ? 7 : 2.4);
  const wob = (1 - prog * 0.6) * (surging ? 1.6 : 0.8);
  let bx = lerp(f.from.x, f.near.x, prog) + Math.sin(f.side) * wob;
  let bz = lerp(f.from.z, f.near.z, prog) + Math.cos(f.side * 0.8) * wob;
  [bx, bz] = clampToWater(f.roll.w, bx, bz, 0.8) || [bobPos.x, bobPos.z];
  bobPos.set(bx, 0.1, bz);
  if (Math.random() < dt * (surging ? 6 : 1.5)) ripple(bx, bz, surging ? 1.6 : 0.9);

  // 界面
  $('marker').style.left = f.tension * 100 + '%';
  $('stamina').firstElementChild.style.width = (f.stamina / f.max) * 100 + '%';
  const act = f.warn > 0 ? f.warnMode : f.mode;
  $('fight').classList.toggle('shake', !!act || f.tension > Z_RED);
  $('fight').dataset.act = act;
  let msg = '';
  if (act === 'surge') msg = '发力了，慢点敲！';
  else if (act === 'slack') msg = '回头了，快敲！';
  else if (f.tension > Z_RED) msg = '要断了！慢点';
  else if (f.tension < Z_SLACK) msg = '太松，快敲！';
  $('fightMsg').textContent = msg;
}

function success(roll) {
  const f = roll.fish;
  const snapshot = roll.demo ? JSON.stringify(save) : null; // 体验台拉的鱼不计成绩
  combo++;
  save.caught++; save.streak = 0; save.tutorialDone = true;
  const old = save.records[f.id] || 0;
  const isRecord = roll.kg > old;
  const firstTime = !old, nth = FISH.filter((x) => save.records[x.id]).length + (firstTime ? 1 : 0);
  if (isRecord) save.records[f.id] = roll.kg;
  if (!save.best || roll.kg > save.best.kg) save.best = { name: f.name, kg: roll.kg };
  save.counts[f.id] = (save.counts[f.id] || 0) + 1;
  const wk = thisWeek();
  if (!wk.best || roll.kg > wk.best.kg) wk.best = { name: f.name, kg: roll.kg };
  const pts = Math.round(pointsOf(f, roll.kg) * (roll.bell ? BELL_POINTS : 1));
  save.points += pts; wk.points = (wk.points || 0) + pts;
  // 鱼护：保护鱼类放流；鱼护满了也只能放掉
  const price = priceOf(f, roll.kg);
  let keep;
  if (f.protect) keep = '';
  else if (save.creel.length >= CREEL_MAX) keep = '鱼护满了，这条只好放了。先去店里把鱼卖掉';
  else { save.creel.push({ id: f.id, kg: roll.kg, price }); keep = `值 ${price} 金币 · 已放进鱼护 ${save.creel.length}/${CREEL_MAX}`; }
  persist(); refreshHud();
  vibrate([40, 60, 120]);
  const rar = RARITY[f.rarity];
  const CHEER = [null,
    ['小是小了点，好歹不是空军', '蚊子腿也是肉', '开张了！'],
    ['稳稳的幸福', '今晚加个菜', '这条可以，没白等'],
    ['漂亮！这条可以发朋友圈了', '手感对了，今天状态在线'],
    ['稀有！今天这班没白上', '出货了！同事都得来看一眼'],
    ['传说！！快截图，不然没人信', '这一竿，够吹一年']];
  const cheer = roll.size01 > 0.75 && f.rarity < 4 ? `好大一条！这个头在${f.name}里算巨物了` : pickOne(CHEER[f.rarity]);
  const cardHtml = `
    <span class="tag" style="background:${rar.color}">${rar.name}</span>
    <div>${fishSvg(rar.color, 0.55 + roll.size01 * 0.45)}</div>
    <h2>${f.name}</h2>
    <div class="big">${jin(roll.kg)} · ${roll.cm.toFixed(0)} cm</div>
    <div class="pts">+${pts} 积分${roll.bell ? '<small>　挂铃铛八折</small>' : ''}</div>
    <div class="sub">${roll.demo ? '体验台的鱼，不计成绩' : cheer}</div>
    ${roll.demo ? '' : f.protect ? '<div class="sub">国家保护鱼类 · 拍照留念后已放流</div>' : `<div class="sub">${keep}</div>`}
    ${isRecord ? `<div class="rec">${old ? '刷新个人纪录！' : '首次钓到！'}</div>` : `<div class="sub">个人纪录 ${jin(old)}</div>`}
    <button id="cardBtn">再来一竿</button>`;
  // 演出里要盖的章
  const stamps = [];
  if (roll.size01 > 0.75) stamps.push(['巨物！', '#e8573f']);
  if (firstTime) stamps.push([`新鱼种 · 图鉴 ${nth}/${FISH.length}`, '#2f7f8f']);
  else if (isRecord) stamps.push([`新纪录！${jin(old)} → ${jin(roll.kg)}`, '#b7791f']);
  if (f.spots) stamps.push(['今日限定', '#a56bff']);
  if (combo >= 3) stamps.push([`${combo} 连竿！`, '#3fae78']);
  if (f.protect) stamps.push(['保护鱼类 · 拍照放流', '#5b6a6f']);
  if (snapshot) { for (const k of Object.keys(save)) delete save[k]; Object.assign(save, JSON.parse(snapshot)); persist(); refreshHud(); combo--; }
  const from = bobPos.clone();
  endCast();
  startShow(roll, from, stamps, pts, cardHtml);
}

// ───────────────────────── 上鱼的演出 ─────────────────────────
// 体力条清空到结算卡片之间的那一段：鱼跃出水面 → 剪影 → 揭晓 → 称重 → 盖章。稀有度越高越隆重。
let show = null, combo = 0;
const SHOW_LEAP = [0.45, 0.45, 0.55, 0.75, 1.0, 1.5]; // 出水飞到手里要多久（秒），按稀有度
const SHOW_HOLD = [0, 0.05, 0.1, 0.3, 0.5, 0.9]; // 落到手里后，剪影再憋多久才揭晓
const SHOW_ROLL = [0, 0.25, 0.4, 0.7, 1.0, 1.6]; // 称重数字滚多久
const SHOW_TAIL = [0, 0.35, 0.5, 0.8, 1.2, 1.8]; // 全部出完后再停多久
const VIBE = [null, 30, [30, 40, 60], [40, 40, 40, 40, 100], [60, 40, 60, 40, 60, 40, 200], [100, 50, 100, 50, 100, 50, 100, 50, 400]];

// 光晕、光芒、光柱、水花
function glowTexture(rays) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  if (rays) {
    x.translate(128, 128);
    for (let i = 0; i < 14; i++) {
      x.rotate((Math.PI * 2) / 14);
      const g = x.createLinearGradient(0, 0, 0, -128);
      g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(-7, 0); x.lineTo(0, -128); x.lineTo(7, 0); x.fill();
    }
  } else {
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(c);
}
const fxMat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(glowTexture(false)));
const rays = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(glowTexture(true)));
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.5, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
glow.visible = rays.visible = beam.visible = false;
glow.renderOrder = rays.renderOrder = 6;
scene.add(glow, rays, beam);
const SPRAY_N = 90, sprayPos = new Float32Array(SPRAY_N * 3), sprayVel = new Float32Array(SPRAY_N * 3);
const sprayGeo = new THREE.BufferGeometry();
sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
spray.frustumCulled = false; spray.visible = false;
scene.add(spray);
let sprayT = 9;
function burst(at, power, color) {
  for (let i = 0; i < SPRAY_N; i++) {
    const a = Math.random() * 6.28, sp = rand(0.4, 1) * power;
    sprayPos[i * 3] = at.x; sprayPos[i * 3 + 1] = at.y + 0.1; sprayPos[i * 3 + 2] = at.z;
    sprayVel[i * 3] = Math.cos(a) * sp * 0.55; sprayVel[i * 3 + 1] = rand(0.6, 1.4) * power; sprayVel[i * 3 + 2] = Math.sin(a) * sp * 0.55;
  }
  spray.material.color.set(color); spray.visible = true; sprayT = 0;
}

function startShow(roll, from, stamps, pts, cardHtml) {
  const f = roll.fish, r = f.rarity;
  const model = makeFishModel(f);
  const size = clamp(roll.cm / 100, 0.22, 2.4) * 1.9 + 0.25; // 比真实尺寸夸大一些，不然小鱼看不见
  model.scale.setScalar(size);
  if (r >= 3) setSilhouette(model, true); // 少见以上先给剪影
  scene.add(model);
  const to = new THREE.Vector3(player.position.x + Math.sin(yaw) * 1.7, 2.0 + (r >= 4 ? 0.5 : 0) + size * 0.2, player.position.z + Math.cos(yaw) * 1.7);
  show = {
    roll, r, model, size, from, to, stamps, pts, cardHtml, t: 0,
    reveal: r >= 3 ? SHOW_LEAP[r] + SHOW_HOLD[r] : SHOW_LEAP[r] * 0.55, revealed: false, stampN: 0,
    end: SHOW_LEAP[r] + SHOW_HOLD[r] + SHOW_ROLL[r] + stamps.length * 0.22 + SHOW_TAIL[r],
    shake: clamp(0.06 + roll.kg / 60, 0.06, 0.5), spin: 0,
  };
  const color = RARITY[r].color;
  glow.material.color.set(color); rays.material.color.set(color);
  beam.position.set(from.x, 20, from.z); beam.visible = r >= 5;
  burst(from, 3 + r * 1.3, '#ffffff');
  for (let i = 0; i < 2 + r; i++) ripple(from.x + rand(-0.6, 0.6), from.z + rand(-0.6, 0.6), 1.2 + i * 0.5);
  $('showFx').style.display = 'block';
  $('showFx').dataset.r = r;
  $('sfDim').style.opacity = 0; $('sfFlash').style.opacity = 0;
  $('sfTag').textContent = ''; $('sfName').textContent = ''; $('sfKg').textContent = ''; $('sfStamps').innerHTML = '';
  $('sfTag').style.background = color; $('sfTag').style.display = 'none';
  $('sfBig').style.display = 'none';
  vibrate(r >= 3 ? [40, 30, 40] : 30);
  setState(S.SHOW);
}

function updateShow(dt, time) {
  const s = show, r = s.r;
  s.t += dt;
  // 出水：一条抛物线飞到角色面前，边飞边翻
  const a = clamp(s.t / SHOW_LEAP[r], 0, 1), e = 1 - Math.pow(1 - a, 2.4);
  s.model.position.lerpVectors(s.from, s.to, e);
  s.model.position.y += Math.sin(a * Math.PI) * (2.2 + r * 0.7);
  if (r >= 5 && s.revealed) s.spin += dt * 2.2; // 传说鱼在空中慢慢转一圈
  s.model.rotation.set(0, camYaw + s.spin, a < 1 ? (1 - a) * -(5 + r * 2) : Math.sin(time * 7) * 0.2 * (s.revealed ? 1 : 0.3));
  // 揭晓：剪影变成鱼，闪一下，出名字，开始称重
  if (!s.revealed && s.t >= s.reveal) {
    s.revealed = true;
    setSilhouette(s.model, false);
    $('sfTag').textContent = RARITY[r].name; $('sfTag').style.display = 'inline-block';
    const name = $('sfName'); name.textContent = s.roll.fish.name; name.classList.remove('pop'); void name.offsetWidth; name.classList.add('pop');
    if (r >= 5) $('sfBig').style.display = 'block';
    if (r >= 4) burst(s.to, 4 + r, r >= 5 ? '#ffd23f' : RARITY[r].color);
    vibrate(VIBE[r]);
  }
  if (s.revealed) {
    const k = clamp((s.t - s.reveal) / Math.max(0.01, SHOW_ROLL[r]), 0, 1);
    $('sfKg').textContent = `${jin(s.roll.kg * (1 - Math.pow(1 - k, 3)))}${k >= 1 ? `　+${s.pts} 积分` : ''}`;
    // 称完重，一个一个盖章
    const due = Math.floor((s.t - s.reveal - SHOW_ROLL[r]) / 0.22) + 1;
    while (s.stampN < Math.min(due, s.stamps.length)) {
      const [text, color] = s.stamps[s.stampN++];
      const el = document.createElement('span');
      el.textContent = text; el.style.background = color;
      $('sfStamps').appendChild(el);
      vibrate(25);
    }
  }
  // 光：揭晓前是一团暗光，揭晓后亮起来；稀有以上加旋转的光芒
  const lit = s.revealed ? 1 : 0.35, pulse = 1 + Math.sin(time * 6) * 0.08;
  glow.visible = r >= 2 && a > 0.5;
  rays.visible = r >= 4 && s.revealed;
  for (const m of [glow, rays]) { m.position.copy(s.model.position); m.quaternion.copy(camera.quaternion); }
  glow.scale.setScalar(s.size * (2.2 + r * 0.5) * pulse); glow.material.opacity = Math.min(0.55, 0.25 + r * 0.08) * lit;
  rays.scale.setScalar(s.size * (3.5 + r) * pulse); rays.rotateZ(time * 0.6); rays.material.opacity = 0.38;
  if (beam.visible) { beam.material.opacity = 0.55 * clamp(1.4 - s.t / (s.end * 0.6), 0, 1); beam.rotation.y = time; }
  $('sfDim').style.opacity = (r >= 5 ? 0.72 : r >= 4 ? 0.4 : 0) * clamp(s.t / 0.4, 0, 1);
  // 揭晓那一下的白闪，按时间淡出
  const fl = s.revealed ? 1 - (s.t - s.reveal) / (0.25 + r * 0.09) : 0;
  $('sfFlash').style.opacity = Math.max(0, fl) * (r >= 5 ? 1 : r >= 3 ? 0.75 : 0.3);
  if (s.t >= s.end) finishShow();
}
function finishShow() {
  const s = show;
  if (!s) return;
  scene.remove(s.model);
  s.model.traverse((m) => { if (m.isMesh) m.geometry.dispose(); });
  glow.visible = rays.visible = beam.visible = false;
  $('showFx').style.display = 'none';
  show = null;
  showCard(false, s.cardHtml);
}
// 小鱼的演出随时能点掉；好鱼至少看到揭晓
function skipShow() { if (show && (show.r <= 2 || show.revealed)) finishShow(); }

// 体验台（测试用）：不用等口，直接拉一条指定档位的鱼
function demoFight(kind) {
  if (state !== S.IDLE) return;
  let pt = null;
  for (let d = 6; d <= 26 && !pt; d += 2) {
    const x = player.position.x + Math.sin(yaw) * d, z = player.position.z + Math.cos(yaw) * d, w = waterAt(x, z);
    if (w) pt = { x, z, w };
  }
  if (!pt) { toast('先走到水边、面朝水面，再点体验', 2600); return; }
  const r = kind === 'big' ? 2 : Number(kind);
  const roll = makeRoll(pickOne(FISH.filter((f) => f.rarity === r)), kind === 'big' ? 0.95 : rand(0.2, 0.6));
  roll.w = pt.w; roll.demo = true;
  riding = false;
  bobPos.set(pt.x, 0.1, pt.z); cast.to.copy(bobPos);
  bobber.visible = true; fishLine.visible = true;
  wait = { roll, fakes: [], fakeUntil: -1, biteAt: 0, noBiteAt: Infinity, bell: false, starAt: Infinity, starRate: 0 };
  startFight();
}

// 空军只从提竿之后算：提竿了却没把鱼拉上来（提早了、断线、脱钩、拉上来的是破烂）。
// 抛到岸上、等了一轮没口、鱼咬了没提竿，这三种没有提竿，不算空军，也不打断连续空军的计数。
const COUNTS_AS_SKUNK = { early: true, snap: true, unhook: true, junk: true };
const MISS_TITLE = { shore: '抛歪了', nobite: '没口', late: '跑鱼了' };
function fail(type, junkItem) {
  const counted = !!COUNTS_AS_SKUNK[type];
  if (counted) {
    combo = 0;
    save.skunk++; save.streak++;
    save.maxStreak = Math.max(save.maxStreak, save.streak);
    const wk = thisWeek();
    wk.skunk++; wk.maxStreak = Math.max(wk.maxStreak, save.streak);
  }
  if (junkItem) save.junk[junkItem.id] = (save.junk[junkItem.id] || 0) + 1;
  persist(); refreshHud();
  vibrate(type === 'snap' ? [120, 40, 120] : 60);
  const junkHtml = junkItem ? `<div class="junk">钓上来一只<b>${junkItem.name}</b>。${junkItem.desc}</div>` : '';
  showCard(true, `
    <span class="tag" style="background:#1d2a26">${FAIL_TITLE[type]}</span>
    <h2>${counted ? '空军！' : MISS_TITLE[type]}</h2>
    ${junkHtml}
    <div class="sub">${pickOne(ROAST[type])}</div>
    ${counted ? `<div class="rec">连续空军 ${save.streak} 竿${save.streak >= save.maxStreak && save.streak > 1 ? ' · 个人新高' : ''}</div>`
    : '<div class="sub">没提竿，这一竿不算空军</div>'}
    <button id="cardBtn">再来一竿</button>`);
  endCast();
}

function fishSvg(color, scale) {
  return `<svg viewBox="0 0 150 80"><g transform="translate(75 40) scale(${scale.toFixed(2)}) translate(-75 -40)">
    <path d="M18 40 C40 10, 92 8, 116 40 C92 72, 40 70, 18 40 Z" fill="${color}"/>
    <path d="M110 40 L140 18 L134 40 L140 62 Z" fill="${color}"/>
    <path d="M58 16 L76 4 L84 18 Z" fill="${color}" opacity=".8"/>
    <circle cx="38" cy="35" r="4.5" fill="#fff"/><circle cx="37" cy="35" r="2.2" fill="#1d2a26"/>
    <path d="M52 30 Q60 40 52 52" stroke="#fff" stroke-width="2" fill="none" opacity=".6"/>
  </g></svg>`;
}

function showCard(isFail, html) {
  $('cardBox').innerHTML = html;
  const card = $('card');
  card.classList.toggle('fail', isFail);
  card.style.display = 'flex';
  resultLock = 0.5; // 防止搏鱼时的连按直接把卡片点掉
  $('cardBtn').addEventListener('click', () => { if (resultLock <= 0) closeResult(); });
  setState(S.RESULT);
}
$('card').addEventListener('click', () => closeResult()); // 点卡片外的任何位置也能继续
function closeResult() {
  if (resultLock > 0) return;
  $('card').style.display = 'none';
  setState(S.IDLE);
}

// ───────────────────────── 老板键 ─────────────────────────
let bossOn = false;
function buildBossTable() {
  const cols = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const head = ['区域', '负责人', '7月', '8月', '9月', 'Q3合计', '环比', '完成率'];
  const areas = ['华东一区', '华东二区', '华南', '华北', '西南', '西北', '华中', '东北', '海外', '线上直营', '渠道分销', '大客户部'];
  const names = ['—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—'];
  let html = '<tr>' + cols.map((c) => `<th>${c}</th>`).join('') + '</tr>';
  html += '<tr><th>1</th>' + head.map((h) => `<td><b>${h}</b></td>`).join('') + '</tr>';
  let s = 7;
  const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  areas.forEach((a, i) => {
    const m = [0, 0, 0].map(() => Math.round(180 + r() * 900));
    const sum = m[0] + m[1] + m[2];
    html += `<tr><th>${i + 2}</th><td>${a}</td><td>${names[i]}</td><td>${m[0]}.0</td><td>${m[1]}.0</td><td>${m[2]}.0</td><td>${sum}.0</td><td>${(r() * 30 - 10).toFixed(1)}%</td><td>${(70 + r() * 40).toFixed(1)}%</td></tr>`;
  });
  for (let i = areas.length + 2; i < 40; i++) html += `<tr><th>${i}</th>${'<td>&nbsp;</td>'.repeat(8)}</tr>`;
  $('bossTable').innerHTML = html;
}
function toggleBoss() {
  bossOn = !bossOn;
  $('boss').style.display = bossOn ? 'block' : 'none';
  document.title = bossOn ? 'Q3 数据汇总.xlsx' : BASE_TITLE;
  if (bossOn) { holding = false; actEl.classList.remove('down'); for (const k in keys) keys[k] = false; }
}
buildBossTable();

// ───────────────────────── 小地图 ─────────────────────────
// 先把整个世界画在一张大画布上，再盖一层迷雾；小地图只截取角色周围一块，点开是全图
const MW = { x0: -480, x1: 480, z0: FAR_Z - 45, z1: 84, k: 1.5 }; // k = 每米几个像素
const wx = (x) => (x - MW.x0) * MW.k, wz = (z) => (z - MW.z0) * MW.k;
const worldMap = document.createElement('canvas');
worldMap.width = (MW.x1 - MW.x0) * MW.k; worldMap.height = (MW.z1 - MW.z0) * MW.k;
{
  const c = worldMap.getContext('2d'), K = MW.k;
  const circle = (o, color) => { c.fillStyle = color; c.beginPath(); c.arc(wx(o.x), wz(o.z), o.r * K, 0, 6.3); c.fill(); };
  c.fillStyle = '#6f9a7f'; c.fillRect(0, 0, worldMap.width, worldMap.height); // 山
  c.fillStyle = '#9ccf84'; c.fillRect(wx(BOUND.x0), wz(-60), (BOUND.x1 - BOUND.x0) * K, (BOUND.z1 + 60) * K);
  c.fillStyle = '#86b56c'; c.fillRect(wx(BOUND.x0), wz(-56), 180 * K, 64 * K); // 芦苇荡
  c.fillStyle = '#8fb59a'; c.fillRect(0, 0, worldMap.width, wz(FAR_Z)); // 对岸
  c.fillStyle = '#4f9aa6'; c.beginPath(); c.moveTo(0, wz(FAR_Z)); c.lineTo(worldMap.width, wz(FAR_Z));
  for (let x = MW.x1; x >= MW.x0; x -= 5) c.lineTo(wx(x), wz(bankZ(x)));
  c.closePath(); c.fill();
  c.fillStyle = '#cfcabb'; c.fillRect(wx(NORTH.x0), wz(NORTH.z0 - 1), (NORTH.x1 - NORTH.x0) * K, 11 * K);
  c.fillStyle = '#b9c2c4'; for (let x = -250; x < -76; x += 12) c.fillRect(wx(x), wz(FAR_Z - 34), 8 * K, 16 * K);
  c.fillStyle = '#d6c79a'; c.beginPath(); c.ellipse(wx(ISLE.x), wz(ISLE.z), ISLE.a * K, ISLE.b * K, 0, 0, 6.3); c.fill();
  c.fillStyle = '#8cc071'; c.beginPath(); c.ellipse(wx(ISLE.x), wz(ISLE.z), (ISLE.a - 6) * K, (ISLE.b - 3.5) * K, 0, 0, 6.3); c.fill();
  c.fillStyle = '#7a4a3a'; c.save(); c.translate(wx(WRECK.x), wz(WRECK.z)); c.rotate(-0.5); c.fillRect(-17 * K, -4 * K, 34 * K, 8 * K); c.restore();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = '#3f9fc0'; c.lineWidth = STREAM_HW * 2 * K; c.beginPath();
  for (let z = FALL.z; z >= -54; z -= 3) c.lineTo(wx(streamX(z)), wz(z));
  c.stroke();
  for (const o of [{ x: 0, z: 0, r: POND_R }, WILD, FALL, LAKE]) circle(o, '#3f9fc0');
  c.fillStyle = '#3f9fc0'; c.fillRect(wx(BASIN.x0), wz(bankZ(290) - 1), 16 * K, 21 * K);
  c.strokeStyle = '#e0d2ac'; c.lineWidth = 2.6 * K;
  for (const road of ROADS) {
    c.beginPath();
    road.forEach(([x, z], i) => (i ? c.lineTo(wx(x), wz(z)) : c.moveTo(wx(x), wz(z))));
    c.stroke();
  }
  c.fillStyle = '#d8d2c2'; c.fillRect(wx(PIER_X - 2), wz(PIER_BZ - PIER_LEN), 4 * K, (PIER_LEN + 2) * K);
  c.fillStyle = '#c8cdd0'; c.fillRect(wx(BRIDGE_X - 5), wz(FAR_Z - 40), 10 * K, (PIER_BZ + 22 - FAR_Z + 40) * K);
  c.fillStyle = '#d9573f'; for (const tz of TOWER_Z) c.fillRect(wx(BRIDGE_X - 8), wz(tz - 3), 16 * K, 6 * K);
  c.fillStyle = '#efe9dc'; for (const h of HOUSES) c.fillRect(wx(h.x - 4), wz(h.z - 3), 8 * K, 6 * K);
  c.fillStyle = '#8d8f8a'; c.fillRect(wx(SHED.x - 8), wz(SHED.z - 5), 16 * K, 10 * K);
  c.fillStyle = '#c2553f'; c.fillRect(wx(11) - 5, wz(POND_R + 11) - 5, 10, 10);
  c.font = '700 24px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  c.fillStyle = '#12352f'; c.textAlign = 'center';
  for (const [t, x, z] of [['渔场', 0, 26], ['码头', PIER_X + 24, PIER_BZ - 12], ['长  江', 60, -112], ['芦苇荡', -400, -22], ['小河', -172, 0], ['老镇', 215, -8], ['船厂', 316, -16], ['大桥', BRIDGE_X + 28, -30], ['江心洲', ISLE.x + 8, ISLE.z + 5], ['江城', -175, FAR_Z - 22]]) c.fillText(t, wx(x), wz(z));
}
// 迷雾：按 30 米一格记录去过哪里，存进存档
const FOG_CELL = 30;
const FOG_COLS = Math.ceil((MW.x1 - MW.x0) / FOG_CELL), FOG_ROWS = Math.ceil((MW.z1 - MW.z0) / FOG_CELL);
const fogMap = document.createElement('canvas');
fogMap.width = worldMap.width; fogMap.height = worldMap.height;
const fogCtx = fogMap.getContext('2d');
fogCtx.fillStyle = '#56625f'; fogCtx.fillRect(0, 0, fogMap.width, fogMap.height);
fogCtx.globalCompositeOperation = 'destination-out';
const fogBits = save.fog && save.fog.length === FOG_COLS * FOG_ROWS ? save.fog.split('') : new Array(FOG_COLS * FOG_ROWS).fill('0');
function punch(ci, cj) {
  const cx = (ci + 0.5) * FOG_CELL * MW.k, cy = (cj + 0.5) * FOG_CELL * MW.k, r = FOG_CELL * MW.k * 1.25;
  const g = fogCtx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  fogCtx.fillStyle = g; fogCtx.beginPath(); fogCtx.arc(cx, cy, r, 0, 6.3); fogCtx.fill();
}
fogBits.forEach((b, i) => { if (b === '1') punch(i % FOG_COLS, Math.floor(i / FOG_COLS)); });
function revealAt(x, z) {
  const ci = Math.floor((x - MW.x0) / FOG_CELL), cj = Math.floor((z - MW.z0) / FOG_CELL);
  let changed = false;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = ci + di, j = cj + dj;
    if (i < 0 || j < 0 || i >= FOG_COLS || j >= FOG_ROWS || fogBits[j * FOG_COLS + i] === '1') continue;
    fogBits[j * FOG_COLS + i] = '1'; punch(i, j); changed = true;
  }
  if (changed) { save.fog = fogBits.join(''); persist(); }
}

const mmEl = $('minimap');
const MM = 132, MM_DPR = Math.min(2, window.devicePixelRatio || 1);
mmEl.width = mmEl.height = MM * MM_DPR;
const mmCtx = mmEl.getContext('2d');
const MM_VIEW = 230; // 小地图显示角色周围多少米
function arrow(c, x, y, s) {
  c.save(); c.translate(x, y); c.rotate(Math.atan2(Math.sin(yaw), -Math.cos(yaw))); c.scale(s, s);
  c.fillStyle = '#e8573f'; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(0, -6.5); c.lineTo(4.5, 4.5); c.lineTo(0, 2); c.lineTo(-4.5, 4.5); c.closePath();
  c.stroke(); c.fill(); c.restore();
}
function dot(c, x, y, r, color) {
  c.fillStyle = color; c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); c.stroke();
}
function drawMinimap() {
  const c = mmCtx, p = player.position;
  c.setTransform(MM_DPR, 0, 0, MM_DPR, 0, 0);
  c.fillStyle = '#56625f'; c.fillRect(0, 0, MM, MM);
  const sx = wx(p.x - MM_VIEW / 2), sy = wz(p.z - MM_VIEW / 2), sw = MM_VIEW * MW.k;
  c.drawImage(worldMap, sx, sy, sw, sw, 0, 0, MM, MM);
  c.drawImage(fogMap, sx, sy, sw, sw, 0, 0, MM, MM);
  const mx = (x) => ((x - p.x) / MM_VIEW + 0.5) * MM, mz = (z) => ((z - p.z) / MM_VIEW + 0.5) * MM;
  for (const sp of SPOTS) if (save.spots[sp.id]) dot(c, mx(sp.x), mz(sp.z), 3.2, '#ffd23f');
  if (!aboard) dot(c, mx(boat.x), mz(boat.z), 2.6, '#8a6238');
  arrow(c, MM / 2, MM / 2, 1);
  c.font = '600 9px -apple-system, "PingFang SC", sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'center';
  c.fillText('北', MM / 2, 10);
}

// 全图：点小地图或按 M 打开
const bigEl = $('bigmapCanvas');
let bigOn = false;
function toggleBigMap() {
  bigOn = !bigOn;
  $('bigmap').style.display = bigOn ? 'flex' : 'none';
  if (bigOn) drawBigMap();
}
function drawBigMap() {
  if (bigEl.width !== worldMap.width) { bigEl.width = worldMap.width; bigEl.height = worldMap.height; }
  const c = bigEl.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(worldMap, 0, 0);
  c.drawImage(fogMap, 0, 0);
  c.font = '700 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'; c.textAlign = 'center';
  for (const sp of SPOTS) {
    if (!save.spots[sp.id]) continue;
    dot(c, wx(sp.x), wz(sp.z), 8, '#ffd23f');
    c.fillStyle = '#fff'; c.strokeStyle = '#12352f'; c.lineWidth = 4;
    c.strokeText(sp.name, wx(sp.x), wz(sp.z) - 14); c.fillText(sp.name, wx(sp.x), wz(sp.z) - 14);
  }
  if (!aboard) dot(c, wx(boat.x), wz(boat.z), 6, '#8a6238');
  arrow(c, wx(player.position.x), wz(player.position.z), 2.6);
}
mmEl.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleBigMap(); });
$('bigmap').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleBigMap(); });

// ───────────────────────── 时间与天气 ─────────────────────────
// 时间用设备的本地时间；天气取所选省份省会的实时天气。pvTime / pvWeather 是测试用的预览值。
const qs = new URLSearchParams(location.search);
const env = {
  province: save.province, weather: 'sunny', temp: null, live: false,
  hour: 12, band: 'day', cur: 'sunny',
  pvTime: qs.has('time') ? Number(qs.get('time')) : null,
  pvWeather: WEATHER_NAME[qs.get('weather')] ? qs.get('weather') : null,
};
async function loadWeather() {
  const d = await fetchWeather(env.province);
  if (d) { env.weather = d.kind; env.temp = d.temp; env.live = true; } else { env.weather = 'sunny'; env.temp = null; env.live = false; }
  if (envOpen) renderEnv();
}
loadWeather();
setInterval(loadWeather, 30 * 60 * 1000);

const SKY_DAY = new THREE.Color('#a9d8ea'), SKY_NIGHT = new THREE.Color('#111a30'), SKY_WARM = new THREE.Color('#f2a877');
const SUN_DAY = new THREE.Color('#fff3d6'), SUN_WARM = new THREE.Color('#ff9a4d'), SUN_NIGHT = new THREE.Color('#9db4ff');
const SKY_GREY = { cloudy: ['#b3bfc6', 0.55], fog: ['#cfd6d8', 0.85], rain: ['#8f9ba3', 0.8], storm: ['#5c6770', 0.9], snow: ['#d9e0e4', 0.8] };
const LIGHT_W = { sunny: 1, cloudy: 0.82, fog: 0.8, rain: 0.66, storm: 0.5, snow: 0.86 };
const FOG_W = { sunny: [90, 560], cloudy: [80, 500], fog: [14, 150], rain: [50, 340], storm: [40, 260], snow: [45, 300] };
const tmpC = new THREE.Color(), tmpG = new THREE.Color();
let envFirst = true, flashT = 0, nextFlash = 6;

// 雨：围着镜头的一团短线；雪：一团白点
const RAIN_N = 900, SNOW_N = 700;
const rainOff = new Float32Array(RAIN_N * 3), rainPos = new Float32Array(RAIN_N * 6);
const snowOff = new Float32Array(SNOW_N * 3), snowPos = new Float32Array(SNOW_N * 3);
for (let i = 0; i < RAIN_N; i++) { rainOff[i * 3] = rand(-28, 28); rainOff[i * 3 + 1] = rand(0, 26); rainOff[i * 3 + 2] = rand(-28, 28); }
for (let i = 0; i < SNOW_N; i++) { snowOff[i * 3] = rand(-24, 24); snowOff[i * 3 + 1] = rand(0, 20); snowOff[i * 3 + 2] = rand(-24, 24); }
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#d5e4ea', transparent: true, opacity: 0.5, fog: false }));
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.17, transparent: true, opacity: 0.9, fog: false }));
rain.frustumCulled = snow.frustumCulled = false;
rain.visible = snow.visible = false;
scene.add(rain, snow);

function updateEnv(dt, time) {
  const now = new Date();
  const h = env.pvTime ?? now.getHours() + now.getMinutes() / 60;
  const w = env.pvWeather || env.weather;
  env.hour = h; env.band = timeBand(h); env.cur = w;
  // 白天的程度 0~1：日出 5:20–7:20 渐亮，日落 17:40–19:40 渐暗；日出日落前后天色偏暖
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const dayness = sm(5.3, 7.3, h) * (1 - sm(17.6, 19.6, h));
  const warm = Math.max(0, 1 - Math.abs(h - 6.4) / 1.3, 1 - Math.abs(h - 18.5) / 1.3);
  tmpC.copy(SKY_NIGHT).lerp(SKY_DAY, dayness).lerp(SKY_WARM, warm * 0.85);
  const grey = SKY_GREY[w];
  if (grey) { tmpG.set(grey[0]).multiplyScalar(0.22 + 0.78 * dayness); tmpC.lerp(tmpG, grey[1]); }
  const k = envFirst ? 1 : 1 - Math.exp(-dt * 1.5);
  envFirst = false;
  SKY.lerp(tmpC, k);
  scene.fog.color.copy(SKY);
  const L = LIGHT_W[w];
  // 雷雨时偶尔打闪
  let flash = 0;
  if (w === 'storm') {
    nextFlash -= dt;
    if (nextFlash <= 0) { flashT = 0.22; nextFlash = rand(5, 13); }
    if (flashT > 0) { flashT -= dt; flash = 1.6 * (flashT / 0.22); }
  }
  hemi.intensity = lerp(hemi.intensity, lerp(0.42, 1.15, dayness) * L, k) + flash;
  sun.intensity = lerp(sun.intensity, lerp(0.12, 1.6, dayness) * L * (w === 'sunny' || w === 'cloudy' ? 1 : 0.7), k);
  sun.color.copy(SUN_NIGHT).lerp(SUN_DAY, dayness).lerp(SUN_WARM, warm * 0.7);
  uDim.value = lerp(uDim.value, lerp(0.3, 1, dayness) * lerp(1, L, 0.6), k) + flash * 0.15;
  const [fn, ff] = FOG_W[w], nightFar = lerp(0.72, 1, dayness);
  scene.fog.near = lerp(scene.fog.near, fn, k);
  scene.fog.far = lerp(scene.fog.far, ff * nightFar, k);
  tmpG.copy(SKY).convertLinearToSRGB();
  uFogColor.value.set(tmpG.r, tmpG.g, tmpG.b);
  uFogNear.value = scene.fog.near; uFogFar.value = scene.fog.far;

  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  rain.visible = w === 'rain' || w === 'storm';
  snow.visible = w === 'snow';
  if (rain.visible) {
    const sp = w === 'storm' ? 40 : 28, slant = w === 'storm' ? 0.4 : 0.12, len = w === 'storm' ? 1.3 : 0.9;
    for (let i = 0; i < RAIN_N; i++) {
      let y = rainOff[i * 3 + 1] - sp * dt;
      if (y < -3) y += 29;
      rainOff[i * 3 + 1] = y;
      const x = cx + rainOff[i * 3] + y * slant, z = cz + rainOff[i * 3 + 2], yy = cy - 6 + y;
      rainPos[i * 6] = x; rainPos[i * 6 + 1] = yy; rainPos[i * 6 + 2] = z;
      rainPos[i * 6 + 3] = x + slant * len; rainPos[i * 6 + 4] = yy + len; rainPos[i * 6 + 5] = z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  if (snow.visible) {
    for (let i = 0; i < SNOW_N; i++) {
      let y = snowOff[i * 3 + 1] - 2.3 * dt;
      if (y < -3) y += 23;
      snowOff[i * 3 + 1] = y;
      snowPos[i * 3] = cx + snowOff[i * 3] + Math.sin(time * 0.8 + i) * 0.6;
      snowPos[i * 3 + 1] = cy - 6 + y;
      snowPos[i * 3 + 2] = cz + snowOff[i * 3 + 2] + Math.cos(time * 0.6 + i * 1.7) * 0.6;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }
  // 左上角的天气牌
  const cap = CAPITALS.find((c) => c[0] === env.province)[1];
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const text = `${cap} · ${WEATHER_NAME[w]}${env.temp !== null && !env.pvWeather ? ` ${env.temp}°` : ''} · ${BAND_NAME[env.band]} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const chip = $('envChip');
  if (chip.textContent !== text) chip.textContent = text;
}

// 天气面板：鱼情、选省份、测试用的预览
let envOpen = false, pvDay = 0;
function renderEnv() {
  const [t, w] = fishReport(env.band, env.cur);
  const btn = (attr, val, label, on) => `<button data-${attr}="${val}" class="${on ? 'on' : ''}">${label}</button>`;
  $('envBox').innerHTML = `
    <div class="phead"><b>现在的鱼情</b></div>
    <p class="etext">${t}。<br>${w}。</p>
    ${env.live || env.pvWeather ? '' : '<p class="etext warn">没取到实时天气，先按晴天算。</p>'}
    <div class="phead"><b>你的省份</b>　天气跟省会的真实天气走</div>
    <div class="egrid">${CAPITALS.map((c) => btn('prov', c[0], c[0], c[0] === env.province)).join('')}</div>
    <div class="phead" style="margin-top:12px"><b>预览</b>　只是测试用，正式版没有</div>
    <div class="egrid">${[['', '实时'], ['6.4', '清晨'], ['12', '白天'], ['18.5', '傍晚'], ['23', '夜晚']].map(([v, l]) => btn('pvt', v, l, String(env.pvTime ?? '') === v)).join('')}</div>
    <div class="egrid" style="margin-top:6px">${[['', '实时'], ...Object.entries(WEATHER_NAME)].map(([v, l]) => btn('pvw', v, l, (env.pvWeather || '') === v)).join('')}</div>
    <div class="egrid" style="margin-top:6px">${[[0, '今天的钓点'], [1, '明天的'], [2, '后天的']].map(([v, l]) => btn('pvd', v, l, pvDay === v)).join('')}</div>
    <div class="phead" style="margin-top:12px"><b>体验台</b>　面朝水面站好，点一下直接拉这一档的鱼，不计成绩</div>
    <div class="egrid">${[[1, '普通'], [2, '常见'], [3, '少见'], [4, '稀有'], [5, '传说'], ['big', '巨物']].map(([v, l]) => `<button data-demo="${v}">${l}</button>`).join('')}</div>
    <button id="envClose">关闭</button>`;
}
function toggleEnv() {
  envOpen = !envOpen;
  $('envPanel').style.display = envOpen ? 'flex' : 'none';
  if (envOpen) renderEnv();
}
$('envChip').addEventListener('pointerdown', (e) => { e.preventDefault(); if (state === S.IDLE || envOpen) toggleEnv(); });
$('envPanel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) { if (e.target.id === 'envPanel') toggleEnv(); return; }
  if (b.id === 'envClose') { toggleEnv(); return; }
  const d = b.dataset;
  if (d.demo !== undefined) { toggleEnv(); demoFight(d.demo); return; }
  if (d.prov !== undefined) {
    env.province = save.province = d.prov; save.provinceSet = true; persist();
    env.live = false; loadWeather();
  } else if (d.pvt !== undefined) env.pvTime = d.pvt === '' ? null : Number(d.pvt);
  else if (d.pvw !== undefined) env.pvWeather = d.pvw || null;
  else if (d.pvd !== undefined) { pvDay = Number(d.pvd); shiftDay(pvDay); }
  renderEnv();
});
if (!save.provinceSet) setTimeout(() => { if (state === S.IDLE && save.tutorialDone) toast('点左上角的天气，可以选你的省份', 3200); }, 5000);

// ───────────────────────── 每帧更新 ─────────────────────────
const tmpV = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3(0, 1, 0);
let portrait = false;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  portrait = h > w;
  camera.fov = portrait ? 68 : 55;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

function angLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

function updateMove(dt) {
  if (panel.isOpen || rank.isOpen) { walkPhase = 0; return false; }
  let ix = stick.x, iy = stick.y;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (keys.KeyW || keys.ArrowUp) iy += 1;
  if (keys.KeyS || keys.ArrowDown) iy -= 1;
  const mag = Math.min(1, Math.hypot(ix, iy));
  if (mag < 0.12) { walkPhase = 0; return false; }
  // 相对镜头方向移动
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  let dx = fx * iy + rx * ix, dz = fz * iy + rz * ix;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl; dz /= dl;
  yaw = angLerp(yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
  const p = player.position;
  const prevX = p.x, prevZ = p.z;
  const speed = aboard ? BOAT_SPEED : riding ? BIKE_SPEED : WALK_SPEED;
  const nx = p.x + dx * speed * mag * dt, nz = p.z + dz * speed * mag * dt;
  if (aboard) {
    p.x = nx; p.z = nz;
    boatLimits(p);
    boatYaw = angLerp(boatYaw, yaw, 1 - Math.exp(-dt * 3));
    if (Math.random() < dt * 5) ripple(p.x - Math.sin(boatYaw) * 2.6, p.z - Math.cos(boatYaw) * 2.6, 1.2); // 船尾的水花
    camYaw -= ix * 1.25 * dt * (iy < -0.3 ? 0.4 : 1);
    return true;
  }
  // 走不通就沿着障碍滑：先试整步，再只试 x，再只试 z
  if (landOK(nx, nz) || !landOK(p.x, p.z)) { p.x = nx; p.z = nz; }
  else if (landOK(nx, p.z)) p.x = nx;
  else if (landOK(p.x, nz)) p.z = nz;
  if ((nx < BOUND.x0 || nx > BOUND.x1 || nz > BOUND.z1) && edgeToastT <= 0) { toast('前面是山，过不去了'); edgeToastT = 3; }
  walkPhase += dt * 10 * mag;
  // 镜头只跟着左右方向转。往回走（朝镜头走）时不转，否则会原地绕圈
  camYaw -= ix * 1.25 * dt * (iy < -0.3 ? 0.4 : 1);
  return true;
}

function update(dt, time) {
  stateT += dt;
  if (resultLock > 0) resultLock -= dt;
  uTime.value = time;
  updateEnv(dt, time);
  if (edgeToastT > 0) edgeToastT -= dt;

  let moving = false;
  let wantRod = 0.9;
  let lineOut = false;

  if (state === S.IDLE) {
    moving = updateMove(dt);
    const near = nearWater(player.position.x, player.position.z);
    if (tut()) setHint(near ? GUIDE.idle : GUIDE.far);
    else setHint(near ? (isTouch ? '按住右下角按钮蓄力，松手抛竿' : '按住空格蓄力，松手抛竿') : '走到水边再抛竿');
    actEl.classList.toggle('guide', tut() && near);
    actEl.textContent = '抛竿';
  } else if (state === S.CHARGE) {
    actEl.classList.remove('guide');
    power += powerDir * dt * 0.7;
    if (power >= 1) { power = 1; powerDir = -1; }
    if (power <= 0) { power = 0; powerDir = 1; }
    $('powerBar').firstElementChild.style.width = power * 100 + '%';
    const cd = lerp(CAST_MIN, CAST_MAX, power);
    const lx = player.position.x + Math.sin(yaw) * cd, lz = player.position.z + Math.cos(yaw) * cd;
    const inWater = !!waterAt(lx, lz);
    landMark.position.x = lx; landMark.position.z = lz;
    landMark.material.color.set(inWater ? '#ffd23f' : '#e8573f');
    const pulse = (1 + Math.sin(time * 9) * 0.12) * Math.max(1, cd / 13); // 落点远时把黄圈放大
    landMark.scale.set(pulse, pulse, 1);
    $('powerDist').textContent = `${cd.toFixed(0)} 米 · ${inWater ? '落在水里' : '会落在岸上'}`;
    wantRod = 0.9 - power * 1.7;
    setHint(tut() ? GUIDE.charge : '黄圈是落点，松手抛出');
    actEl.textContent = '松手';
  } else if (state === S.FLY) {
    lineOut = true;
    const t = clamp(stateT / cast.dur, 0, 1);
    bobPos.lerpVectors(cast.from, cast.to, t);
    bobPos.y += Math.sin(t * Math.PI) * (2 + power * 7);
    wantRod = 1.35;
    setHint('');
    if (t >= 1) onLand();
  } else if (state === S.WAIT) {
    lineOut = true;
    wantRod = 1.1;
    // 假口：浮漂小幅点动
    let nib = 0;
    for (const ft of wait.fakes) {
      if (stateT >= ft && stateT < ft + 0.55) {
        nib = Math.sin(((stateT - ft) / 0.55) * Math.PI * 3);
        if (wait.fakeUntil < ft + 0.55) { wait.fakeUntil = ft + 0.7; ripple(bobPos.x, bobPos.z, 0.6); vibrate(10); }
      }
    }
    bobPos.y = 0.1 + Math.sin(time * 2.2) * 0.025 - Math.max(0, nib) * 0.09;
    // 鱼星
    const star = stateT > wait.starAt;
    if (star && Math.random() < dt * wait.starRate) ripple(bobPos.x + rand(-1.4, 1.4), bobPos.z + rand(-1.4, 1.4), 0.5);
    setHint(tut() ? GUIDE.wait
      : wait.bell ? (star ? '铃铛挂着呢。水下在冒泡，有东西靠近了' : '铃铛挂好了，可以去忙别的，铃响了回来提竿')
        : star ? '水下冒泡了，有东西在靠近，稳住' : '等口…浮漂猛沉再提竿，小抖动是假口');
    actEl.textContent = wait.bell ? '收竿' : '提竿';
    if (stateT >= wait.biteAt) {
      setState(S.BITE);
      ripple(bobPos.x, bobPos.z, 1.5);
      vibrate([60, 30, 60]);
      actEl.classList.add('pulse');
      setTitle(wait.bell ? '● 铃响了！' : '● 上钩了！');
      if (wait.bell) { panel.close(); rank.close(); if (bigOn) toggleBigMap(); if (envOpen) toggleEnv(); vibrate([200, 100, 200]); } // 铃响了：把开着的面板都收起来
    } else if (stateT >= wait.noBiteAt) {
      fail('nobite');
    }
  } else if (state === S.BITE) {
    lineOut = true;
    wantRod = 1.15;
    bobPos.y = lerp(bobPos.y, -0.42, 1 - Math.exp(-dt * 18));
    setHint(tut() ? GUIDE.bite : wait.bell ? '铃响了！快提竿！' : '上钩了！快提竿！', true);
    actEl.textContent = '提竿！';
    if (stateT > (wait.bell ? BELL_WINDOW : wait.roll.window)) fail('late');
  } else if (state === S.FIGHT) {
    lineOut = true;
    updateFight(dt);
    if (fight) {
      wantRod = 0.75 - fight.tension * 0.6;
      // 角色始终面向鱼
      yaw = angLerp(yaw, Math.atan2(bobPos.x - player.position.x, bobPos.z - player.position.z), 1 - Math.exp(-dt * 6));
      setHint(tut() ? GUIDE.fight : isTouch ? '连续点按收线：点得快线紧，点得慢线松，让指针待在绿区' : '连续敲空格或点鼠标收线：敲得快线紧，敲得慢线松');
      actEl.textContent = '连点';
    }
  } else if (state === S.SHOW) {
    setHint('');
    actEl.textContent = show && (show.r <= 2 || show.revealed) ? '跳过' : '…';
    if (show) updateShow(dt, time);
  } else if (state === S.RESULT) {
    setHint('');
    actEl.textContent = '继续';
  }

  $('power').style.display = state === S.CHARGE ? 'block' : 'none';
  landMark.visible = state === S.CHARGE;
  mmEl.style.display = state === S.CHARGE || state === S.FIGHT ? 'none' : 'block';
  drawMinimap();
  if (state !== S.IDLE) actEl.classList.remove('guide');

  // 角色姿态
  player.rotation.y = yaw;
  const sw = moving && !aboard && !riding ? Math.sin(walkPhase) : 0;
  legL.rotation.x = sw * 0.7; legR.rotation.x = -sw * 0.7;
  armL.rotation.x = -sw * 0.5;
  // 上鱼时的动作：好鱼举手欢呼，传说鱼被拽得往后一仰
  const cheering = state === S.SHOW && show && show.t > SHOW_LEAP[show.r];
  if (cheering && show.r >= 3) armL.rotation.x = -2.7 + Math.sin(time * 14) * 0.25;
  player.rotation.x = lerp(player.rotation.x, cheering && show.r >= 5 ? -0.45 : 0, 1 - Math.exp(-dt * 8));
  // 渔船：人在船上时船跟着人走，货船开过来会把小船挤开
  if (aboard) {
    boatLimits(player.position);
    boat.x = player.position.x; boat.z = player.position.z;
  }
  boatMesh.position.set(boat.x, Math.sin(time * 1.6) * 0.04, boat.z);
  boatMesh.rotation.set(Math.sin(time * 1.3) * 0.02, boatYaw, Math.sin(time * 1.1) * 0.03);
  let a2 = '';
  if (state === S.IDLE) {
    if (aboard) { if (dockNear()) a2 = '下船'; }
    else if (nearBoat()) a2 = '上船';
    else if (shopNear()) a2 = '进店';
    else a2 = riding ? '下车' : '骑车';
  }
  if (state === S.WAIT && wait && !tut()) a2 = wait.bell ? '取铃铛' : '挂铃铛';
  act2El.style.display = a2 ? 'block' : 'none';
  if (a2) act2El.textContent = a2;
  bike.visible = riding && !aboard;
  const px = player.position.x, pz = player.position.z;
  const ground = aboard ? 0.5 : onPierAt(px, pz) ? 0.45 : isleK(px, pz) < 1 ? 0.33 : 0;
  baseY = lerp(baseY, ground + (riding ? 0.12 : 0), 1 - Math.exp(-dt * 10));
  // 探索：点亮小地图，走近隐藏钓点就算发现
  revealAt(px, pz);
  for (const sp of SPOTS) if (!save.spots[sp.id] && Math.hypot(px - sp.x, pz - sp.z) < sp.r + 6) discover(sp.id);
  if (bigOn) drawBigMap();
  player.position.y = baseY + (moving && !aboard && !riding ? Math.abs(Math.sin(walkPhase)) * 0.05 : 0);
  rodAngle = lerp(rodAngle, wantRod, 1 - Math.exp(-dt * (state === S.FLY ? 22 : 10)));
  rodPivot.rotation.x = rodAngle;
  shadow.position.x = player.position.x; shadow.position.z = player.position.z; shadow.position.y = baseY + 0.07;

  // 浮漂与鱼线
  if (lineOut && bobber.visible) {
    bobber.position.copy(bobPos);
    // 抛得远时把浮漂放大，远处也看得清真假口
    bobber.scale.setScalar(1.9 * Math.max(1, Math.hypot(bobPos.x - player.position.x, bobPos.z - player.position.z) / 13));
    rodTip.getWorldPosition(tmpV);
    const tight = state === S.FIGHT && fight ? fight.tension : state === S.FLY ? 0.8 : 0.25;
    const sag = (1 - tight) * 1.2;
    for (let i = 0; i < LINE_N; i++) {
      const t = i / (LINE_N - 1);
      linePos[i * 3] = lerp(tmpV.x, bobPos.x, t);
      linePos[i * 3 + 1] = lerp(tmpV.y, Math.max(bobPos.y, 0.05) + 0.1, t) - Math.sin(t * Math.PI) * sag;
      linePos[i * 3 + 2] = lerp(tmpV.z, bobPos.z, t);
    }
    lineGeo.attributes.position.needsUpdate = true;
  }

  // 水花：受重力下落的白点
  if (spray.visible) {
    sprayT += dt;
    for (let i = 0; i < SPRAY_N; i++) {
      sprayVel[i * 3 + 1] -= 9 * dt;
      sprayPos[i * 3] += sprayVel[i * 3] * dt; sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt; sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
    }
    sprayGeo.attributes.position.needsUpdate = true;
    spray.material.opacity = clamp(1.6 - sprayT, 0, 0.95);
    if (sprayT > 1.7) spray.visible = false;
  }

  // 涟漪
  for (const m of ripples) {
    const u = m.userData;
    if (u.t >= 1) { m.material.opacity = 0; continue; }
    u.t += dt / 1.1;
    const s = (0.4 + u.t * 2.6) * u.size;
    m.scale.set(s, s, 1);
    m.material.opacity = 0.7 * (1 - u.t);
  }

  // 镜头：钓鱼时转到角色身后，并把视线带向浮漂
  const fishing = lineOut || state === S.CHARGE;
  if (fishing) camYaw = angLerp(camYaw, yaw, 1 - Math.exp(-dt * 2.5));
  const showing = state === S.SHOW && show;
  const dist = (portrait ? 9.5 : 7.5) * (showing ? 0.72 : 1); // 上鱼时镜头推近
  const height = (portrait ? 6.8 : 4.4) * (showing ? 0.8 : 1);
  camTarget.set(
    player.position.x - Math.sin(camYaw) * dist,
    height,
    player.position.z - Math.cos(camYaw) * dist,
  );
  camera.position.lerp(camTarget, 1 - Math.exp(-dt * 6));
  tmpV.set(player.position.x, 1.3, player.position.z);
  if (showing) {
    tmpV.copy(show.model.position); tmpV.y = Math.max(1.4, tmpV.y * 0.8);
  } else if (state === S.CHARGE) {
    tmpV.x = lerp(tmpV.x, landMark.position.x, 0.45); tmpV.z = lerp(tmpV.z, landMark.position.z, 0.45); tmpV.y = 0.8;
  } else if (lineOut && state !== S.FLY) {
    tmpV.x = lerp(tmpV.x, bobPos.x, 0.45); tmpV.z = lerp(tmpV.z, bobPos.z, 0.45); tmpV.y = 0.8;
  } else {
    tmpV.x += Math.sin(camYaw) * 3; tmpV.z += Math.cos(camYaw) * 3;
  }
  camLook.lerp(tmpV, 1 - Math.exp(-dt * (showing ? 9 : 5)));
  camera.lookAt(camLook);
  // 鱼落到手里那一下震屏，越重震得越厉害
  if (showing) {
    const k = show.shake * Math.exp(-Math.max(0, show.t - SHOW_LEAP[show.r]) * 5) * (show.t > SHOW_LEAP[show.r] ? 1 : 0);
    camera.position.x += rand(-1, 1) * k; camera.position.y += rand(-1, 1) * k;
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!bossOn) {
    update(dt, now / 1000);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

// 开场直接把镜头放到位
camera.position.set(player.position.x - Math.sin(camYaw) * 8, 5, player.position.z - Math.cos(camYaw) * 8);
refreshHud();
requestAnimationFrame(frame);

// 调试入口：控制台里可以看状态
let simT = 0;
window.__game = { step(dt) { simT += dt; update(dt, simT); renderer.render(scene, camera); }, get state() { return state; }, get fight() { return fight; }, get show() { return show; }, demoFight, get wait() { return wait; }, get aboard() { return aboard; }, get riding() { return riding; }, get stateT() { return stateT; }, set waitScale(v) { waitScale = v; }, setYaw(v) { yaw = v; camYaw = v; }, toggleBoat, act2Action, env, panel, rank, shopNear, applyGear, get gs() { return gs; }, landOK, waterAt, SPOTS, DOCKS, boat, save, player };
