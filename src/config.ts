// Все допущения расчёта. Каждое значение — с источником или пометкой «оценка».
// Значения редактируются в UI (вкладка «Допущения») и хранятся в localStorage.

export type CityId = 'almaty' | 'astana' | 'karaganda' | 'shymkent' | 'kostanay' | 'ust-kamenogorsk';
export const CITY_IDS: CityId[] = ['astana', 'almaty', 'karaganda', 'shymkent', 'kostanay', 'ust-kamenogorsk'];

export interface Source { label: string; url?: string; estimate?: boolean }

export interface Assumption {
  key: string;
  label: string;
  unit: string;
  value: number;
  source: Source;
}

export const CITIES: Record<CityId, { name: string; nameKk: string; center: [number, number]; zoom: number; precipMm: number }> = {
  // center: [lon, lat] — частный сектор
  astana: { name: 'Астана', nameKk: 'Астана', center: [71.4425, 51.1745], zoom: 17.6, precipMm: 406 },
  almaty: { name: 'Алматы', nameKk: 'Алматы', center: [76.9610, 43.2795], zoom: 17.6, precipMm: 662 },
  // v4: новые города — центр = частный район из DISTRICTS; осадки — Open-Meteo ERA5, среднее 2015–2024 в центре района
  karaganda: { name: 'Караганда', nameKk: 'Қарағанды', center: [73.2100, 49.9680], zoom: 17.0, precipMm: 417 },
  shymkent: { name: 'Шымкент', nameKk: 'Шымкент', center: [69.6440, 42.3800], zoom: 17.0, precipMm: 657 },
  kostanay: { name: 'Костанай', nameKk: 'Қостанай', center: [63.6300, 53.1993], zoom: 17.0, precipMm: 432 },
  'ust-kamenogorsk': { name: 'Усть-Каменогорск', nameKk: 'Өскемен', center: [82.5240, 49.9440], zoom: 17.0, precipMm: 561 },
};

export const PRECIP_SOURCE: Source = {
  label: 'Open-Meteo Historical (ERA5), среднее 2015–2024: Алматы 662 мм, Астана 406 мм, Караганда 417, Шымкент 657, Костанай 432, Усть-Каменогорск 561 мм — реанализ, не метеостанция',
  url: 'https://open-meteo.com/en/docs/historical-weather-api',
};

const tariffSrc: Record<CityId, Source> = {
  almaty: { label: 'Алматы: базовый бытовой тариф 37,92 ₸/кВт·ч с НДС с 12.09.2026 (ЭнергоСбыт АЖК)', url: 'https://www.esalmaty.kz/ru/home-tariffs' },
  astana: { label: 'Астана: среднеотпускной тариф для физлиц 31,19 ₸/кВт·ч с НДС с 15.10.2026 (Астана-РЭК)', url: 'https://astrec.kz/abonentam/tarify-dlia-fizicheskih-lits' },
  karaganda: { label: 'Караганда: 27,71 ₸/кВт·ч с НДС — 2-й уровень для быта без электроплиты (ТОО «Қарағанды Жарық»; сверено с zhkh24.kz на 17.08.2026). Другая методика, чем «среднеотпускной» в Астане', url: 'https://www.k-zharyk.kz/ru/node/329' },
  shymkent: { label: 'Шымкент: 29,88 ₸/кВт·ч с НДС — 2-й уровень (25,76 без НДС, ТОО «Оңтүстік Жарық Транзит» с 01.09.2025; zhkh24.kz на 17.08.2026)', url: 'https://zhkh24.kz/ru/articles/skolko-stoit-svet-v-raznyh-regionah-kazahstana-tarify-dlya-naseleniya-v-2026-godu' },
  kostanay: { label: 'Костанай: 41,99 ₸/кВт·ч с НДС — 2-й уровень без электроплиты (zhkh24.kz по данным поставщика, 17.08.2026; вторичный источник — сверьте с квитанцией)', url: 'https://zhkh24.kz/ru/articles/skolko-stoit-svet-v-raznyh-regionah-kazahstana-tarify-dlya-naseleniya-v-2026-godu' },
  'ust-kamenogorsk': { label: 'Усть-Каменогорск: 24,29 ₸/кВт·ч с НДС — 2-й уровень без электроплиты (АО «ОЭСК»; zhkh24.kz, 17.08.2026; вторичный источник)', url: 'https://zhkh24.kz/ru/articles/skolko-stoit-svet-v-raznyh-regionah-kazahstana-tarify-dlya-naseleniya-v-2026-godu' },
};
export const TARIFF: Record<CityId, number> = { almaty: 37.92, astana: 31.19, karaganda: 27.71, shymkent: 29.88, kostanay: 41.99, 'ust-kamenogorsk': 24.29 };

