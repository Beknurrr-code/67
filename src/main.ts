import '@fontsource-variable/onest';
import '@fontsource-variable/unbounded';
import './style.css';
import './design.css';
import { shanyrak } from './brand';
import { app, t, setLang, setTheme } from './app';
import { ic, hydrateIcons, toast } from './ui';
import { landing, landingMount } from './pages/landing';
import { cabinet, cabinetEvents, cabinetMount } from './pages/cabinet';
import { shopPage, shopEvents, shopMount, updateShopBadge } from './pages/shop';
import { helpPage } from './pages/help';
import { report, reportEvents, notFound } from './pages/report';
import { qrSvg } from './qr';
import type { Lang } from './i18n';

// карта (MapLibre ≈1 МБ) грузится лениво — лендинг открывается быстрее
let mapMod: typeof import('./mapapp') | null = null;
const loadMap = async () => (mapMod ??= await import('./mapapp'));
const hideMap = () => mapMod?.hideMap();
const applyTheme = () => mapMod?.applyTheme();

document.documentElement.dataset.theme = app.theme;
document.querySelector('#app')!.innerHTML = `
<header class="nav">
  <a class="logo" href="#/"><span class="mark">${shanyrak(34)}</span><span>Күн-шатыр<small id="tagline"></small></span></a>
  <nav class="links" id="links"></nav>
  <div class="right">
    <div class="seg" id="lang"><button data-l="ru">RU</button><button data-l="kk">KZ</button></div>
    <button class="btn icon ghost" id="qrNavBtn" title="QR-код для открытия с телефона" aria-label="QR-код">${ic('qr-code')}</button>
    <button class="btn icon ghost" id="theme" aria-label="Тема"></button>
    <a class="btn pri" href="#/map" id="navCta">${ic('map-pin')} <span>${''}</span></a>
  </div>
</header>
<div class="qr-backdrop" id="qrModal" hidden></div>
<div class="kkwarn" id="kkwarn" hidden></div>
<div id="page"></div>
<div class="mapwrap" id="mapwrap" hidden></div>
<nav class="bottomnav" id="bottomnav"></nav>`;

const NAV: [string, string, () => string][] = [
  ['#/', 'house', () => t('navHome')],
  ['#/map', 'map', () => t('navMap')],
  ['#/shop', 'shopping-bag', () => t('navShop')],
  ['#/cabinet', 'layout-dashboard', () => t('navCabinet')],
  ['#/help', 'book-open', () => t('navHelp')],
];

function parse() {
  const h = location.hash || '#/';
  const [path, qs] = h.split('?');
  return { path: path === '#' ? '#/' : path, q: new URLSearchParams(qs || '') };
}

function chrome(path: string) {
  document.documentElement.lang = app.lang;
  (document.querySelector('#tagline') as HTMLElement).textContent = t('tagline');
  const linkHtml = NAV.map(([href, icn, l]) => `<a href="${href}" class="${path === href ? 'on' : ''}">${ic(icn)} ${l()}</a>`).join('');
  document.querySelector('#links')!.innerHTML = linkHtml;
  document.querySelector('#bottomnav')!.innerHTML = linkHtml;
  document.querySelectorAll<HTMLButtonElement>('#lang button').forEach((b) => b.classList.toggle('on', b.dataset.l === app.lang));
  document.querySelector('#theme')!.innerHTML = ic(app.theme === 'dark' ? 'sun' : 'moon');
  const cta = document.querySelector('#navCta') as HTMLElement; cta.hidden = path === '#/map'; cta.querySelector('span')!.textContent = t('cta');
  const kw = document.querySelector('#kkwarn') as HTMLElement; kw.hidden = app.lang !== 'kk'; kw.textContent = t('kkWarn');
  updateShopBadge();
}

function route() {
  document.querySelector('body > #asst')?.remove();
  const { path, q } = parse();
  if (path.startsWith('#h-')) {
    const target = document.querySelector(path);
    if (target) { target.scrollIntoView({ behavior: 'smooth' }); return; }
    location.hash = '#/help';
    return;
  }
  chrome(path);
  const page = document.querySelector('#page') as HTMLElement;
  if (path === '#/map') { page.innerHTML = ''; page.hidden = true; loadMap().then((m) => { if (parse().path === '#/map') m.showMap(q); }); }
  else {
    hideMap(); page.hidden = false;
    page.style.animation = 'none'; void page.offsetWidth; page.style.animation = '';
    if (path === '#/cabinet') { page.innerHTML = cabinet(q); cabinetMount(q); }
    else if (path === '#/shop') { page.innerHTML = shopPage(); shopMount(); }
    else if (path === '#/help') page.innerHTML = helpPage();
    else if (path === '#/report') page.innerHTML = report();
    else if (path === '#/' || path === '#/about' || path === '') { page.innerHTML = landing(); landingMount(); }
    else page.innerHTML = notFound();
    if (path === '#/about') requestAnimationFrame(() => document.querySelector('#about')?.scrollIntoView({ behavior: 'smooth' }));
    else window.scrollTo({ top: 0 });
  }
  hydrateIcons();
  updateShopBadge();
}

// /?demo=1 — сразу демо-тур (удобно для записи видео)
if (new URLSearchParams(location.search).get('demo') === '1' && !location.hash.includes('demo=1')) location.hash = '#/map?demo=1';
window.addEventListener('hashchange', route);
function openQrModal() {
  const m = document.querySelector('#qrModal') as HTMLElement;
  const url = location.href;
  m.innerHTML = `<div class="card qr-dialog" role="dialog" aria-label="QR-код текущей страницы">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><span class="eyebrow">67hack · Күн-шатыр v5.5</span><h3 style="margin-top:4px">Открыть на телефоне</h3></div>
      <button class="btn ghost icon" id="qrCloseBtn" aria-label="Закрыть">${ic('x')}</button>
    </div>
    <div class="qr-box">${qrSvg(url, 208)}</div>
    <p class="xs muted" style="text-align:center;word-break:break-all">${url}</p>
    <button class="btn pri block" id="qrCopyBtn">${ic('copy')} Скопировать ссылку</button>
  </div>`;
  m.hidden = false;
  hydrateIcons();
}

document.addEventListener('click', (e) => {
  const tgt = e.target as HTMLElement;
  if (tgt.id === 'qrModal') { tgt.hidden = true; return; }
  const b = tgt.closest('button');
  if (b?.id === 'qrNavBtn') { openQrModal(); return; }
  if (b?.id === 'qrCloseBtn') { (document.querySelector('#qrModal') as HTMLElement).hidden = true; return; }
  if (b?.id === 'qrCopyBtn') { navigator.clipboard?.writeText(location.href).then(() => toast('Ссылка скопирована')).catch(() => toast('Скопируйте адрес из строки браузера')); return; }
  if (b?.dataset.l) { setLang(b.dataset.l as Lang); route(); return; }
  if (b?.id === 'theme') { setTheme(app.theme === 'dark' ? 'light' : 'dark'); applyTheme(); chrome(parse().path); hydrateIcons(); return; }
  const curPath = parse().path;
  if (curPath === '#/report') { reportEvents(e); if (b?.id === 'copyShare') toast('Ссылка скопирована'); }
  if (curPath === '#/cabinet') cabinetEvents(e);
  if (curPath === '#/shop') shopEvents(e);
});
route();

if ('serviceWorker' in navigator && (import.meta as any).env?.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
