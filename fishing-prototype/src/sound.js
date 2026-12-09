// 声音：全部用浏览器现场合成，不加载任何音频文件。默认关闭（上班场景），玩家自己打开。
let ctx = null, master = null, on = false;

export function soundOn() { return on; }
// 打开或关闭声音。浏览器要求必须由点击或按键触发才能出声，所以第一次打开要在用户操作里调用
export function setSound(v) {
  on = v;
  if (v && !ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { on = false; return; }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  }
  if (ctx && v && ctx.state === 'suspended') ctx.resume();
}

// 一个音：频率、时长，可选波形、音量、延迟、滑音终点
function tone(freq, dur, { type = 'sine', vol = 0.25, at = 0, to = 0, attack = 0.006 } = {}) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
// 一段噪声：水声、风声、断线的脆响都靠它，用滤波器的频率决定听起来像什么
let noiseBuf = null;
function noise(dur, { vol = 0.25, at = 0, freq = 1200, to = 0, q = 0.8, type = 'bandpass' } = {}) {
  if (!on || !ctx) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true;
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
const N = { C4: 262, E4: 330, G4: 392, A4: 440, C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, G6: 1568 };
const arp = (notes, step, opt = {}) => notes.forEach((f, i) => tone(f, opt.dur || 0.22, { type: 'triangle', vol: 0.22, ...opt, at: (opt.at || 0) + i * step }));

export const sfx = {
  cast: (power) => noise(0.3 + power * 0.25, { freq: 700, to: 2600, vol: 0.18, q: 1.2 }), // 甩竿的风声
  plop: () => { noise(0.22, { freq: 900, to: 300, vol: 0.3, type: 'lowpass' }); tone(420, 0.14, { to: 130, vol: 0.2 }); }, // 浮漂入水
  thud: () => tone(140, 0.12, { to: 60, vol: 0.25 }), // 落在岸上
  nibble: () => tone(980, 0.04, { vol: 0.1 }), // 假口，很轻
  bite: () => { tone(660, 0.09, { type: 'square', vol: 0.12 }); tone(880, 0.14, { type: 'square', vol: 0.12, at: 0.09 }); }, // 真咬钩
  bell: () => { for (let i = 0; i < 3; i++) { tone(1568, 0.5, { vol: 0.2, at: i * 0.16 }); tone(2093, 0.4, { vol: 0.1, at: i * 0.16 }); } }, // 铃铛
  hook: () => { noise(0.18, { freq: 500, to: 1500, vol: 0.2 }); tone(220, 0.16, { to: 330, type: 'triangle', vol: 0.2 }); }, // 提竿中鱼
  reel: () => tone(1500 + Math.random() * 300, 0.018, { type: 'square', vol: 0.045 }), // 收线的咔哒声
  surge: () => { tone(95, 0.38, { to: 150, type: 'sawtooth', vol: 0.16 }); noise(0.3, { freq: 400, vol: 0.14, type: 'lowpass' }); }, // 鱼发力
  snap: () => { noise(0.07, { freq: 4000, vol: 0.4, type: 'highpass' }); tone(700, 0.35, { to: 90, type: 'sawtooth', vol: 0.18, at: 0.03 }); }, // 断线
  fail: () => { tone(392, 0.2, { type: 'triangle', vol: 0.18 }); tone(294, 0.34, { type: 'triangle', vol: 0.18, at: 0.2 }); }, // 空军
  splash: (r) => { noise(0.5 + r * 0.12, { freq: 1800, to: 350, vol: 0.2 + r * 0.05, type: 'lowpass' }); if (r >= 4) tone(70, 0.6, { to: 45, vol: 0.3 }); }, // 出水
  // 揭晓：稀有度越高越隆重
  reveal: (r) => {
    if (r <= 1) tone(N.E5, 0.16, { type: 'triangle', vol: 0.2 });
    else if (r === 2) arp([N.C5, N.E5], 0.08);
    else if (r === 3) arp([N.C5, N.E5, N.G5], 0.08, { dur: 0.3 });
    else if (r === 4) { arp([N.C5, N.E5, N.G5, N.C6], 0.09, { dur: 0.45 }); noise(0.9, { freq: 6000, vol: 0.06, type: 'highpass', at: 0.3 }); }
    else { // 传说：一声锣，再来一段上行的号角
      tone(98, 2.2, { vol: 0.4, attack: 0.01 }); tone(147, 1.8, { vol: 0.25 }); tone(196, 1.4, { vol: 0.16 }); noise(1.2, { freq: 3500, vol: 0.12, type: 'highpass' });
      arp([N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.11, { dur: 0.6, at: 0.35, vol: 0.2 });
      arp([N.C4, N.G4, N.C5], 0.11, { dur: 1.2, at: 0.35, type: 'sawtooth', vol: 0.07 });
    }
  },
  kgTick: (k) => tone(900 + k * 1100, 0.025, { type: 'square', vol: 0.05 }), // 称重数字滚动，越滚越高
  stamp: () => { tone(170, 0.12, { to: 60, vol: 0.32 }); noise(0.05, { freq: 2500, vol: 0.14 }); }, // 盖章
  discover: () => arp([N.G5, N.C6, N.E6], 0.1, { dur: 0.4 }), // 发现钓点
  coin: () => { tone(1245, 0.07, { type: 'square', vol: 0.1 }); tone(1661, 0.22, { type: 'square', vol: 0.1, at: 0.07 }); }, // 卖鱼、买装备
};