export function defaultAssumptions(city: CityId): Assumption[] {
  const tariff = TARIFF[city];
  return [
    { key: 'tariff', label: 'Тариф на электричество', unit: '₸/кВт·ч', value: tariff, source: tariffSrc[city] },
    { key: 'buyback', label: 'Цена выкупа излишков сетью', unit: '₸/кВт·ч', value: tariff,
      source: { label: 'Закон: выкуп излишков у нетто-потребителя «по среднему тарифу в регионе» (вице-министр энергетики, Kazinform 25.06.2025). Точный порядок расчёта не проверен — оценка = средний тариф', url: 'https://www.inform.kz/ru/kazahstantsi-mogut-zarabotat-na-solnechnoy-energii-9e24a0', estimate: true } },
    { key: 'pricePerKw', label: 'Цена станции под ключ', unit: '₸/кВт', value: 380000,
      source: { label: 'Оценка по рынку 2026: от 215–270 тыс. ₸/кВт (KazSolarEnergy, One Solar) до ~630 тыс. (solnechnye-panely.kz); Nurkuat: «среднерыночно ~380–450 тыс. ₸/кВт». Берём 380 тыс. — ОЦЕНКА, точная цена только по смете', url: 'http://nurkuat.kz/', estimate: true } },
    { key: 'panelW', label: 'Мощность одной панели', unit: 'Вт', value: 550,
      source: { label: 'Модули 550 Вт продаются в РК по 70–80 тыс. ₸ (Satu.kz: Risen от 71 000, AES 80 000); пакеты монтажников на 550–650 Вт', url: 'https://satu.kz/p116042527-solnechnye-paneli-risen.html' } },
    { key: 'panelLen', label: 'Длина панели', unit: 'м', value: 2.28, source: { label: 'Типовой габарит модуля 550 Вт (2278×1134 мм) — оценка по даташитам', estimate: true } },
    { key: 'panelWid', label: 'Ширина панели', unit: 'м', value: 1.13, source: { label: 'Типовой габарит модуля 550 Вт — оценка', estimate: true } },
    { key: 'setback', label: 'Отступ от края крыши', unit: 'м', value: 0.6, source: { label: 'Оценка (технический проход/ветровая зона)', estimate: true } },
    { key: 'rowPitch', label: 'Шаг рядов на плоской крыше (×длина панели)', unit: '×', value: 1.7, source: { label: 'Оценка: чтобы ряды на стойках 30° не затеняли друг друга зимой', estimate: true } },
    { key: 'monthlyUse', label: 'Потребление дома', unit: 'кВт·ч/мес', value: 300, source: { label: 'Оценка: «семья из 3 человек — 211 кВт·ч/мес» (Караван) для квартиры; частный дом больше. Впишите из квитанции', url: 'https://www.caravan.kz/society/naskolko-vyrastet-kommunalka-v-almaty-posle-novyh-tarifov/', estimate: true } },
    { key: 'gridCo2', label: 'Выбросы сети', unit: 'кг CO₂/кВт·ч', value: 0.805, source: { label: 'Ember 2025 (через OWID), средняя сеть Казахстана 805 г CO₂e/кВт·ч, жизненный цикл. Методика EIB даёт 0,53–0,70', url: 'https://ourworldindata.org/grapher/carbon-intensity-electricity' } },
    { key: 'coalTons', label: 'Уголь за сезон', unit: 'т', value: 7, source: { label: 'Дом ~100 м²: 4–7 т при хорошем утеплении, 8–11 т при плохом (teploenergo.kz). Берём 7 — оценка', url: 'https://teploenergo.kz/2026/05/07/rashod-uglya-na-otoplenie/', estimate: true } },
    { key: 'coalPrice', label: 'Цена угля', unit: '₸/т', value: 24000, source: { label: 'Уголь: ~20 тыс. ₸/т (Алматы, дек. 2025, energyprom.kz), поставщики 2026 — 23–24 тыс. (tasyma.kz), область 24–27 тыс. (airpress.kz). Берём 24 тыс.', url: 'https://airpress.kz/economics/almatinskaya-oblast-ugol-podorozhal-5-tysyach/' } },
    { key: 'coalGJ', label: 'Теплота сгорания угля', unit: 'ГДж/т', value: 18.5, source: { label: 'Каражыра марки Д: 18,5 МДж/кг (карточка продавца tasyma.kz)', url: 'https://tasyma.kz/p125138919-ugol-karazhyra.html' } },
    { key: 'coalCo2', label: 'CO₂ от угля', unit: 'т CO₂/т', value: 1.75, source: { label: 'IPCC 2006: 94,6 кг CO₂/ГДж (битуминозный уголь) × 18,5 ГДж/т ≈ 1,75', url: 'https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_2_Ch2_Stationary_Combustion.pdf' } },
    { key: 'stoveEff', label: 'КПД печи/котла на угле', unit: 'доля', value: 0.6, source: { label: 'Оценка для бытовой печи', estimate: true } },
    { key: 'insulSave', label: 'Экономия от утепления', unit: 'доля', value: 0.25, source: { label: 'Оценка (крыша+стены, зависит от дома)', estimate: true } },
    { key: 'insulCost', label: 'Стоимость утепления', unit: '₸', value: 1500000, source: { label: 'Оценка — нужна смета', estimate: true } },
    { key: 'hpCop', label: 'COP теплового насоса (сезонный)', unit: '', value: 2.5, source: { label: 'Оценка для холодного климата (воздух-вода)', estimate: true } },
    { key: 'hpCost', label: 'Стоимость теплового насоса с монтажом', unit: '₸', value: 4000000, source: { label: 'Оценка — нужна смета', estimate: true } },
    { key: 'runoff', label: 'Коэффициент сбора с крыши', unit: 'доля', value: 0.8, source: { label: 'Оценка (типично 0,75–0,9 для металлической кровли)', estimate: true } },
    { key: 'pvLoss', label: 'Потери системы (PVGIS)', unit: '%', value: 14, source: { label: 'Значение по умолчанию PVGIS', url: 'https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/getting-started-pvgis/pvgis-user-manual_en' } },
  ];
}

