import { t, app } from '../app';
import { ic, fmt } from '../ui';
import { AKIMAT_FACTS, NET_METERING_FACT, TOUR_SECONDS } from '../config';
import { cityPicker, pickerFoot } from './picker';
import idx from '../districts-index.json';
import { figure } from '../media';
import { shanyrak } from '../brand';

// kk — черновик перевода, нужна вычитка носителем языка
const L = (ru: string, kk: string) => (app.lang === 'kk' ? kk : ru);
type St = { n: number; mw: number; gwh: number; co2: number };
const astana = () => Object.entries(idx as Record<string, St>).filter(([k]) => k.startsWith('astana/')).reduce((a, [, v]) => ({ n: a.n + v.n, mw: a.mw + v.mw, gwh: a.gwh + v.gwh, co2: a.co2 + v.co2 }), { n: 0, mw: 0, gwh: 0, co2: 0 });
const counter = (v: number, d = 0) => `<b data-count="${v}" data-d="${d}">${fmt(v, d)}</b>`;
export function landing(): string {
  const f = AKIMAT_FACTS.astana; const a = astana();
  return `
<section class="lp-hero"><div class="wrap lp-hero-g">
  <div class="lp-hero-t">
    <span class="eyebrow">Órleu Hack 2026 · ${L('Астана, Алматы и ещё 4 города', 'Астана, Алматы және тағы 4 қала')}</span>
    <h1 class="lp-h1">${L('Крыша, которая греет <em>солнцем</em>, а&nbsp;не&nbsp;углём', 'Көмірмен емес, <em>күнмен</em> жылытатын шатыр')}</h1>
  </div>
  <div class="lp-hero-r">
    <p class="lp-lead">${t('heroSub')}</p>
    <div class="ctas">
      <a class="btn pri lg" href="#/map" id="ctaMain">${t('cta')} ${ic('arrow-right')}</a>
      <a class="btn lg" href="#/map?demo=1" id="ctaTour">${ic('play')} ${L(`Демо-тур, ≈${TOUR_SECONDS} с`, `Демо-тур, ≈${TOUR_SECONDS} с`)}</a>
    </div>
    <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:baseline">
      <a class="lp-link" href="#/cabinet?role=akimat">${t('ctaAkimat')} →</a>
      <a class="lp-link" href="#/shop">${L('Каталог СЭС и насосов', 'Жабдықтар каталогы')} →</a>
      <a class="lp-link" href="#/help">${L('Справка и формулы', 'Анықтама')} →</a>
    </div>
  </div>
</div>
<div class="wrap lp-hero-m">
  ${figure('hero-winter-house-16x9', { ratio: '21/9', eager: true, cls: 'lp-hero-fig', slotLabel: L('Иллюстрация: частный сектор зимой', 'Иллюстрация: қыстағы жеке сектор'), sizes: '(max-width: 1240px) 100vw, 1180px' })}
  <aside class="lp-callout lp-c1"><i></i><small>${L('Дом 582, Кенесары · 149 м²', '582 үй, Кенесары · 149 м²')}</small><b>200 422 ₸</b><span>${L('экономии в год · окупаемость 9,4 года · −5,2 т CO₂', 'жылдық үнем · өтелуі 9,4 жыл · −5,2 т CO₂')}</span></aside>
  <aside class="lp-callout lp-c2 alt"><i></i><small>${L('Соседи', 'Көршілер')}</small><b>≈73%</b><span>${L('частных домов Астаны топят углём и дровами', 'Астананың жеке үйлері көмір мен отынмен жылытады')}</span></aside>
</div>
<div class="wrap"><div class="lp-count reveal">
  <div class="lp-count-h">${shanyrak(40)}<p>${L('Если поставить панели на подходящие крыши частного сектора Астаны', 'Астананың жеке секторындағы жарамды шатырларға панель қойсақ')}<br><small>${L('4 района · оценка: контуры Microsoft × PVGIS', '4 аудан · бағалау: Microsoft контурлары × PVGIS')}</small></p></div>
  <div>${counter(a.n)}<small>${L('домов', 'үй')}</small></div>
  <div>${counter(a.mw, 1)}<small>${L('МВт мощности', 'МВт қуат')}</small></div>
  <div>${counter(a.gwh, 1)}<small>${L('ГВт·ч в год', 'ГВт·сағ жылына')}</small></div>
  <div>${counter(a.co2)}<small>${L('т CO₂ меньше в год', 'т CO₂ аз жылына')}</small></div>
</div></div></section>

<section class="lp-dark" id="problem"><div class="wrap lp-split">
  <div class="lp-split-m">${figure('photo-smog-almaty-jefimovs', { ratio: '4/5', slotLabel: L('Фото: зимний смог над частным сектором', 'Фото: жеке сектордағы қысқы түтін') })}</div>
  <div class="lp-split-t reveal">
    <span class="eyebrow">${L('Проблема', 'Мәселе')}</span>
    <h2>${L('Зимой Астана дышит углём частного сектора', 'Қыста Астана жеке сектордың көмір түтінімен тыныстайды')}</h2>
    <p class="lp-lead">${L('Хозяин дома не знает, что ему выгодно — панели, утепление, газ, ветряк или тепловой насос, — и сколько это стоит. Продавцы считают каждый своё, а у акимата нет карты: где ставить, кому помогать первым.', 'Үй иесі өзіне не тиімді екенін білмейді — панель, жылыту, газ әлде жылу сорғысы, — және оның қанша тұратынын. Сатушылар әрқайсысы өзінше есептейді, ал әкімдікте карта жоқ.')}</p>
    <dl class="lp-facts">
      <div class="stat"><dt>≈73%</dt><dd>${L('частных домов Астаны топились твёрдым топливом в начале 2026', '2026 басында Астананың жеке үйлерінің қатты отынмен жылытылған үлесі')} <a href="${f[2].url}" target="_blank" rel="noopener">ДЧС, qazaq24 ↗</a></dd></div>
      <div class="stat"><dt>≈5,5 ${L('тыс.', 'мың')}</dt><dd>${L('домов: газ рядом есть, но дом не подключён', 'үй: газ жанында бар, бірақ қосылмаған')} <a href="${f[0].url}" target="_blank" rel="noopener">${L('Акимат, 23.11.2026', 'Әкімдік, 23.11.2026')} ↗</a></dd></div>
      <div class="stat"><dt>16%</dt><dd>${L('смога Алматы — отопление частного сектора (уголь и биомасса всего — 34%)', 'Алматы түтінінің үлесі — жеке сектор жылыту')} <span class="muted">${L('условия кейса', 'кейс шарттары')}</span></dd></div>
      <div class="stat"><dt>7%</dt><dd>${L('доля ВИЭ (без крупных ГЭС) в электроэнергии Казахстана в 2025', '2025 жылы ЖЭК үлесі')} <span class="muted">${L('условия кейса', 'кейс шарттары')}</span></dd></div>
    </dl>
    <p class="lp-note">${L('Жалобы на смог', 'Түтінге шағымдар')}: ул. Кенесары, ЖК «Кыпшак», «Астаналық базар» (<a href="${f[1].url}" target="_blank" rel="noopener">Kazinform</a>). ${NET_METERING_FACT.text}.</p>
  </div>
</div></section>

<section class="lp-sec" id="how"><div class="wrap lp-how">
  <div class="lp-how-h">
    <span class="eyebrow">${L('Как это работает', 'Қалай жұмыс істейді')}</span>
    <h2>${L('От адреса до плана — за&nbsp;минуту', 'Мекенжайдан жоспарға дейін — бір минутта')}</h2>
    ${figure('app-3d', { ratio: '870/720', cls: 'lp-shot' })}
  </div>
  <ol class="lp-steps">
    <li class="reveal"><span class="lp-n">01</span><div>${figure('step-find-house', { ratio: '4/3', cls: 'lp-step-fig', sizes: '200px' })}<h3>${L('Найдите любой дом в 6 городах', '6 қаладағы кез келген үйді табыңыз')}</h3><p>${L('По адресу, геолокации «Где я» или клику на 3D-карте — работают все здания OpenStreetMap и спутниковые контуры Microsoft; если дом новый, обведите крышу вручную.', 'Мекенжай немесе аудан бойынша. 3D картада шатырды басыңыз — контур мен ауданы өзі шығады.')}</p></div></li>
    <li class="reveal"><span class="lp-n">02</span><div>${figure('step-place-panels', { ratio: '4/3', cls: 'lp-step-fig', sizes: '200px' })}<h3>${L('Разложите панели и проверьте ветер в 3D', 'Панельдерді және желді 3D-де тексеріңіз')}</h3><p>${L('Редактор «Моя крыша» с картой инсоляции и тенями соседей, оптимизация через ИИ, оценка бытового ветряка по часовым данным ERA5 и живая погода прямо сейчас.', '«Менің шатырым» редакторы: көршілердің көлеңкесімен күн картасы, 550 Вт панельдер, ИИ ең жақсы орналасуды ұсынады.')}</p></div></li>
    <li class="reveal"><span class="lp-n">03</span><div>${figure('step-get-installer', { ratio: '4/3', cls: 'lp-step-fig', sizes: '200px' })}<h3>${L('Соберите комплект и отправьте монтажнику', 'Жиынтықты таңдап, монтажшыға жіберіңіз')}</h3><p>${L('Выработка PVGIS, экономика на 25 лет, подбор СЭС, АКБ LiFePO₄ и теплового насоса во встроенном каталоге, PDF-отчёт с QR-кодом и заявка подрядчику.', 'Нүктеңіз үшін PVGIS өндірісі, 2026 тарифі бойынша теңгедегі үнем, өтелуі және CO₂.')}</p></div></li>
  </ol>
</div></section>

<section class="lp-sec lp-alt" id="cities"><div class="wrap">
  <div class="lp-head2"><span class="eyebrow">${L('Города и районы', 'Қалалар мен аудандар')}</span><h2>${L('Частный сектор шести городов — уже на карте', 'Алты қаланың жеке секторы — картада')}</h2>
  <p class="lp-lead">${L('Сколько домов, мегаватт и гигаватт-часов в год могли бы дать крыши района. Нажмите — откроется 3D-карта (расчёт работает и для всех остальных кварталов города).', 'Аудан шатырлары қанша үй, мегаватт және гигаватт-сағат бере алады. Басыңыз — 3D карта ашылады.')}</p></div>
  <div style="margin-top:28px">${cityPicker()}</div>${pickerFoot()}
</div></section>

<section class="lp-sec" id="who"><div class="wrap">
  <div class="lp-head2"><span class="eyebrow">${L('Для кого', 'Кімге арналған')}</span><h2>${L('Один клик хозяина — польза для троих', 'Үй иесінің бір басуы — үш тарапқа пайда')}</h2></div>
  <div class="lp-who">
    <article class="reveal">${figure('role-resident', { ratio: '4/3', cls: 'lp-role-fig', sizes: '(max-width: 900px) 100vw, 360px' })}<header><span>C</span><h3>${L('Жителям', 'Тұрғындарға')}</h3><em>${L('бесплатно', 'тегін')}</em></header><ul><li>${L('3D-крыша, солнце, ветер и экономика на 25 лет', 'өз шатырыңыздың есебі және 3D редактор')}</li><li>${L('встроенный каталог СЭС, АКБ и тепловых насосов', 'кіріктірілген жабдықтар каталогы')}</li><li>${L('план мер и PDF-отчёт с QR-кодом', 'шаралар жоспары және QR-коды бар PDF есеп')}</li></ul></article>
    <article class="reveal">${figure('role-installer', { ratio: '4/3', cls: 'lp-role-fig', sizes: '(max-width: 900px) 100vw, 360px' })}<header><span>B</span><h3>${L('Монтажникам', 'Монтажшыларға')}</h3><em>${L('платят за заявку', 'өтінім үшін төлейді')}</em></header><ul><li>${L('готовые заявки: площадь, кВт, координаты и смета', 'дайын өтінімдер: аудан, кВт, координаттар')}</li><li>${L('раскладка панелей из 3D-редактора', 'редактордағы панель орналасуы')}</li><li>${L('кабинет подрядчика и статусы для жителя', 'тұрғынға арналған мәртебелер')}</li></ul></article>
    <article class="reveal">${figure('role-akimat', { ratio: '4/3', cls: 'lp-role-fig', sizes: '(max-width: 900px) 100vw, 360px' })}<header><span>G</span><h3>${L('Акимату', 'Әкімдікке')}</h3><em>${L('пилот / лицензия', 'пилот / лицензия')}</em></header><ul><li>${L('потенциал крыш района, города и любого квартала', 'аудан мен қала әлеуетінің жылу картасы')}</li><li>${L('симулятор бюджета пилота и снижения смога', 'пилот бюджетінің симуляторы')}</li><li>${L('агрегаты и CSV без персональных данных', 'жеке деректерсіз агрегаттар')}</li></ul></article>
  </div>
</div></section>

<section class="lp-sec lp-alt" id="about"><div class="wrap lp-about">
  <div>
    <span class="eyebrow">${L('О проекте', 'Жоба туралы')}</span>
    <h2>${L('Күн-шатыр — «солнечная крыша»', 'Күн-шатыр — «күн шатыры»')}</h2>
    <p class="lp-lead">${L('Шанырак — купол юрты, через который в дом входит свет. Проект команды QCS Tigers для Órleu Hack 2026, кейс «Экология: воздух, вода, отходы, энергия».', 'Шаңырақ — үйге жарық кіретін киіз үйдің күмбезі. QCS Tigers командасының Órleu Hack 2026 жобасы.')}</p>
    <ul class="facts">
      <li><b>${L('Почему не ChatGPT', 'Неге ChatGPT емес')}:</b> ${L('он не знает вашу крышу, тень соседа, выработку в вашей точке и сегодняшний тариф, не нарисует панели в 3D и не даст акимату карту города. У нас цифры считают проверенные формулы, а ИИ управляет расчётом и объясняет план.', 'ол сіздің шатырыңызды, нүктеңіздегі өндірісті және бүгінгі тарифті білмейді.')}</li>
      <li><b>${L('Данные', 'Деректер')}:</b> PVGIS v5.2 (JRC), Microsoft Building Footprints, OpenStreetMap/OpenFreeMap, Open-Meteo ERA5 & Forecast, ${L('тарифы РЭК 2026', '2026 тарифтері')}.</li>
      <li><b>${L('Честно и открыто', 'Адал және ашық')}:</b> ${L('все формулы описаны в разделе «Справка», а рыночные цены помечены как «оценка» и редактируются.', 'барлық формулалар «Анықтама» бөлімінде ашық жазылған.')}</li>
      <li><b>${L('Приватность и роли', 'Құпиялылық')}:</b> ${L('сервер ролей защищает контакты до взятия заявки подрядчиком, акимат видит только обезличенные сводки; без сервера работает локальный демо-режим.', 'жеке деректер қорғалған, әкімдік тек агрегаттарды көреді.')}</li>
    </ul>
  </div>
  ${figure('app-akimat', { ratio: '725/600', cls: 'lp-shot' })}
</div></section>

<section class="lp-cta"><div class="wrap lp-cta-g">
  <div class="lp-cta-mark">${shanyrak(220)}</div>
  <div><h2>${L('Проверьте свой дом прямо сейчас', 'Үйіңізді дәл қазір тексеріңіз')}</h2><p>${L('Без регистрации. Астана, Алматы, Шымкент, Караганда, Костанай, Усть-Каменогорск.', 'Тіркелусіз. Астана, Алматы, Шымкент, Қарағанды, Қостанай, Өскемен.')}</p></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap">
    <a class="btn sun lg" href="#/map">${t('cta')} ${ic('arrow-right')}</a>
    <a class="btn lg" href="#/shop">${ic('shopping-bag')} ${L('Каталог', 'Каталог')}</a>
  </div>
</div></section>
<footer><div class="wrap lp-foot"><span class="lp-foot-logo">${shanyrak(22)} Күн-шатыр</span><span>QCS Tigers · Órleu Hack 2026</span><span>${L('Данные', 'Деректер')}: © OpenStreetMap contributors, OpenFreeMap, Microsoft Building Footprints (ODbL), PVGIS © European Commission JRC, Open-Meteo (CC BY 4.0). <a href="#/help">${L('Справка и формулы', 'Анықтама')}</a> · <a href="/CREDITS.md" target="_blank">${L('Фото и иллюстрации — авторы', 'Фото және иллюстрациялар — авторлар')}</a>.</span></div></footer>`;
}

/** Анимации лендинга: счётчики и появление блоков при прокрутке. */
export function landingMount(): void {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement; el.classList.add('in'); io.unobserve(el);
      el.querySelectorAll<HTMLElement>('[data-count]').forEach((b) => {
        const v = +b.dataset.count!, d = +(b.dataset.d || 0); if (reduce) return;
        const t0 = performance.now(), dur = 1400;
        const step = (now: number) => { const k = Math.min(1, (now - t0) / dur), e3 = 1 - (1 - k) ** 3; b.textContent = fmt(v * e3, d); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      });
    }
  }, { threshold: 0.2 });
  document.querySelectorAll('#page .reveal').forEach((el) => io.observe(el));
}
