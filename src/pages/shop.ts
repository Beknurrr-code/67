// v5.3: Страница встроенного магазина и каталога оборудования («Күн-шатыр Маркет» — #/shop).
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

function itemPaybackHint(it: CatalogItem, city: CityId): string {
  if (it.cat !== 'kit' || !it.kw) return '';
  const y1 = cachedYield(city, 30, 0).E_y;
  const kwh = Math.round(it.kw * y1);
  const sav = Math.round(kwh * TARIFF[city]);
  const yrs = sav > 0 ? (it.priceTg / sav).toFixed(1).replace('.', ',') : '—';
  return `<div class="sh-est">${ic('zap')} ≈<b>${fmt(kwh)}</b> кВт·ч/год · <b>${fmt(sav)} ₸/год</b> в г. ${CITIES[city].name} · окупаемость ≈<b>${yrs} г.</b></div>`;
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
      const hay = `${it.brand} ${it.title} ${it.subtitle} ${it.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const rec = h ? recommendForHouse({ maxPanels: h.maxPanels, panels: h.panels, hasCoal: h.hasCoal }) : null;

  return `
<section class="sec shop-sec"><div class="wrap">
  <div class="shop-head">
    <div>
      <span class="eyebrow">${L('Встроенный каталог · оборудование для чистого дома', 'Кіріктірілген каталог · таза үй жабдықтары')}</span>
      <h1>${L('Каталог и подбор комплекта', 'Каталог және жиынтық таңдау')}</h1>
      <p class="lp-lead">${L('Солнечные панели, инверторы, аккумуляторы LiFePO₄, тепловые насосы и готовые СЭС под ключ. Соберите смету под свою крышу и отправьте её прямо в заявку монтажнику.', 'Күн панельдері, инверторлар, LiFePO₄ батареялары және жылу сорғылары. Өз шатырыңызға смета жинап, монтажшыға өтінімге қосыңыз.')}</p>
    </div>
    <div class="note warn small" style="max-width:360px">
      <b>${L('Честно о ценах', 'Баға туралы адал')}:</b> ${L('все суммы — рыночный ориентир РК на 2026 год', 'барлық сомалар — ҚР 2026 нарықтық бағдары')} <span class="badge warn">${L('оценка', 'бағалау')}</span>. ${L('Мы не берём оплату на сайте — точную смету выставляет выбранный монтажник.', 'Сайтта төлем алынбайды — нақты сметаны монтажшы береді.')}
    </div>
  </div>

  ${
    h && rec
      ? `<div class="card shop-fit">
    <div>
      <span class="badge ok">${ic('house')} ${L('Привязано к вашему дому на карте', 'Картадағы үйіңізге байланған')}</span>
      <h3 style="margin-top:6px">${esc(h.title)} · ${fmt(h.roofM2)} м² (${L('вмещает до', 'сиымдылығы')} ${h.maxPanels} ${L('панелей', 'панель')})</h3>
      <p class="small muted">${esc(rec.fitNote)}. ${L('Рекомендуем:', 'Ұсыныс:')} <b>${esc(rec.kit.title)}</b> (${fmt(rec.kit.priceTg)} ₸)${rec.extras.length ? ` + ${rec.extras.map((x) => esc(x.title)).join(', ')}` : ''}.</p>
    </div>
    <div class="shop-fit-btns">
      <button class="btn sun" id="shopAutoOpt">${ic('sparkles')} ${L('Собрать оптимум под крышу', 'Шатырға оңтайлы жинау')}</button>
      <button class="btn" id="shopAutoHyb">${ic('battery-charging')} ${L('Гибрид с резервом АКБ', 'АКБ резервімен гибрид')}</button>
    </div>
  </div>`
      : `<div class="card shop-fit">
    <div>
      <h3>${ic('map-pin')} ${L('Хотите точный подбор по размеру вашей крыши?', 'Шатырыңыздың өлшемі бойынша дәл таңдау керек пе?')}</h3>
      <p class="small muted">${L('Выберите свой дом на 3D-карте — каталог сам проверит, сколько панелей помещается на скаты, и посчитает окупаемость по тарифу вашего города.', '3D картадан үйіңізді таңдаңыз — каталог қанша панель сиятынын өзі есептейді.')}</p>
    </div>
    <a class="btn pri" href="#/map">${ic('map')} ${L('Выбрать дом на 3D-карте', '3D картадан үй таңдау')}</a>
  </div>`
  }

  <div class="shop-bar">
    <div class="shop-cats" role="tablist">
      ${SHOP_CATEGORIES.map((c) => `<button class="btn sm ${activeCat === c.id ? 'on' : ''}" data-scat="${c.id}">${app.lang === 'kk' ? c.labelKk : c.label}</button>`).join('')}
    </div>
    <div class="shop-search">${ic('search')}<input id="shopQ" type="search" value="${esc(searchQ)}" placeholder="${L('Поиск: Longi, Deye, LiFePO4, насос…', 'Іздеу: Longi, Deye, сорғы…')}"></div>
  </div>

  <div class="shop-layout">
    <div class="shop-grid">
      ${
        filtered.length
          ? filtered
              .map((it) => {
                const q = qtyMap.get(it.id) || 0;
                const fits = !h || !it.panelsCount || it.panelsCount <= h.maxPanels;
                return `<article class="card shop-card ${q > 0 ? 'in-cart' : ''}">
          <div class="sh-top">
            <span class="sh-brand">${esc(it.brand)}</span>
            <span class="badge warn">${L('оценка', 'бағалау')}</span>
          </div>
          <h3>${esc(it.title)}</h3>
          <p class="small muted">${esc(it.subtitle)}</p>
          <div class="sh-tags">
            ${it.tags.map((tg) => `<span class="badge">${esc(tg)}</span>`).join('')}
            <span class="badge">${L('гарантия', 'кепілдік')} ${it.warrantyYears} ${L('лет', 'жыл')}</span>
            ${h && it.panelsCount ? `<span class="badge ${fits ? 'ok' : 'bad'}">${fits ? `✓ ≤ ${h.maxPanels} пан.` : `> ${h.maxPanels} пан. крыши`}</span>` : ''}
          </div>
          <ul class="sh-specs">${it.specs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          ${itemPaybackHint(it, city)}
          <div class="sh-foot">
            <div class="sh-price"><b>${fmt(it.priceTg)} ₸</b><small>за ${it.unit}</small></div>
            ${
              q > 0
                ? `<div class="sh-qty"><button class="btn sm icon" data-sdec="${it.id}" aria-label="Меньше">−</button><b>${q}</b><button class="btn sm icon" data-sinc="${it.id}" aria-label="Больше">+</button></div>`
                : `<button class="btn pri sm" data-sadd="${it.id}">${ic('plus')} ${L('В смету', 'Сметаға')}</button>`
            }
          </div>
        </article>`;
              })
              .join('')
          : `<div class="card"><p class="muted">${L('Ничего не найдено — сбросьте фильтр.', 'Ештеңе табылмады.')}</p></div>`
      }
    </div>

    <aside class="card shop-cart">
      <div class="row" style="border:0;padding:0 0 8px"><h3>${ic('shopping-bag')} ${L('Моя смета', 'Менің сметам')}</h3>${sum.items.length ? `<button class="btn sm ghost" id="shopClear">${L('Очистить', 'Тазалау')}</button>` : ''}</div>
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
          <div class="row"><span>${L('Итого оборудование', 'Жиыны жабдық')} <span class="badge warn">${L('оценка', 'бағалау')}</span></span><b>${fmt(sum.totalTg)} ₸</b></div>
          ${sum.totalSolarKw > 0 ? `<div class="row"><span>${L('Солнечная мощность', 'Күн қуаты')}</span><b>${fmt(sum.totalSolarKw, 2)} кВт</b></div>` : ''}
          ${sum.totalBatteryKwh > 0 ? `<div class="row"><span>${L('Накопитель LiFePO₄', 'Жинақтағыш')}</span><b>${fmt(sum.totalBatteryKwh, 1)} кВт·ч</b></div>` : ''}
        </div>
        <div style="display:grid;gap:8px;margin-top:12px">
          <button class="btn sun block" id="shopToLead">${ic('send')} ${L('Прикрепить к заявке монтажнику', 'Монтажшы өтініміне қосу')}</button>
          <button class="btn block" id="shopToMap">${ic('map-pin')} ${L('Применить к дому на 3D-карте', '3D картадағы үйге қолдану')}</button>
        </div>
        <p class="xs muted" style="margin-top:8px">${L('Состав сметы автоматически подставится в комментарий заявки и в PDF-отчёт дома.', 'Смета құрамы өтінім мен PDF есепке автоматты түрде қосылады.')}</p>`
          : `<p class="small muted">${L('Добавьте готовый комплект или отдельные модули — здесь посчитается общая смета, мощность и связка с заявкой монтажнику.', 'Дайын жиынтықты немесе панельдерді қосыңыз — жалпы смета осында есептеледі.')}</p>`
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
    toast('Комплект собран под ваш дом');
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
    toast('Параметры комплекта переданы на карту');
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