export const LEGAL_MAX_KW = 200; // https://www.inform.kz/ru/kazahstantsi-mogut-zarabotat-na-solnechnoy-energii-9e24a0

export type A = Record<string, number>;
export const toMap = (list: Assumption[]): A => Object.fromEntries(list.map((a) => [a.key, a.value]));

// Реальные цифры для экрана «Акимат» (с источниками)
export const AKIMAT_FACTS: Record<CityId, { text: string; url: string }[]> = {
  astana: [
    { text: 'Акимат Астаны (23.11.2026): частных домов 22,3 тыс.; газ доступен 19,9 тыс.; подключено 14,4 тыс. → ≈5,5 тыс. могут подключиться, но не подключены, ≈2,4 тыс. без доступа (наша арифметика)', url: 'https://www.inform.kz/ru/smog-vneskolkih-rayonah-astani-zhiteli-zhaluyutsya-nazapah-gari-b898083b' },
    { text: 'Жалобы на смог: районы ул. Кенесары, ЖК «Кыпшак», «Астаналық базар»; главный источник — частные дома на угле', url: 'https://www.inform.kz/ru/smog-vneskolkih-rayonah-astani-zhiteli-zhaluyutsya-nazapah-gari-b898083b' },
    { text: 'Начало 2026: ≈73% частных домов Астаны (≈22,6 тыс. из ≈31 тыс.) отапливались печами на твёрдом топливе (ДЧС)', url: 'https://qazaq24.com/news/okolo-73-chastnyh-domov-v-astane-do-sih-por-otaplivayutsya-pechami-na-tvyordom-toplive-dchs-65325' },
  ],
  almaty: [
    { text: 'Кейс: 34% загрязнения воздуха Алматы — сжигание угля и биомассы, из них 16% — отопление частного сектора', url: '' },
    { text: 'Газификация частного сектора Алматы >99%, на твёрдом топливе — «более 3000 домов»; маслихат запретил уголь при наличии газа', url: 'https://informburo.kz/novosti/skolko-castnyx-domov-do-six-por-otaplivaiut-uglem-v-almaty' },
  ],
  // v4: по новым городам сверенных цифр акимата пока нет — показываем только расчёт по контурам
  karaganda: [], shymkent: [], kostanay: [], 'ust-kamenogorsk': [],
};
export const NET_METERING_FACT = { text: 'Субсидий на панели для физлиц нет; нетто-потребитель может ставить до 200 кВт и продавать излишки. Договоров: 103 (2024) → 172 (2025), 12,66 МВт', url: 'https://www.inform.kz/ru/solnechnie-paneli-dlyadoma-vkazahstane-skolko-mozhno-zarabotat-iestli-subsidii-83e5bfcf' };

// Районы частного сектора (v4): у каждого — своя вырезка Microsoft (ленивая загрузка) и bbox [запад, юг, восток, север].
// Частный сектор проверен по распределению площадей контуров (медиана 60–135 м²) и карте OSM — см. spec.md. Координаты — Nominatim, 26–27.11.2026.
export interface District { id: string; name: string; center: [number, number]; bbox: [number, number, number, number]; file: string; note?: string }
const D = (id: string, name: string, bbox: [number, number, number, number], file: string, note?: string, center?: [number, number]): District =>
  ({ id, name, bbox, file, note, center: center ?? [Math.round(((bbox[0] + bbox[2]) / 2) * 1e4) / 1e4, Math.round(((bbox[1] + bbox[3]) / 2) * 1e4) / 1e4] });
