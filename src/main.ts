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
    <button class="btn icon ghost" id="theme" aria-label="Тема"></button>
    <a class="btn pri" href="#/map" id="navCta">${ic('map-pin')} <span>${''}</span></a>
  </div>
</header>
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
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.l) { setLang(b.dataset.l as Lang); route(); return; }
  if (b?.id === 'theme') { setTheme(app.theme === 'dark' ? 'light' : 'dark'); applyTheme(); chrome(parse().path); hydrateIcons(); return; }
  const curPath = parse().path;
  if (curPath === '#/report') { reportEvents(e); if (b?.id === 'copyShare') toast('Ссылка скопирована'); }
  if (curPath === '#/cabinet') cabinetEvents(e);
  if (curPath === '#/shop') shopEvents(e);
});
route();
