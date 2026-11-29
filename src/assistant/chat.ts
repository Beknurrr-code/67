// Чат-инженер v5.5: панель сбоку карты и на странице отчёта. Стриминг из /api/v1/chat (SSE),
// контекстные подсказки под режим (дом / участок / ветер / акимат), голосовой ввод и расчёт больших земель.
import type { AsstCtx, Lang, LeadDraft } from './tools';
import { offlineReply, fmtRecalc, fmtHeating, fmtAssumption, fmtWind, fmtBattery25, fmtCatalog, fmtLandPark, leadText, type ToolEvent } from './offline';
import { writeCart } from '../shop/catalog';
import { updateShopBadge } from '../pages/shop';
import { api, errText, ApiError } from '../api';
import { ic, hydrateIcons, esc, toast } from '../ui';

type Msg = { role: 'user' | 'assistant'; text: string; tools?: ToolEvent[]; mode?: 'ai' | 'rules' };
export interface AsstOpts {
  getCtx: () => AsstCtx;
  houseId?: () => string | undefined;
  onRecalc?: (panels: number) => void;
  onAction?: (act: { target: string; panels?: number; presetId?: string }) => void;
}

const T = {
  title: { ru: 'Инженерный помощник', kk: 'Инженер-көмекші' },
  ph: { ru: 'Спросите про крышу, участок в га, ветропарк, уголь/газ или АКБ…', kk: 'Шатыр, гектар учаске, жел паркі немесе АКБ туралы сұраңыз…' },
  rules: { ru: 'формулы (без LLM)', kk: 'формулалар (ЖИ-сіз)' },
  hello: {
    ru: 'Назовите задачу — посчитаю по спутнику PVGIS, 8 760 часам ветра ERA5 и тарифам РЭК 2026 г. Считаю как частные крыши и замену угля, так и большие участки в гектарах (наземные столы СЭС 35° + фермерские ветряки 10–100 кВт).',
    kk: 'Сұрағыңызды жазыңыз — PVGIS, ERA5 жел дерегі және 2026 жылғы тарифтер бойынша жеке үйді де, үлкен гектар учаскелерді де (КЭС + жел паркі) нақты есептеп беремін.',
  },
} as const;

function chipsForCtx(ctx: AsstCtx, lang: Lang): string[] {
  const tab = ctx.activeTab || 'home';
  if (lang === 'kk') {
    if (tab === 'land') return ['2,4 га ферма: КЭС + 3 жел генераторы', 'Қойма 0,75 га 200 кВт дейін', '10 га дала электр паркі', 'Қыста жел қанша жабады?'];
    if (tab === 'wind') return ['Аулада жел тиімді ме?', 'Ашық далада 3 × 20 кВт жел паркі', 'Мачта 30 м vs 18 м', '2,4 га учаске есебі'];
    return ['Оңтайлы нұсқа қанша береді?', '2,4 га фермаға КЭС + жел паркі', 'Аулада жел генераторы тиімді ме?', 'АКБ және 25 жылдық LCOE', 'Көмір, газ әлде сорғы?', 'Жиынтық таңдау'];
  }
  if (tab === 'land') {
    return [
      'Рассчитай ферму 2,4 га: СЭС + 3 ветряка по 20 кВт',
      'Промбаза 0,75 га под лимит 200 кВт без КТП',
      'Степной энергопарк 10 га с турбинами 100 кВт',
      'Сколько энергии даст гибрид зимой?',
    ];
  }
  if (tab === 'wind') {
    return [
      'Почему ветряк во дворе невыгоден, а в степи работает?',
      'Оцени 3 ветряка по 20 кВт на мачте 30 м в степи',
      'Спроектируй участок 2,4 га (СЭС + ветропарк)',
      'Резерв LiFePO₄ на случай обрыва линии',
    ];
  }
  if (tab === 'akimat') {
    return [
      'Откуда 31,19 ₸/кВт·ч и доля угля?',
      'Спроектируй пригородный агропарк 2,4 га',
      'Уголь, газ или тепловой насос для дома?',
      'Сколько даст оптимум для дома?',
    ];
  }
  return [
    'Сколько даст оптимум на крыше?',
    'Ферма 2,4 га: наземная СЭС + ветропарк',
    'А ветряк во дворе или в степи окупится?',
    'Резерв АКБ и расчёт на 25 лет',
    'Уголь, газ или тепловой насос?',
    'Подбери комплект в ведомость СЭС',
  ];
}