export const DISTRICTS: Record<CityId, District[]> = {
  astana: [
    D('kenesary', 'Старый город, ул. Кенесары', [71.430, 51.168, 71.455, 51.181], '/data/astana-footprints.geojson', 'пример', [71.4425, 51.1745]),
    D('prigorodny', 'Пригородный (р-н Есиль)', [71.419, 51.0375, 71.442, 51.0485], '/data/d/astana-prigorodny.geojson'),
    D('telmana', 'Тельмана (р-н Есиль)', [71.474, 51.0900, 71.497, 51.1007], '/data/d/astana-telmana.geojson'),
    D('michurino', 'Мичурино (р-н Сарайшык)', [71.629, 51.107, 71.657, 51.125], '/data/d/astana-michurino.geojson'),
  ],
  almaty: [
    D('north', 'Частный сектор (север города)', [76.950, 43.272, 76.972, 43.287], '/data/almaty-footprints.geojson', 'пример', [76.9610, 43.2795]),
    D('kalkaman', 'Калкаман / Шугыла (Наурызбайский р-н)', [76.795, 43.219, 76.813, 43.231], '/data/d/almaty-kalkaman.geojson'),
    D('shanyrak', 'Шанырак-1 (Алатауский р-н)', [76.853, 43.285, 76.870, 43.297], '/data/d/almaty-shanyrak.geojson'),
  ],
  karaganda: [D('sortirovka', 'Сортировка', [73.195, 49.960, 73.225, 49.976], '/data/d/karaganda-sortirovka.geojson')],
  shymkent: [D('kaitpas', 'Кайтпас (Каратауский р-н)', [69.632, 42.374, 69.656, 42.386], '/data/d/shymkent-kaitpas.geojson')],
  kostanay: [D('narimanovka', 'Наримановка', [63.619, 53.193, 63.641, 53.2056], '/data/d/kostanay-narimanovka.geojson')],
  'ust-kamenogorsk': [D('akhmirovo', 'Ахмирово', [82.508, 49.936, 82.540, 49.952], '/data/d/ust-kamenogorsk-akhmirovo.geojson')],
};
/** Длительность демо-тура, с — одна цифра для UI и спеки (замер в scripts/shots-v3.mjs). */
export const TOUR_SECONDS = 45;
/** Фиксированный дом-пример (id контура Microsoft в вырезке) — для «Показать пример дома», демо-тура и скриншотов: цифры повторяемы. */
type Ex = { id: number; note: string };
export const EXAMPLE_HOUSE: { astana: Ex; almaty: Ex } & Partial<Record<CityId, Ex>> = {
  astana: { id: 582, note: 'частный дом у ул. Тараз (Кенесары), контур 149 м²' },
  almaty: { id: 3002, note: 'частный дом у ул. Жетысуйская, контур 155 м²' },
};
/** Площадь скатов по площади в плане: план / cos(уклона). Уклон скатной крыши — оценка. */
export const PITCH_DEG = 30;
export const slopeArea = (planM2: number, pitchDeg = PITCH_DEG) => planM2 / Math.cos((pitchDeg * Math.PI) / 180);
/** Район по умолчанию для города (первый в списке). */
export const FOOTPRINTS = Object.fromEntries(CITY_IDS.map((c) => [c, { url: DISTRICTS[c][0].file, bbox: DISTRICTS[c][0].bbox }])) as Record<CityId, { url: string; bbox: [number, number, number, number] }>;

/** Цена природного газа для населения, ₸/м³ с НДС — для сравнения отопления в ассистенте. */
const GAS_AVG = { price: 40.78, src: 'Средняя по 13 ценовым зонам QazaqGaz Aimaq, август 2026 (Shyndyk.kz, 09.08.2026) — ОЦЕНКА для города, проверьте квитанцию', url: 'https://shyndyk.kz/ru/novosti-ru/society/ot-14-do-bolee-chem-60-tenge-skolko-kazahstantsy-platyat-za-gaz-v-2026-godu/', estimate: true };
export const GAS_PRICE: Record<string, { price: number; src: string; url?: string; estimate: boolean }> = {
  astana: { price: 43.09, src: 'Астана, QazaqGaz Aimaq: 43,09 ₸/м³ с НДС и транспортировкой с 01.03.2026 (bankchart.kz). С июля 2026 цены в РК повышались — оценка, проверьте квитанцию', url: 'https://bankchart.kz/spravochniki/indikatory_rynka/tarify_na_gas/116470', estimate: true },
  shymkent: { price: 60.07, src: 'Шымкент: 60,07 ₸/м³ с НДС, август 2026 (Shyndyk.kz по тарифам QazaqGaz Aimaq)', url: GAS_AVG.url, estimate: false },
};
export const gasPrice = (city: string) => GAS_PRICE[city] ?? GAS_AVG;
