// v5.4: Ведомость оборудования и комплектов («Күн-шатыр» — #/shop) с удельными показателями ₸/Вт и ₸/кВт·ч.
import { app } from '../app';
import { CITIES, TARIFF, type CityId } from '../config';
import { cachedYield } from '../pvgis';
import { ic, esc, fmt, toast, hydrateIcons } from '../ui';
import {
  CATALOG,
  SHOP_CATEGORIES,
  readCart,
  addToCart,
  clearCart,
  writeCart,
  cartSummary,
  recommendForHouse,
  type ShopCategory,
  type CatalogItem,
} from '../shop/catalog';

interface SavedHouseCtx {
  city: CityId;
  title: string;
  roofM2: number;
  maxPanels: number;
  panels: number;
  hasCoal: boolean;
}

let activeCat: ShopCategory | 'all' = 'all';
let searchQ = '';

function getHouseCtx(): SavedHouseCtx | null {
  try {
    const raw = sessionStorage.getItem('ks-house-ctx');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const L = (ru: string, kk: string) => (app.lang === 'kk' ? kk : ru);

function unitMetric(it: CatalogItem): string {
  if (it.cat === 'panel' && it.kw) return `${fmt(Math.round(it.priceTg / (it.kw * 1000)))} ₸/Вт`;
  if ((it.cat === 'kit' || it.cat === 'inverter' || it.cat === 'wind' || it.cat === 'heating') && it.kw) {
    return `${fmt(Math.round(it.priceTg / it.kw))} ₸/кВт`;
  }
  if (it.cat === 'battery' && it.capKwh) return `${fmt(Math.round(it.priceTg / it.capKwh))} ₸/кВт·ч`;
  return '';
}

function itemPaybackHint(it: CatalogItem, city: CityId): string {
  if (it.cat !== 'kit' || !it.kw) return '';
  const y1 = cachedYield(city, 30, 0).E_y;
  const kwh = Math.round(it.kw * y1);
  const sav = Math.round(kwh * TARIFF[city]);
  const yrs = sav > 0 ? (it.priceTg / sav).toFixed(1).replace('.', ',') : '—';
  return `<div class="sh-est">${ic('zap')} ≈<b>${fmt(kwh)}</b> кВт·ч/год · <b>${fmt(sav)} ₸/год</b> (${CITIES[city].name}) · ≈<b>${yrs} г.</b></div>`;
}

export function shopPage(): string {
  const h = getHouseCtx();
  const city = h?.city || app.city;
  const cart = readCart();
  const sum = cartSummary(cart);
  const qtyMap = new Map(cart.map((c) => [c.id, c.qty]));

  const filtered = CATALOG.filter((it) => {
    if (activeCat !== 'all' && it.cat !== activeCat) return false;
    if (searchQ) {
      const q = searchQ.toLowerCase();
      const hay = `${it.id} ${it.brand} ${it.title} ${it.subtitle} ${it.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const rec = h ? recommendForHouse({ maxPanels: h.maxPanels, panels: h.panels, hasCoal: h.hasCoal }) : null;

  return `
<section class="sec shop-sec"><div class="wrap">
  <div class="shop-head">
    <div>
      <span class="eyebrow">${L('Справочная ведомость · рынок Казахстана 2026', 'Жабдықтар тізімі · ҚР нарығы 2026')}</span>
      <h1>${L('Оборудование и типовые комплекты СЭС', 'Күн станциясы жабдықтары мен дайын жиынтықтар')}</h1>
      <p class="lp-lead">${L('Монокристаллические модули N-Type, сетевые и гибридные инверторы, накопители LiFePO₄ и тепловые насосы, которые реально возят поставщики в РК. Соберите черновую спецификацию под площадь своей крыши для предметного разговора с монтажником.', 'Қазақстан нарығындағы нақты модульдер, инверторлар, LiFePO₄ жинақтағыштар мен жылу сорғылары.')}</p>
    </div>
    <div class="note warn small" style="max-width:370px">
      <b>${L('Не интернет-магазин', 'Бұл дүкен емес')}:</b> ${L('цены сведены по открытым прайсам поставщиков Алматы и Астаны на 2026 год', 'бағалар 2026 жылғы ашық прайстардан алынған')} <span class="badge warn">${L('оценка', 'бағалау')}</span>. ${L('Оплаты на сайте нет — итоговую смету с крепежом и кабелем даёт подрядчик после осмотра щитка и стропил.', 'Төлем алынбайды — нақты сметаны монтажшы береді.')}
    </div>
  </div>

  ${
    h && rec
      ? `<div class="card shop-fit">
    <div>
      <span class="badge ok">${ic('house')} ${L('Сверено с выбранным контуром на карте', 'Картадағы үй контурымен салыстырылды')}</span>
      <h3 style="margin-top:6px">${esc(h.title)} · ${fmt(h.roofM2)} м² (${L('помещается до', 'сиымдылығы')} ${h.maxPanels} ${L('модулей', 'панель')})</h3>
      <p class="small muted">${esc(rec.fitNote)}. ${L('Базовый подбор:', 'Базалық ұсыныс:')} <b>${esc(rec.kit.title)}</b> (${fmt(rec.kit.priceTg)} ₸)${rec.extras.length ? ` + ${rec.extras.map((x) => esc(x.title)).join(', ')}` : ''}.</p>
    </div>
    <div class="shop-fit-btns">
      <button class="btn sun" id="shopAutoOpt">${ic('layout-grid')} ${L('Подставить сетевой комплект', 'Желілік жиынтық')}</button>
      <button class="btn" id="shopAutoHyb">${ic('battery-charging')} ${L('С резервом LiFePO₄', 'LiFePO₄ резервімен')}</button>
    </div>
  </div>`
      : `<div class="card shop-fit">
    <div>
      <h3>${ic('ruler')} ${L('Дом ещё не выбран на 3D-карте', '3D-картадан үй әлі таңдалмаған')}</h3>
      <p class="small muted">${L('Выберите крышу на карте для проверки вместимости ската — или соберите типовой комплект на частный дом ~150 м² прямо сейчас.', 'Алдымен картадан шатырды таңдасаңыз, сыймайтын жиынтықтар автоматты түрде белгіленеді.')}</p>
    </div>
    <div class="shop-fit-btns">
      <button class="btn sun" id="shopAutoOpt">${ic('layout-grid')} ${L('Типовой сетевой комплект', 'Желілік жиынтық')}</button>
      <button class="btn" id="shopAutoHyb">${ic('battery-charging')} ${L('С резервом LiFePO₄', 'LiFePO₄ резервімен')}</button>
      <a class="btn pri" href="#/map">${ic('map-pin')} ${L('Выбрать крышу на карте', 'Картадан шатыр таңдау')}</a>
    </div>
  </div>`
  }

  <div class="shop-bar">
    <div class="shop-cats" role="tablist">
      ${SHOP_CATEGORIES.map((c) => `<button class="btn sm ${activeCat === c.id ? 'on' : ''}" data-scat="${c.id}">${app.lang === 'kk' ? c.labelKk : c.label}</button>`).join('')}
    </div>
    <div class="shop-search">${ic('search')}<input id="shopQ" type="search" value="${esc(searchQ)}" placeholder="${L('Фильтр по марке или артикулу: Longi, Deye, Huawei…', 'Марка бойынша іздеу…')}"></div>
  </div>

  <div class="shop-layout">
    <div class="shop-grid">
      ${
        filtered.length
          ? filtered
              .map((it) => {
                const q = qtyMap.get(it.id) || 0;
                const fits = !h || !it.panelsCount || it.panelsCount <= h.maxPanels;
                const um = unitMetric(it);
                return `<article class="card shop-card ${q > 0 ? 'in-cart' : ''}">
          <div class="sh-top">
            <span class="sh-brand">${esc(it.brand)} · <code>${esc(it.id.toUpperCase())}</code></span>
            <span class="badge warn">${L('оценка', 'бағалау')}</span>
          </div>
          <h3>${esc(it.title)}</h3>
          <p class="small muted">${esc(it.subtitle)}</p>
          <div class="sh-tags">
            ${it.tags.map((tg) => `<span class="badge">${esc(tg)}</span>`).join('')}
            <span class="badge">${L('гарантия', 'кепілдік')} ${it.warrantyYears} ${L('лет', 'жыл')}</span>
            ${h && it.panelsCount ? `<span class="badge ${fits ? 'ok' : 'bad'}">${fits ? `помещается (${it.panelsCount}/${h.maxPanels})` : `нужно ${it.panelsCount} мест, на крыше ${h.maxPanels}`}</span>` : ''}
          </div>
          <ul class="sh-specs">${it.specs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          ${itemPaybackHint(it, city)}
          <div class="sh-foot">
            <div class="sh-price"><b>${fmt(it.priceTg)} ₸</b><small>за ${it.unit}${um ? ` · ${um}` : ''}</small></div>
            ${
              q > 0
                ? `<div class="sh-qty"><button class="btn sm icon" data-sdec="${it.id}" aria-label="Меньше">−</button><b>${q}</b><button class="btn sm icon" data-sinc="${it.id}" aria-label="Больше">+</button></div>`
                : `<button class="btn pri sm" data-sadd="${it.id}">${ic('plus')} ${L('В ведомость', 'Тізімге')}</button>`
            }
          </div>
        </article>`;
              })
              .join('')
          : `<div class="card"><p class="muted">${L('По этому запросу позиций нет — очистите строку поиска или переключите раздел.', 'Ештеңе табылмады.')}</p></div>`
      }
    </div>

    <aside class="card shop-cart">
      <div class="row" style="border:0;padding:0 0 8px"><h3>${ic('list-checks')} ${L('Спецификация', 'Спецификация')}</h3>${sum.items.length ? `<button class="btn sm ghost" id="shopClear">${L('Сбросить', 'Тазалау')}</button>` : ''}</div>
      ${
        sum.items.length
          ? `<div class="sc-list">
          ${sum.items
            .map(
              (x) => `<div class="sc-row">
            <div><b>${esc(x.title)}</b><small>${fmt(x.priceTg)} ₸ × ${x.qty}</small></div>
            <div class="sc-r"><b>${fmt(x.lineTg)} ₸</b>
              <div class="sh-qty"><button class="btn sm icon" data-sdec="${x.id}">−</button><button class="btn sm icon" data-sinc="${x.id}">+</button></div>
            </div>
          </div>`,
            )
            .join('')}
        </div>
        <div class="sc-tot">
          <div class="row"><span>${L('Ориентир по железу', 'Жабдық құны')} <span class="badge warn">${L('оценка', 'бағалау')}</span></span><b>${fmt(sum.totalTg)} ₸</b></div>
          ${sum.totalSolarKw > 0 ? `<div class="row"><span>${L('Мощность поля ФЭМ', 'Күн қуаты')}</span><b>${fmt(sum.totalSolarKw, 2)} кВт</b></div>` : ''}
          ${sum.totalBatteryKwh > 0 ? `<div class="row"><span>${L('Ёмкость LiFePO₄', 'АКБ сыйымдылығы')}</span><b>${fmt(sum.totalBatteryKwh, 1)} кВт·ч</b></div>` : ''}
        </div>
        <div style="display:grid;gap:8px;margin-top:12px">
          <button class="btn sun block" id="shopToLead">${ic('send')} ${L('Приложить к заявке монтажнику', 'Монтажшы өтініміне қосу')}</button>
          <button class="btn block" id="shopToMap">${ic('map-pin')} ${L('Перенести число панелей на карту', 'Картаға қолдану')}</button>
        </div>
        <p class="xs muted" style="margin-top:8px">${L('Выбранные позиции попадут в текст заявки подрядчику и в печатный отчёт дома.', 'Таңдалған тізім өтінім мен PDF есепке қосылады.')}</p>`
          : `<p class="small muted">${L('Выберите готовый комплект или соберите позицию из модулей, инвертора и АКБ — здесь посчитается суммарная мощность и ориентировочный бюджет.', 'Дайын жиынтықты немесе жеке модульдерді таңдаңыз.')}</p>`
      }
    </aside>
  </div>
</div></section>`;
}

function rerenderShop() {
  const page = document.querySelector('#page') as HTMLElement | null;
  if (!page) return;
  page.innerHTML = shopPage();
  hydrateIcons();
  updateShopBadge();
}

export function updateShopBadge() {
  const n = readCart().reduce((s, x) => s + x.qty, 0);
  document.querySelectorAll('a[href="#/shop"]').forEach((a) => {
    const old = a.querySelector('.nav-cnt');
    if (old) old.remove();
    if (n > 0) {
      const sp = document.createElement('span');
      sp.className = 'nav-cnt';
      sp.textContent = String(n);
      a.appendChild(sp);
    }
  });
}

export function shopEvents(e: Event) {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!b) return;
  if (b.dataset.scat) {
    activeCat = b.dataset.scat as any;
    rerenderShop();
    return;
  }
  if (b.dataset.sadd || b.dataset.sinc) {
    addToCart((b.dataset.sadd || b.dataset.sinc)!, 1);
    rerenderShop();
    return;
  }
  if (b.dataset.sdec) {
    addToCart(b.dataset.sdec, -1);
    rerenderShop();
    return;
  }
  if (b.id === 'shopClear') {
    clearCart();
    rerenderShop();
    return;
  }
  if (b.id === 'shopAutoOpt' || b.id === 'shopAutoHyb') {
    const h = getHouseCtx();
    const rec = recommendForHouse({
      maxPanels: h?.maxPanels || 12,
      panels: h?.panels || 9,
      hasCoal: h?.hasCoal ?? true,
      wantBattery: b.id === 'shopAutoHyb',
    });
    writeCart([{ id: rec.kit.id, qty: 1 }, ...rec.extras.map((x) => ({ id: x.id, qty: 1 }))]);
    toast('Спецификация заполнена под крышу');
    rerenderShop();
    return;
  }
  if (b.id === 'shopToLead') {
    const sum = cartSummary(readCart());
    if (sum.noteText) sessionStorage.setItem('ks-lead-kit', sum.noteText);
    location.hash = '#/map?openLead=1';
    return;
  }
  if (b.id === 'shopToMap') {
    const sum = cartSummary(readCart());
    if (sum.noteText) sessionStorage.setItem('ks-lead-kit', sum.noteText);
    const kit = sum.items.find((x) => x.panelsCount);
    const pnl = sum.items.find((x) => x.cat === 'panel');
    const panels = kit ? kit.panelsCount! * kit.qty : pnl ? pnl.qty : 0;
    location.hash = panels > 0 ? `#/map?setPanels=${panels}` : '#/map';
    toast('Число модулей перенесено на карту');
  }
}

export function shopMount() {
  document.querySelector('#shopQ')?.addEventListener('input', (e) => {
    searchQ = (e.target as HTMLInputElement).value;
    const pos = (e.target as HTMLInputElement).selectionStart || searchQ.length;
    rerenderShop();
    const inp = document.querySelector('#shopQ') as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.setSelectionRange(pos, pos);
    }
  });
}
