// Кабинет v5.4: вход по email+паролю (сервер) или локальный демо-вход (без сервера), роли житель / монтажник / акимат. Без нейросетевых иллюстраций-заглушек.
import { figure } from '../media';
import { ic, esc, fmt, toast, hydrateIcons } from '../ui';
import { api, errText, STATUS, type Role, type User, type Lead, type LeadStatus } from '../api';
import { CITIES, AKIMAT_FACTS, NET_METERING_FACT, type CityId } from '../config';
import { app } from '../app';
import { fmtYears } from '../calc';

let section = '';
let authTab: 'login' | 'register' = 'login';
let regRole: 'resident' | 'installer' = 'resident';
let me: User | null = null;
let mode: 'server' | 'demo' = 'demo';
const ROLES: Record<Role, { title: string; icon: string; desc: string }> = {
  resident: { title: 'Житель', icon: 'house', desc: 'Сохранённые крыши, расчёты и статус заявок' },
  installer: { title: 'Монтажник', icon: 'wrench', desc: 'Входящие заявки по вашим городам и смена статусов' },
  akimat: { title: 'Акимат', icon: 'landmark', desc: 'Обезличенная сводка по районам без телефонов жителей' },
};
const cityOpts = (sel: string) => (Object.keys(CITIES) as CityId[]).map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${CITIES[c].name}</option>`).join('');
const skel = (n = 3) => `<div style="display:grid;gap:10px">${Array.from({ length: n }, () => '<div class="card skel" style="height:84px"></div>').join('')}</div>`;
const modeBadge = () => mode === 'server' ? `<span class="badge ok">${ic('badge-check')} сервер и БД</span>` : `<span class="badge warn" title="Сервер с базой данных не подключён (статический хостинг) — записи хранятся локально в этом браузере">${ic('circle-alert')} локальный демо-режим</span>`;

export function cabinet(_q: URLSearchParams): string {
  return `<div class="wrap" id="cabRoot" style="padding-top:28px">${skel(4)}</div>`;
}
export async function cabinetMount(q: URLSearchParams) {
  const qr = q.get('role'); if (qr === 'installer' || qr === 'resident') regRole = qr;
  mode = await api.mode();
  try { me = await api.me(); } catch { me = null; }
  await render();
}
async function render() {
  const root = document.querySelector('#cabRoot') as HTMLElement | null; if (!root) return;
  if (!me) { root.innerHTML = mode === 'server' ? authView() : demoLoginView(); hydrateIcons(); return; }
  const menu: Record<Role, [string, string, string][]> = {
    resident: [['houses', 'house', 'Мои дома'], ['leads', 'send', 'Мои заявки'], ['profile', 'user', 'Профиль']],
    installer: [['inbox', 'wrench', 'Заявки'], ['iprofile', 'building-2', 'Профиль бригады'], ['profile', 'user', 'Аккаунт']],
    akimat: [['overview', 'landmark', 'Обзор района'], ['profile', 'user', 'Аккаунт']],
  };
  const items = menu[me.role];
  if (!items.find((i) => i[0] === section)) section = items[0][0];
  root.className = 'wrap cab';
  root.innerHTML = `<aside>
      <div class="card" style="padding:14px;margin-bottom:8px"><div style="display:flex;gap:10px;align-items:center"><div class="avatar">${ic(ROLES[me.role].icon)}</div><div><b>${esc(me.name || 'Пользователь')}</b><div class="xs muted">${ROLES[me.role].title} · ${CITIES[me.city]?.name ?? me.city}</div></div></div>
      <div style="margin-top:10px">${modeBadge()}</div></div>
      ${items.map(([id, icn, label]) => `<button data-cab="${id}" class="${section === id ? 'on' : ''}">${ic(icn)} ${label}</button>`).join('')}
    </aside><div id="cabBody">${skel()}</div>`;
  hydrateIcons();
  const body = root.querySelector('#cabBody') as HTMLElement;
  try {
    body.innerHTML = section === 'houses' ? await housesView() : section === 'leads' ? await myLeads() : section === 'inbox' ? await inbox() : section === 'iprofile' ? await installerProfile() : section === 'overview' ? await overview() : profileView();
  } catch (e) { body.innerHTML = `<div class="card empty">${ic('circle-alert')}<p>${esc(errText(e))}</p></div>`; }
  hydrateIcons();
}

function authView(): string {
  return `<div class="auth-g">
    <div class="auth-art">
      ${figure('photo-talgar-winter-street-skakov', { ratio: '4/5', sizes: '(max-width: 900px) 100vw, 440px' })}
      <div class="card small" style="margin-top:12px">
        <b>Разграничение доступа</b>
        <p class="xs muted" style="margin-top:4px">• <b>Житель</b> сохраняет расчёты крыш и отправляет заявки.<br>• <b>Монтажник</b> видит телефон клиента только после взятия заявки в работу.<br>• <b>Акимат</b> видит исключительно обезличенные суммы по районам.</p>
      </div>
    </div>
    <div style="max-width:520px;padding:12px 0 80px">
      <span class="eyebrow">${ic('user')} Личный кабинет</span><h2>${authTab === 'login' ? 'Вход в систему' : 'Регистрация'}</h2>
      <p class="muted small" style="margin:6px 0 16px">${modeBadge()} Пароли хешируются через bcrypt, сессия хранится в защищённой httpOnly-куке.</p>
      <div class="seg wide" style="margin-bottom:12px"><button data-auth="login" class="${authTab === 'login' ? 'on' : ''}">Вход</button><button data-auth="register" class="${authTab === 'register' ? 'on' : ''}">Регистрация</button></div>
      <form class="card form" id="authForm" novalidate>
        ${authTab === 'register' ? `<div class="seg wide">${(['resident', 'installer'] as const).map((r) => `<button type="button" data-regrole="${r}" class="${regRole === r ? 'on' : ''}">${ic(ROLES[r].icon)} ${ROLES[r].title}</button>`).join('')}</div>
        <label>Имя и фамилия<input name="name" required maxlength="80" autocomplete="name"></label>
        ${regRole === 'installer' ? '<label>Название монтажной организации<input name="company" maxlength="120" autocomplete="organization"></label>' : ''}
        <label>Основной город<select name="city">${cityOpts(app.city)}</select></label>` : ''}
        <label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Пароль<input name="password" type="password" required minlength="${authTab === 'register' ? 8 : 1}" autocomplete="${authTab === 'login' ? 'current-password' : 'new-password'}"></label>
        <p class="bad small" id="authErr" role="alert"></p>
        <button class="btn pri lg" type="submit" id="authSubmit">${ic('arrow-right')} ${authTab === 'login' ? 'Войти' : 'Создать аккаунт'}</button>
        ${authTab === 'login' ? `<p class="xs muted">Для проверки жюри предсозданы тестовые аккаунты трёх ролей (логины и пароли указаны в README, раздел «Демо-аккаунты»).</p>` : `<p class="xs muted">Учётная запись сотрудника акимата создаётся администратором.</p>`}
      </form>
    </div>
  </div>`;
}
function demoLoginView(): string {
  return `<div style="max-width:760px;margin:0 auto;padding:24px 0 80px">
    <span class="eyebrow">${ic('user')} Кабинет</span><h2>Выберите роль для просмотра</h2>
    <p class="lead-p">${modeBadge()} База данных на этом хосте не подключена, поэтому переключение ролей работает локально в вашем браузере. При запуске <code>npm run dev</code> включается полноценная авторизация с SQLite/Postgres.</p>
    <div class="grid3" style="margin-top:20px">${(Object.keys(ROLES) as Role[]).map((r) => `<button class="card role-card" data-demorole="${r}">${ic(ROLES[r].icon)}<h3 style="margin-top:10px">${ROLES[r].title}</h3><p class="muted small">${ROLES[r].desc}</p></button>`).join('')}</div></div>`;
}

const timeline = (s: LeadStatus) => {
  if (s === 'cancelled') return `<span class="badge bad">${STATUS.cancelled.ru}</span>`;
  const steps: LeadStatus[] = ['new', 'assigned', 'in_work', 'done']; const k = steps.indexOf(s);
  return `<div class="tl">${steps.map((x, i) => `<span class="${i <= k ? 'on' : ''}">${STATUS[x].ru}</span>`).join('')}</div>`;
};
async function housesView(): Promise<string> {
  const list = await api.houses.list();
  return `<div class="sec-h"><h2>Мои дома</h2><a class="btn pri" href="#/map">${ic('plus')} Добавить крышу с карты</a></div>
  ${list.length ? `<div style="display:grid;gap:10px">${list.map((h) => `<div class="card house"><div class="thumb">${ic('house')}</div>
    <div><b>${esc(h.title)}</b><div class="meta"><span>${ic('map-pin')} ${CITIES[h.city]?.name ?? h.city}</span><span title="площадь дома в плане">${fmt(h.roofM2)} м² в плане</span><span>${ic('zap')} ${fmt(h.kwp, 1)} кВт · ${fmt(h.kwhYear)} кВт·ч</span><span>${ic('wallet')} ${fmt(h.savingsYear)} ₸/год</span><span>${ic('timer')} ${fmtYears(h.paybackYears)}</span><span>${ic('leaf')} ${fmt(h.co2Tons, 1)} т CO₂</span></div></div>
    <div style="display:flex;gap:6px"><a class="btn sm" href="#/map?house=${h.id}">${ic('map')} На карту</a><button class="btn sm ghost" data-delhouse="${h.id}" aria-label="Удалить">${ic('trash-2')}</button></div></div>`).join('')}</div>`
    : `<div class="card empty">${ic('house')}<p>Сохранённых расчётов пока нет. Выберите дом на 3D-карте и нажмите «В мои дома».</p><a class="btn pri" href="#/map">${ic('map-pin')} Перейти к 3D-карте</a></div>`}`;
}
async function myLeads(): Promise<string> {
  const list = await api.leads.list();
  return `<div class="sec-h"><h2>Мои заявки</h2></div><p class="muted small" style="margin-bottom:14px">${mode === 'server' ? 'Заявки хранятся на сервере. Ваш телефон закрыт от подрядчиков, пока конкретная бригада не возьмёт заказ.' : 'Локальный режим: заявки записаны только в память этого браузера.'}</p>
  ${list.length ? `<div style="display:grid;gap:10px">${list.map((l) => `<div class="card lead">
    <div class="lead-h"><b>${CITIES[l.city]?.name ?? l.city}${l.district ? ' · ' + esc(l.district) : ''} · ${fmt(l.roofM2)} м² · ${fmt(l.kwp, 1)} кВт</b><small class="muted">${new Date(l.at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty' })}</small></div>
    ${timeline(l.status)}
    <div class="xs muted">${l.installerName ? `Подрядчик: <b>${esc(l.installerName)}</b>` : 'Ожидает подрядчика'} · обновлено ${new Date(l.updatedAt).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty' })}</div>
    ${['new', 'assigned'].includes(l.status) ? `<div><button class="btn sm ghost" data-lead="${l.id}" data-act="cancel">${ic('x')} Отозвать заявку</button></div>` : ''}</div>`).join('')}</div>`
    : `<div class="card empty">${ic('send')}<p>Отправленных заявок нет. Выберите крышу на карте и нажмите «Оставить заявку».</p><a class="btn" href="#/map">${ic('map-pin')} Открыть карту</a></div>`}`;
}
async function inbox(): Promise<string> {
  const list = await api.leads.list();
  const neu = list.filter((l) => l.status === 'new'); const mine = list.filter((l) => l.status !== 'new');
  const card = (l: Lead) => `<div class="card lead">
    <div class="lead-h"><b>${CITIES[l.city]?.name ?? l.city}${l.district ? ' · ' + esc(l.district) : ''} · ${fmt(l.roofM2)} м² · ${fmt(l.kwp, 1)} кВт</b><span class="badge ${STATUS[l.status].cls}">${STATUS[l.status].ru}</span></div>
    <div class="xs muted">${l.measures.slice(0, 3).map(esc).join(' · ')}</div>
    <div class="small">${l.contactHidden ? `${ic('eye')} Контакт откроется после нажатия «Взять заявку»` : `${ic('user')} ${esc(l.contactName || '—')} ${l.phone ? `· <a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>` : ''}`}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${l.status === 'new' ? `<button class="btn sm pri" data-lead="${l.id}" data-act="take">${ic('check')} Взять заявку</button>` : ''}
      ${l.status === 'assigned' ? `<button class="btn sm pri" data-lead="${l.id}" data-act="in_work">${ic('wrench')} В работу</button>` : ''}
      ${['assigned', 'in_work'].includes(l.status) ? `<button class="btn sm" data-lead="${l.id}" data-act="done">${ic('badge-check')} Выполнена</button><button class="btn sm ghost" data-lead="${l.id}" data-act="release">Вернуть в ленту</button>` : ''}
      <a class="btn sm ghost" href="#/map?leads=1">${ic('map-pinned')} На карте</a></div></div>`;
  return `<div class="sec-h"><h2>Входящие заявки</h2><a class="btn" href="#/map?leads=1">${ic('map-pinned')} Показать на карте</a></div>
  <p class="muted small" style="margin-bottom:14px">${mode === 'server' ? 'Заявки по вашим городам обслуживания. По модели B2B подрядчик оплачивает только взятую в работу заявку.' : 'Локальный режим: заявки из этого браузера.'}</p>
  <h3 style="margin:8px 0">Свободные · ${neu.length}</h3>${neu.length ? `<div style="display:grid;gap:10px">${neu.map(card).join('')}</div>` : `<div class="card empty small">${ic('send')} Новых заявок в ленте нет</div>`}
  <h3 style="margin:18px 0 8px">В работе у вашей бригады · ${mine.length}</h3>${mine.length ? `<div style="display:grid;gap:10px">${mine.map(card).join('')}</div>` : `<div class="card empty small">Пока нет взятых заказов</div>`}
  ${mode === 'demo' ? `<div style="margin-top:12px;display:flex;gap:8px"><button class="btn ghost" id="clearLeads">${ic('trash-2')} Очистить локальные заявки</button></div>` : ''}`;
}
async function installerProfile(): Promise<string> {
  const p = (await api.installer.get()) ?? { company: '', cities: [me!.city], districts: [], phone: '', about: '' };
  return `<div class="sec-h"><h2>Карточка подрядчика</h2></div><form class="card form" id="instForm" style="max-width:560px">
    <label>Юридическое лицо / бригада<input name="company" value="${esc(p.company)}" maxlength="120"></label>
    <fieldset><legend class="small">Города выезда</legend><div class="chips">${(Object.keys(CITIES) as CityId[]).map((c) => `<label class="chip"><input type="checkbox" name="cities" value="${c}" ${p.cities.includes(c) ? 'checked' : ''}> ${CITIES[c].name}</label>`).join('')}</div></fieldset>
    <label>Жилые массивы (через запятую)<input name="districts" value="${esc(p.districts.join(', '))}"></label>
    <label>Контактный телефон инженера<input name="phone" value="${esc(p.phone)}" maxlength="30"></label>
    <label>Специализация и допуски<textarea name="about" rows="3" maxlength="800">${esc(p.about)}</textarea></label>
    <p class="bad small" id="instErr" role="alert"></p><button class="btn pri" type="submit">${ic('save')} Сохранить</button></form>`;
}
async function overview(): Promise<string> {
  const st = await api.akimatStats(); const city = me!.city as CityId;
  const tot = st.byStatus.reduce((a, r) => a + r.n, 0); const kwp = st.byStatus.filter((r) => r.status !== 'cancelled').reduce((a, r) => a + r.kwp, 0);
  const by = (s: LeadStatus) => st.byStatus.filter((r) => r.status === s).reduce((a, r) => a + r.n, 0);
  return `<div class="sec-h"><h2>Сводка по обращениям · ${CITIES[city]?.name ?? city}</h2>${modeBadge()}</div>
  <p class="muted small" style="margin-bottom:14px">${esc(st.note)}</p>
  <div class="grid4"><div class="card stat"><b>${fmt(tot)}</b><p>заявок жителей</p></div><div class="card stat"><b>${fmt(by('done'))}</b><p>смонтировано</p></div><div class="card stat"><b>${fmt(kwp, 1)} кВт</b><p>суммарно в заявках</p></div><div class="card stat"><b>${fmt(st.installers)}</b><p>подрядчиков в базе</p></div></div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto"><table class="tbl"><tr><th>Статус</th>${(Object.keys(STATUS) as LeadStatus[]).map((s) => `<th>${STATUS[s].ru}</th>`).join('')}</tr><tr><td>Обращений</td>${(Object.keys(STATUS) as LeadStatus[]).map((s) => `<td>${by(s)}</td>`).join('')}</tr></table></div>
  ${st.byDistrict.length ? `<div class="card" style="margin-top:16px;padding:0;overflow:auto"><table class="tbl"><tr><th>Город</th><th>Массив</th><th>Заявок</th><th>кВт</th></tr>${st.byDistrict.map((d) => `<tr><td>${CITIES[d.city as CityId]?.name ?? d.city}</td><td>${esc(d.district)}</td><td>${d.n}</td><td>${fmt(d.kwp, 1)}</td></tr>`).join('')}</table></div>` : ''}
  <div class="card" style="margin-top:16px"><h3>Справочные данные по городу</h3><ul class="facts">${(AKIMAT_FACTS[city] ?? []).map((f) => `<li>${f.text}${f.url ? ` — <a href="${f.url}" target="_blank" rel="noopener">источник ↗</a>` : ''}</li>`).join('')}<li>${NET_METERING_FACT.text} — <a href="${NET_METERING_FACT.url}" target="_blank" rel="noopener">источник ↗</a></li></ul></div>
  <a class="btn pri lg" style="margin-top:16px" href="#/map?tab=akimat">${ic('map')} Открыть карту потенциала крыш</a>`;
}
function profileView(): string {
  return `<div class="sec-h"><h2>Учётная запись</h2></div><div class="card" style="display:grid;gap:10px;max-width:520px">
    <div class="row"><span>Имя</span><b>${esc(me!.name)}</b></div><div class="row"><span>Email</span><b>${esc(me!.email)}</b></div>
    <div class="row"><span>Роль</span><b>${ROLES[me!.role].title}</b></div><div class="row"><span>Город</span><b>${CITIES[me!.city]?.name ?? me!.city}</b></div>
    <div>${modeBadge()}</div><button class="btn ghost" id="logout">${ic('log-out')} Выйти из аккаунта</button></div>`;
}

export async function cabinetEvents(e: Event, _rerender?: () => void) {
  const el = (e.target as HTMLElement).closest('[data-cab],[data-auth],[data-regrole],[data-demorole],[data-delhouse],[data-lead],button') as HTMLElement | null;
  if (!el) return;
  if (el.dataset.cab) { section = el.dataset.cab; return render(); }
  if (el.dataset.auth) { authTab = el.dataset.auth as any; return render(); }
  if (el.dataset.regrole) { regRole = el.dataset.regrole as any; return render(); }
  if (el.dataset.demorole) { me = api.demoLogin({ name: ROLES[el.dataset.demorole as Role].title + ' (локально)', role: el.dataset.demorole as Role, city: app.city as CityId }); section = ''; toast('Роль переключена'); return render(); }
  if (el.dataset.delhouse) { await api.houses.remove(el.dataset.delhouse); toast('Запись удалена'); return render(); }
  if (el.dataset.lead) {
    (el as HTMLButtonElement).disabled = true;
    try { await api.leads.act(el.dataset.lead, el.dataset.act as any); toast('Статус обновлён'); } catch (err) { toast(errText(err)); }
    return render();
  }
  if (el.id === 'logout') { await api.logout(); me = null; section = ''; authTab = 'login'; return render(); }
  if (el.id === 'clearLeads') { api.leads.clearDemo(); return render(); }
}

document.addEventListener('submit', async (e) => {
  const f = e.target as HTMLFormElement;
  if (f.id === 'authForm') {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f)) as Record<string, string>; const err = f.querySelector('#authErr') as HTMLElement; const btn = f.querySelector('#authSubmit') as HTMLButtonElement;
    btn.disabled = true; err.textContent = '';
    try {
      me = authTab === 'login' ? await api.login(d.email, d.password) : await api.register({ email: d.email, password: d.password, name: d.name, role: regRole, city: d.city as CityId, company: d.company });
      section = ''; toast(authTab === 'login' ? 'Вход выполнен' : 'Аккаунт создан'); await render();
    } catch (x) { err.textContent = errText(x); btn.disabled = false; }
  }
  if (f.id === 'instForm') {
    e.preventDefault(); const fd = new FormData(f);
    try {
      await api.installer.put({ company: String(fd.get('company') || ''), cities: fd.getAll('cities') as CityId[], districts: String(fd.get('districts') || '').split(',').map((s) => s.trim()).filter(Boolean), phone: String(fd.get('phone') || ''), about: String(fd.get('about') || '') });
      toast('Данные сохранены');
    } catch (x) { (f.querySelector('#instErr') as HTMLElement).textContent = errText(x); }
  }
});