let msgs: Msg[] = [];
let lang: Lang = 'ru';
let aiName: string | null | undefined;
let busy = false;
let listening = false;
let opts: AsstOpts;
let host: HTMLElement | null = null;

const speechCtor = (): any => (typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null);

async function detectAi(): Promise<string | null> {
  if (aiName !== undefined) return aiName ?? null;
  try { const r = await fetch('/api/v1/health'); const j = await r.json(); aiName = j.ai === 'ollama' ? `Ollama${j.aiModel ? ' · ' + j.aiModel : ''}` : j.ai ?? null; } catch { aiName = null; }
  return aiName ?? null;
}

export function openAssistant(container: HTMLElement, o: AsstOpts, prompt?: string) {
  opts = o; lang = o.getCtx().lang;
  let el = container.querySelector<HTMLElement>('#asst');
  if (!el) {
    el = document.createElement('section'); el.id = 'asst'; el.className = 'glass asst'; el.setAttribute('aria-label', 'Инженерный помощник');
    container.appendChild(el); el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit);
  }
  host = el; el.hidden = false; requestAnimationFrame(() => el!.classList.add('open'));
  if (!msgs.length) msgs.push({ role: 'assistant', text: T.hello[lang] });
  render(); detectAi().then(() => renderHead());
  if (prompt) send(prompt);
  else setTimeout(() => el!.querySelector<HTMLInputElement>('#asstIn')?.focus(), 50);
}
export function closeAssistant() { if (host) { host.classList.remove('open'); host.hidden = true; } }
export const assistantOpen = () => !!host && !host.hidden;

