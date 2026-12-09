// 鱼的 3D 模型：用几个色块拼出来的低模，上鱼的演出里用。
// 鱼头朝 +x，身长约 1 个单位，由调用方按实际尺寸缩放。
import * as THREE from 'three';

// 每种鱼的体色和体型。体型：std 纺锤形 / flat 扁身 / long 长条 / cat 大头宽嘴 / sturgeon 鲟 / puffer 圆球 / turtle 甲鱼
const LOOK = {
  baitiao: ['#c9d3d6'], jiyu: ['#9aa39a', 'flat'], maisui: ['#b3b08f'], niqiu: ['#7a6a4a', 'long'], luofei: ['#8f9a9c', 'flat'],
  liyu: ['#c9a24a'], caoyu: ['#8c9a5a'], bianyu: ['#b9c4c9', 'flat'], bailian: ['#d5dde0'], heiyu: ['#3f4a3f'],
  hualian: ['#6f7a70'], huangshan: ['#b58a3a', 'long'], jinli: ['#f0732a'], jiayu: ['#5f6f4a', 'turtle'], qingyuwang: ['#2f4560'],
  pangpi: ['#9fb5c9', 'flat'], makou: ['#8fb5a5'], chuandingzi: ['#a59a7a'], huangweigu: ['#c9c08a'], huangsang: ['#c9a53a', 'cat'],
  nianyu: ['#5a5f55', 'cat'], chiyanzun: ['#b9b08a'], tongyu: ['#b5803f'], qiaozui: ['#d0d8dc'], wuchangyu: ['#aab5b9', 'flat'],
  hongwei: ['#c9d0d3'], jiangtuan: ['#b9a5a5', 'cat'], qingyu: ['#3f5568'], guiyu: ['#8a7a3f', 'flat'], ganyu: ['#c9c9a5'],
  manli: ['#5a5540', 'long'], daoyu: ['#e0e6e9', 'long'], yanzhiyu: ['#d98a8a', 'flat'], shiyu: ['#dfe6ea', 'flat'],
  dakounian: ['#4a4f45', 'cat'], zhonghuaxun: ['#6a7078', 'sturgeon'], douyu: ['#c2553f', 'flat'], xishiban: ['#a58a4a'],
  qingbo: ['#4f7a6a'], tubuyu: ['#6f5f3f', 'cat'], changjiangxun: ['#7a7468', 'sturgeon'], yinyu: ['#eef3f5', 'long'],
  hetun: ['#b5a56a', 'puffer'], yuankoutongyu: ['#c08a4a'],
};
const DIMS = { // 身长、身高、身宽
  std: [1, 0.36, 0.2], flat: [0.9, 0.56, 0.15], long: [1.5, 0.13, 0.12], cat: [1.1, 0.32, 0.3],
  sturgeon: [1.5, 0.24, 0.22], puffer: [0.7, 0.58, 0.58], turtle: [0.85, 0.2, 0.75],
};
const BLACK = new THREE.MeshBasicMaterial({ color: '#0b1114' });

export function makeFishModel(fish) {
  const [color, kind = 'std'] = LOOK[fish.id] || ['#b9c4c9'];
  const [L, H, W] = DIMS[kind];
  const g = new THREE.Group();
  const base = new THREE.Color(color);
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const body = mat(base), fin = mat(base.clone().multiplyScalar(0.7)), belly = mat(base.clone().lerp(new THREE.Color('#ffffff'), 0.55));
  const add = (geo, m, x, y, z) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); g.add(mesh); return mesh; };

  if (kind === 'turtle') {
    add(new THREE.SphereGeometry(0.5, 8, 5), body, 0, 0, 0).scale.set(L, H * 1.6, W);
    add(new THREE.SphereGeometry(0.5, 8, 5), belly, 0, -H * 0.25, 0).scale.set(L * 0.9, H, W * 0.9);
    add(new THREE.SphereGeometry(0.11, 6, 5), fin, L * 0.56, 0.02, 0);
    for (const [sx, sz] of [[0.3, 1], [0.3, -1], [-0.3, 1], [-0.3, -1]]) add(new THREE.BoxGeometry(0.2, 0.05, 0.16), fin, sx * L, -0.03, sz * W * 0.52);
  } else {
    add(new THREE.SphereGeometry(0.5, 8, 5), body, 0, 0, 0).scale.set(L, H, W);
    add(new THREE.SphereGeometry(0.5, 8, 5), belly, 0.02 * L, -H * 0.16, 0).scale.set(L * 0.86, H * 0.72, W * 0.9);
    // 尾巴：一个压扁的锥，底朝后
    const tail = add(new THREE.ConeGeometry(Math.max(0.1, H * 0.62), L * 0.32, 4), fin, -L * 0.62, 0, 0);
    tail.rotation.z = -Math.PI / 2; tail.scale.z = 0.22;
    // 背鳍
    add(new THREE.ConeGeometry(L * 0.14, H * 0.5 + 0.05, 3), fin, -L * 0.02, H * 0.5 + 0.04, 0).scale.z = 0.22;
    if (kind === 'cat') { // 宽扁的大头，两撇胡须
      add(new THREE.SphereGeometry(0.5, 7, 5), body, L * 0.3, 0, 0).scale.set(L * 0.5, H * 0.9, W * 1.35);
      for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.34, 0.015, 0.015), fin, L * 0.58, -0.04, sz * W * 0.4).rotation.y = sz * -0.5;
    }
    if (kind === 'sturgeon') { // 尖吻，背上一排骨板
      add(new THREE.ConeGeometry(H * 0.3, L * 0.3, 5), body, L * 0.56, -0.02, 0).rotation.z = -Math.PI / 2;
      for (let i = 0; i < 6; i++) add(new THREE.ConeGeometry(0.035, 0.07, 4), fin, L * (0.3 - i * 0.14), H * 0.5, 0);
    }
  }
  if (kind !== 'turtle') {
    const eyeX = kind === 'cat' ? L * 0.46 : L * 0.36;
    for (const sz of [-1, 1]) {
      add(new THREE.SphereGeometry(0.035, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), eyeX, H * 0.12, sz * W * (kind === 'cat' ? 0.56 : 0.4));
      add(new THREE.SphereGeometry(0.018, 5, 4), BLACK, eyeX + 0.02, H * 0.12, sz * W * (kind === 'cat' ? 0.6 : 0.44));
    }
  }
  return g;
}

// 剪影：揭晓之前整条鱼是黑的
export function setSilhouette(g, on) {
  g.traverse((m) => {
    if (!m.isMesh) return;
    if (on) { if (!m.userData.real) m.userData.real = m.material; m.material = BLACK; }
    else if (m.userData.real) m.material = m.userData.real;
  });
}
