// Ayarlar. Her bölüm kendi kutusunu çizer; biri değişince öbürlerinde yazılanlar kaybolmaz.
import { connectionSection, renderSetup } from './connect.js';
import { h, section } from './dom.js';

const SECTIONS = [connectionSection, deviceSection, versionSection];

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export async function render(el, ctx, { args: [page], signal }) {
  if (page === 'esitleme') return renderSetup(el, ctx);
  const sections = await Promise.all(SECTIONS.map((make) => make(ctx, signal)));
  el.append(h('div', { class: 'settings' }, h('header', { class: 'day' }, h('h1', null, 'Ayarlar')), sections));
}

function deviceSection(ctx) {
  const choice = (device, name) => h('button', { class: 'outline', 'aria-pressed': String(ctx.device === device), onclick: async () => {
    ctx.device = device;
    await ctx.store.setMeta('device', device);
    ctx.go('ayarlar');
  } }, name);
  return section('Bu cihaz',
    h('p', null, 'Konuşma ve yazma görevleri bilgisayarda açılır. Kaçan haftalık görev yalnızca bilgisayarda öne geçer.'),
    h('div', { class: 'choices' }, choice('phone', 'Telefon'), choice('pc', 'Bilgisayar')));
}

async function versionSection() {
  const state = await fetch('surum.json').then((r) => (r.ok ? r.json() : null), () => null);
  const sounds = state?.audio.total ? ` Sınav sesleri: ${state.audio.total - state.audio.missing} / ${state.audio.total} indi.` : '';
  return section('Sürüm', h('p', null, state ? `${state.version}.${sounds}` : 'Henüz internetsiz açılmıyor. İnternete bağlıyken uygulamayı kapatıp yeniden açın.'));
}