function renderHead() {
  const h = host?.querySelector('#asstHead'); if (!h) return;
  const badge = aiName ? `<span class="badge ok" title="Языковая модель вызывает 9 расчётных функций на сервере">${ic('zap')} ${esc(aiName)}</span>` : `<span class="badge warn" title="Отвечают детерминированные инженерные формулы">${ic('list-checks')} ${T.rules[lang]}</span>`;
  h.innerHTML = `<b>${ic('message-circle')} ${T.title[lang]}</b>${badge}<span style="flex:1"></span>
    ${msgs.length > 1 ? `<button class="btn ghost icon" id="asstClear" title="Очистить диалог" aria-label="Очистить диалог">${ic('rotate-ccw')}</button>` : ''}
    <div class="seg sm"><button data-alang="ru" class="${lang === 'ru' ? 'on' : ''}">RU</button><button data-alang="kk" class="${lang === 'kk' ? 'on' : ''}">KZ</button></div>
    <button class="btn ghost icon" id="asstClose" aria-label="Закрыть">${ic('x')}</button>`;
  hydrateIcons();
}
function render() {
  if (!host) return;
  const chips = chipsForCtx(opts.getCtx(), lang);
  const hasVoice = !!speechCtor();
  host.innerHTML = `<header id="asstHead"></header><div class="asst-log" id="asstLog" aria-live="polite">${msgs.map(msgHtml).join('')}</div>
    <div class="asst-chips">${chips.map((c) => `<button class="chip" data-ask="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <form class="asst-in" id="asstForm">
      <input id="asstIn" autocomplete="off" maxlength="500" placeholder="${T.ph[lang]}" aria-label="${T.ph[lang]}">
      ${hasVoice ? `<button type="button" class="btn ghost icon ${listening ? 'on' : ''}" id="asstMic" title="Голосовой ввод" aria-label="Голосовой ввод">${ic('mic')}</button>` : ''}
      <button class="btn pri icon" id="asstSend" aria-label="Отправить" ${busy ? 'disabled' : ''}>${ic('arrow-up')}</button>
    </form>`;
  renderHead(); hydrateIcons(); scrollLog();
}
const scrollLog = () => { const l = host?.querySelector('#asstLog'); if (l) l.scrollTop = l.scrollHeight; };
const n0 = (x: number) => Math.round(x).toLocaleString('ru-RU');
const fmtText = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">источник ↗</a>').replace(/\n/g, '<br>');

function dispatchUiAction(r: any) {
  if (!r?.ok || !r.target) return;
  if (r.target === 'shop') { location.hash = '#/shop'; return; }
  if (r.target === 'help') { location.hash = '#/help'; return; }
  opts.onAction?.({ target: r.target, panels: r.panels, presetId: r.presetId });
}

function toolHtml(t: ToolEvent, i: number, mi: number): string {
  const r = t.result; if (!r || r.error) return '';
  if (t.name === 'recalc_panels') return `<div class="asst-card"><div class="k4">
      <div><span>кВт</span><b>${String(r.kwp).replace('.', ',')}</b></div><div><span>кВт·ч/год</span><b>${n0(r.kwhYear)}</b></div>
      <div><span>₸/год</span><b>${n0(r.savingsTgYear)}</b></div><div><span>${lang === 'kk' ? 'өтелу' : 'окупаемость'}</span><b>${r.paybackYears ?? '—'}</b></div></div>
      <div class="xs muted">${r.panels} из ${r.maxPanels} шт. · ${esc(r.basis)}</div>
      ${opts.onRecalc ? `<button class="btn sm" data-apply="${r.panels}">${ic('check')} ${lang === 'kk' ? 'Картада көрсету' : 'Применить на карте'}</button>` : ''}</div>`;
  if (t.name === 'eval_wind') return `<div class="asst-card"><div class="k4">
      <div><span>мачта</span><b>${r.hubM} м</b></div><div><span>кВт·ч/год</span><b>${n0(r.kwhYear)}</b></div>
      <div><span>₸/год</span><b>${n0(r.savingsTgYear)}</b></div><div><span>КИУМ</span><b>${String(r.capacityFactorPct).replace('.', ',')}%</b></div></div>
      <div class="xs muted">${r.count > 1 ? `${r.count} × ` : ''}${esc(r.turbine)} · ветер ${String(r.windAtHubMs).replace('.', ',')} м/с · <span class="badge warn">оценка, не CFD</span></div>
      ${opts.onAction ? `<button class="btn sm" data-uact="wind">${ic('wind')} Открыть расчёт ветра</button>` : ''}</div>`;
  if (t.name === 'eval_land_park') return `<div class="asst-card"><div class="k4">
      <div><span>мощность</span><b>${r.totalKw >= 1000 ? `${(r.totalKw / 1000).toFixed(2).replace('.', ',')} МВт` : `${String(r.totalKw).replace('.', ',')} кВт`}</b></div>
      <div><span>выработка</span><b>${r.totalKwhYear >= 100000 ? `${(r.totalKwhYear / 1000).toFixed(0)} МВт·ч` : n0(r.totalKwhYear)}</b></div>
      <div><span>зимой</span><b>${r.winterCoveragePct}%</b></div>
      <div><span>окупаемость</span><b>${r.paybackYears ? `${String(r.paybackYears).replace('.', ',')} л.` : '—'}</b></div></div>
      <div class="xs muted">${esc(r.areaLabel)}: СЭС ${String(r.solarKwp).replace('.', ',')} кВт + ${r.turbCount} × ${esc(r.windTurbine)} · LCOE ${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸/кВт·ч <span class="badge warn">оценка</span></div>
      ${opts.onAction ? `<button class="btn sm pri" data-uact="land" data-preset="${esc(r.presetToOpen || 'agro-farm')}">${ic('compass')} Показать 3D-энергопарк на карте</button>` : ''}</div>`;
  if (t.name === 'calc_battery_25y') return `<div class="asst-card"><div class="k4">
      <div><span>LCOE 25л</span><b>${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸</b></div><div><span>поток 25л</span><b>+${n0(r.netProfit25yFlatTg)}</b></div>
      <div><span>АКБ</span><b>${r.batteryKwh} кВт·ч</b></div><div><span>резерв</span><b>${String(r.backupHoursAt600W).replace('.', ',')} ч</b></div></div>
      <div class="xs muted">Надбавка за LiFePO₄ и гибридный инвертор ≈ ${n0(r.batteryCostTgEstimate)} ₸ <span class="badge warn">оценка</span></div></div>`;
  if (t.name === 'recommend_catalog') {
    const ids = [r.kit.id, ...(r.extras || []).map((x: any) => x.id)].join(',');
    return `<div class="asst-card">
      <b class="small">${ic('list-checks')} ${esc(r.kit.title)}</b>
      <div class="xs muted">${(r.extras || []).map((x: any) => `+ ${esc(x.title)}`).join(' · ')}</div>
      <div class="xs" style="margin-top:4px">Ориентир по железу: <b>${n0(r.totalBundleTgEstimate)} ₸</b> <span class="badge warn">оценка</span></div>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
        <button class="btn sm pri" data-putcart="${esc(ids)}">${ic('list-checks')} Перенести в ведомость СЭС</button>
      </div></div>`;
  }
  if (t.name === 'ui_action') return `<div class="asst-card xs">${ic('check')} Переключено: <b>${esc(r.target)}</b></div>`;
  if (t.name === 'compare_heating') {
    const row = (name: string, x: any, extra = '') => `<tr><td>${name}</td><td><b>${n0(x.costTgYear)}</b></td><td>${String(x.co2TonsYear).replace('.', ',')}</td><td>${x.smoke ? '<span class="bad">да</span>' : '<span class="good">нет</span>'}</td></tr>${extra}`;
    return `<div class="asst-card"><table class="cmp"><thead><tr><th></th><th>₸/год</th><th>т CO₂</th><th>${lang === 'kk' ? 'түтін' : 'дым'}</th></tr></thead><tbody>
      ${row(lang === 'kk' ? 'Көмір' : 'Уголь', r.coal)}${row('Газ' + (r.gas.priceIsEstimate ? ' *' : ''), r.gas)}${row(lang === 'kk' ? 'Сорғы' : 'Насос', r.heatPump)}</tbody></table>
      <div class="xs muted">* ${esc(r.gas.priceSource)}. ${lang === 'kk' ? 'Бағалаулар' : 'Допущения'}: ${esc(r.estimates.join(', '))}.</div></div>`;
  }
  if (t.name === 'get_assumption') return r.url ? `<div class="asst-card xs"><a href="${esc(r.url)}" target="_blank" rel="noopener">${ic('external-link')} ${esc(r.label)}</a>${r.estimate ? ' <span class="badge warn">оценка</span>' : ''}</div>` : '';
  if (t.name === 'create_lead_draft') {
    const d: LeadDraft = r.draft; const sent = (t as any).sent;
    if (sent) return `<div class="asst-card"><p class="small good">${ic('check')} ${lang === 'kk' ? 'Өтінім жіберілді. Мәртебесі — Кабинетте.' : 'Заявка отправлена. Статус — в'} <a href="#/cabinet">${lang === 'kk' ? '' : 'Кабинете'}</a></p></div>`;
    return `<form class="asst-card form lead-draft" data-draft="${mi}:${i}">
      <b class="small">${ic('send')} ${lang === 'kk' ? 'Өтінім жобасы' : 'Черновик заявки'} <span class="badge warn">${lang === 'kk' ? 'жіберілмеген' : 'ждёт подтверждения'}</span></b>
      <div class="xs">${esc(d.houseTitle)} · ${d.roofM2} м² · ${d.panels} шт. · ${String(d.kwp).replace('.', ',')} кВт</div>
      <ul class="xs muted">${d.measures.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      <input name="name" placeholder="${lang === 'kk' ? 'Аты-жөні' : 'Имя'}" maxlength="80"><input name="phone" placeholder="${lang === 'kk' ? 'Телефон' : 'Телефон'}" maxlength="30" inputmode="tel">
      <label class="chk xs"><input type="checkbox" name="consent"> ${lang === 'kk' ? 'Монтажшыны таңдау үшін дербес деректерімді өңдеуге келісемін (ҚР Заңы).' : 'Согласен(на) на обработку персональных данных для передачи заявки подрядчику (Закон РК «О персональных данных и их защите»).'}</label>
      <p class="bad xs" data-err role="alert"></p>
      <div style="display:flex;gap:8px"><button class="btn pri sm" type="submit">${ic('send')} ${lang === 'kk' ? 'Жіберу' : 'Отправить'}</button><button class="btn ghost sm" type="button" data-dismiss="${mi}:${i}">${lang === 'kk' ? 'Бас тарту' : 'Отмена'}</button></div></form>`;
  }
  return '';
}
function msgHtml(m: Msg, mi: number): string {
  const tools = (m.tools ?? []).map((t, i) => toolHtml(t, i, mi)).join('');
  const tag = m.role === 'assistant' && m.mode ? `<span class="asst-tag">${m.mode === 'ai' ? 'расчёт + LLM' : (lang === 'kk' ? 'ЖИ-сіз' : 'без ИИ')}</span>` : '';
  return `<div class="msg ${m.role}">${m.text ? `<div class="bubble">${fmtText(m.text)}${tag}</div>` : (busy && mi === msgs.length - 1 ? '<div class="bubble typing"><i></i><i></i><i></i></div>' : '')}${tools}</div>`;
}

async function send(text: string) {
  text = text.trim(); if (!text || busy) return;
  msgs.push({ role: 'user', text }); busy = true;
  const ctx = { ...opts.getCtx(), lang };
  const out: Msg = { role: 'assistant', text: '', tools: [] }; msgs.push(out); render();
  const ai = await detectAi();
  let ok = false;
  if (ai) {
    try {
      const history = msgs.slice(0, -1).filter((m) => m.text).slice(-12).map((m) => ({ role: m.role, text: m.text }));
      const r = await fetch('/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history, ctx }) });
      if (r.status === 429) { out.text = lang === 'kk' ? 'Сұрақтар тым жиі — бір минуттан соң қайталаңыз.' : 'Лимит запросов в минуту исчерпан — подождите немного.'; ok = true; }
      else if (r.ok && r.body) { out.mode = 'ai'; await readStream(r, out); ok = !!(out.text || out.tools!.length); }
    } catch { /* сеть/сервер — офлайн */ }
  }
  if (!ok) {
    const rep = offlineReply(text, ctx); out.text = rep.text; out.tools = rep.tools; out.mode = 'rules';
    for (const t of rep.tools) if (t.name === 'ui_action') dispatchUiAction(t.result);
  }
  busy = false; render();
}
async function readStream(r: Response, out: Msg) {
  const reader = r.body!.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = chunk.split('\n').find((l) => l.startsWith('data:')); if (!line) continue;
      let e: any; try { e = JSON.parse(line.slice(5)); } catch { continue; }
      if (e.t === 'delta') { out.text += e.v; const last = host?.querySelector('#asstLog .msg:last-child .bubble'); if (last && !last.classList.contains('typing')) last.innerHTML = fmtText(out.text); else render(); scrollLog(); }
      else if (e.t === 'tool') {
        out.tools!.push({ name: e.name, args: e.args, result: e.result });
        if (e.name === 'ui_action') dispatchUiAction(e.result);
        render();
      }
      else if (e.t === 'error') { if (!out.text && !out.tools!.length) throw new Error(e.msg); }
    }
  }
  if (!out.text && out.tools!.length) {
    out.text = out.tools!
      .map((t) =>
        t.name === 'recalc_panels' ? fmtRecalc(t.result, lang)
        : t.name === 'compare_heating' ? fmtHeating(t.result, lang)
        : t.name === 'eval_wind' ? fmtWind(t.result, lang)
        : t.name === 'eval_land_park' ? fmtLandPark(t.result, lang)
        : t.name === 'calc_battery_25y' ? fmtBattery25(t.result, lang)
        : t.name === 'recommend_catalog' ? fmtCatalog(t.result, lang)
        : t.name === 'get_assumption' ? fmtAssumption(t.result, lang)
        : t.name === 'ui_action' ? 'Переключил режим на карте.'
        : leadText(lang),
      )
      .join('\n');
  }
}

function toggleVoice() {
  const Ctor = speechCtor(); if (!Ctor || listening) return;
  try {
    const rec = new Ctor();
    rec.lang = lang === 'kk' ? 'kk-KZ' : 'ru-RU';
    rec.interimResults = false;
    listening = true; render();
    rec.onresult = (ev: any) => {
      const tr = ev?.results?.[0]?.[0]?.transcript;
      listening = false; render();
      if (tr) void send(String(tr));
    };
    rec.onerror = () => { listening = false; render(); };
    rec.onend = () => { if (listening) { listening = false; render(); } };
    rec.start();
  } catch { listening = false; render(); }
}

function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest('button,a') as HTMLElement | null; if (!el) return;
  if (el.id === 'asstClose') return closeAssistant();
  if (el.id === 'asstClear') { msgs = [{ role: 'assistant', text: T.hello[lang] }]; return render(); }
  if (el.id === 'asstMic') return toggleVoice();
  if (el.dataset.alang) { lang = el.dataset.alang as Lang; return render(); }
  if (el.dataset.ask) return void send(el.dataset.ask);
  if (el.dataset.apply) { opts.onRecalc?.(Number(el.dataset.apply)); toast(lang === 'kk' ? 'Картада жаңартылды' : 'Применено на карте'); return; }
  if (el.dataset.uact) { opts.onAction?.({ target: el.dataset.uact, presetId: el.dataset.preset }); return; }
  if (el.dataset.putcart) {
    const ids = el.dataset.putcart.split(',').filter(Boolean);
    writeCart(ids.map((id) => ({ id, qty: 1 })));
    updateShopBadge();
    toast('Позиции добавлены в спецификацию');
    location.hash = '#/shop';
    return;
  }
  if (el.dataset.dismiss) { const [mi, ti] = el.dataset.dismiss.split(':').map(Number); msgs[mi].tools!.splice(ti, 1); return render(); }
}
async function onSubmit(e: Event) {
  const f = e.target as HTMLFormElement; e.preventDefault();
  if (f.id === 'asstForm') { const inp = f.querySelector<HTMLInputElement>('#asstIn')!; const v = inp.value; inp.value = ''; return send(v); }
  if (f.dataset.draft) {
    const [mi, ti] = f.dataset.draft.split(':').map(Number); const t = msgs[mi]?.tools?.[ti]; if (!t) return;
    const fd = new FormData(f); const err = f.querySelector<HTMLElement>('[data-err]')!;
    if (!fd.get('consent')) { err.textContent = lang === 'kk' ? 'Дербес деректерді өңдеуге келісімді белгілеңіз' : 'Отметьте согласие на обработку данных'; return; }
    const d: LeadDraft = t.result.draft;
    const body = { city: d.city as any, lat: d.lat, lon: d.lon, roofM2: d.roofM2, kwp: d.kwp, measures: d.note ? [...d.measures, `Пожелание: ${d.note}`] : d.measures, contactName: String(fd.get('name') || ''), phone: String(fd.get('phone') || ''), consent: true as const };
    try {
      try { await api.leads.create({ ...body, houseId: opts.houseId?.() || undefined }); }
      catch (x) { if (x instanceof ApiError && x.status === 404) await api.leads.create(body); else throw x; }
      (t as any).sent = true; render();
    } catch (x) { err.textContent = x instanceof ApiError && x.status === 401 ? (lang === 'kk' ? 'Өтінім жіберу үшін Кабинетте тұрғын ретінде кіріңіз' : 'Войдите как житель в Кабинете, чтобы отправить заявку') : errText(x); }
  }
}
/** Для тестов. */
export const __resetAssistant = () => { msgs = []; aiName = undefined; busy = false; listening = false; };
