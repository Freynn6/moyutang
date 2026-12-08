// 背包面板：鱼护（卖鱼）、装备（买装备）、图鉴。卖和买只有站在店旁边才行。
import { FISH, RARITY, JUNK, spotOf } from './fish.js';
import { GEAR, GEAR_KEYS, CREEL_MAX } from './economy.js';
import { SPOTS } from './world.js';

const $ = (id) => document.getElementById(id);
const jin = (kg) => (kg * 2).toFixed(2) + ' 斤';
const WATER = { pond: '渔场', river: '长江', wild: '野塘', stream: '小河' };
const TABS = [['creel', '鱼护'], ['gear', '装备'], ['dex', '图鉴']];

// ctx: { save, persist, refreshHud, shopNear(), onGearChange(), toast() }
export function initPanel(ctx) {
  const { save } = ctx;
  let tab = 'creel', open = false;
  const fishById = Object.fromEntries(FISH.map((f) => [f.id, f]));

  function creelHtml(shop) {
    const total = save.creel.reduce((s, c) => s + c.price, 0);
    const rows = save.creel.map((c) => {
      const f = fishById[c.id];
      return `<div class="prow"><span class="dotc" style="background:${RARITY[f.rarity].color}"></span><b>${f.name}</b><span>${jin(c.kg)}</span><em>${c.price} 金币</em></div>`;
    }).join('');
    return `
      <div class="phead">鱼护 ${save.creel.length}/${CREEL_MAX} · 一共值 <b>${total}</b> 金币</div>
      <div class="plist">${rows || '<div class="pempty">鱼护是空的。钓到的鱼会先放在这里，带到店里卖钱。</div>'}</div>
      ${save.creel.length ? `<button class="pbtn" data-act="sell" ${shop ? '' : 'disabled'}>${shop ? `全部卖给${shop.name}` : '要到小卖部或老镇渔具店才能卖'}</button>` : ''}`;
  }

  function gearHtml(shop) {
    const rows = GEAR_KEYS.map((k) => {
      const g = GEAR[k], lv = save.gear[k], max = lv >= g.tiers.length - 1;
      const cost = max ? 0 : g.cost[lv + 1];
      const can = shop && !max && save.coins >= cost;
      const btn = max ? '<button class="pbuy" disabled>已满级</button>'
        : `<button class="pbuy" data-act="buy:${k}" ${can ? '' : 'disabled'}>${cost} 金币</button>`;
      return `<div class="pgear">
        <div><b>${g.name} · ${g.tiers[lv]}</b><i>${'●'.repeat(lv + 1)}${'○'.repeat(g.tiers.length - 1 - lv)}</i></div>
        <p>${g.effect}${max ? '' : `　下一档：${g.tiers[lv + 1]}`}</p>${btn}</div>`;
    }).join('');
    return `<div class="phead">金币 <b>${save.coins}</b>${shop ? ` · ${shop.name}` : ' · 要到小卖部或老镇渔具店才能买'}</div><div class="plist">${rows}</div>`;
  }

  function dexHtml() {
    const got = FISH.filter((f) => save.records[f.id]).length;
    const cards = FISH.map((f) => {
      const rec = save.records[f.id], rar = RARITY[f.rarity];
      if (!rec) {
        const sid = spotOf(f);
        const where = f.spots ? `今天在${save.spots[sid] ? SPOTS.find((sp) => sp.id === sid).name : '某个还没发现的钓点'}` : f.where.map((w) => WATER[w]).join('、');
        return `<div class="pcard none"><b>？？？</b><span>${rar.name} · ${where}</span></div>`;
      }
      return `<div class="pcard" style="border-color:${rar.color}"><b>${f.name}</b><span>${rar.name} · 钓到 ${save.counts[f.id] || 1} 条</span><span>最大 ${jin(rec)}</span></div>`;
    }).join('');
    const junk = JUNK.map((j) => (save.junk[j.id] ? `<div class="pcard"><b>${j.name}</b><span>钓到 ${save.junk[j.id]} 次</span></div>` : '<div class="pcard none"><b>？？？</b><span>破烂</span></div>')).join('');
    return `<div class="phead">鱼 <b>${got}</b>/${FISH.length}</div><div class="plist"><div class="pgrid">${cards}</div>
      <div class="phead" style="margin-top:14px">破烂</div><div class="pgrid">${junk}</div></div>`;
  }

  function render() {
    const shop = ctx.shopNear();
    $('ptabs').innerHTML = TABS.map(([id, name]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}">${name}</button>`).join('');
    $('pbody').innerHTML = tab === 'creel' ? creelHtml(shop) : tab === 'gear' ? gearHtml(shop) : dexHtml();
  }

  $('panel').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-act],#pclose');
    if (!t) { if (e.target.id === 'panel') close(); return; }
    if (t.id === 'pclose') { close(); return; }
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    if (t.disabled) return;
    const act = t.dataset.act;
    if (act === 'sell') {
      const total = save.creel.reduce((s, c) => s + c.price, 0);
      save.coins += total; save.earned = (save.earned || 0) + total; save.creel = [];
      ctx.toast(`卖了 ${total} 金币`, 1800);
    } else if (act.startsWith('buy:')) {
      const k = act.slice(4), g = GEAR[k], cost = g.cost[save.gear[k] + 1];
      if (save.coins < cost) return;
      save.coins -= cost; save.gear[k]++;
      ctx.onGearChange();
      ctx.toast(`换上了${g.tiers[save.gear[k]]}`, 1800);
    }
    ctx.persist(); ctx.refreshHud(); render();
  });

  function close() { open = false; $('panel').style.display = 'none'; }
  return {
    open(t) { if (t) tab = t; open = true; $('panel').style.display = 'flex'; render(); },
    close,
    toggle(t) { if (open) close(); else this.open(t); },
    get isOpen() { return open; },
  };
}
