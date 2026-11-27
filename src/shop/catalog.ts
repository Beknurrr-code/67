// v5.3: Встроенный магазин и каталог оборудования («Күн-шатыр Маркет»).
// Все цены — ориентировочные розничные по рынку РК 2026 г., помечены [оценка], точная смета — у монтажника.

export type ShopCategory = 'kit' | 'panel' | 'inverter' | 'battery' | 'heating' | 'wind';

export interface CatalogItem {
  id: string;
  cat: ShopCategory;
  brand: string;
  title: string;
  subtitle: string;
  priceTg: number;
  unit: 'комплект' | 'шт.';
  kw?: number; // электрическая или тепловая мощность, кВт
  panelW?: number; // для модулей и СЭС-комплектов, Вт
  panelsCount?: number; // для готовых комплектов
  capKwh?: number; // ёмкость АКБ, кВт·ч
  warrantyYears: number;
  specs: string[];
  tags: string[];
  estimate: true;
}

export const SHOP_CATEGORIES: { id: ShopCategory | 'all'; label: string; labelKk: string }[] = [
  { id: 'all', label: 'Все позиции', labelKk: 'Барлығы' },
  { id: 'kit', label: 'Готовые СЭС «под ключ»', labelKk: 'Дайын КЭС жиынтығы' },
  { id: 'panel', label: 'Солнечные панели', labelKk: 'Күн панельдері' },
  { id: 'inverter', label: 'Инверторы', labelKk: 'Инверторлар' },
  { id: 'battery', label: 'Аккумуляторы LiFePO₄', labelKk: 'LiFePO₄ батареялар' },
  { id: 'heating', label: 'Тепловые насосы и утепление', labelKk: 'Жылу сорғылары' },
  { id: 'wind', label: 'Ветрогенераторы', labelKk: 'Жел генераторлары' },
];

export const CATALOG: CatalogItem[] = [
  // Готовые комплекты под ключ
  {
    id: 'kit-econ-3k',
    cat: 'kit',
    brand: 'Longi + Growatt',
    title: 'СЭС «Эконом 3,3 кВт» сетевая под ключ',
    subtitle: '6 панелей по 550 Вт + сетевой инвертор + крепёж и монтаж',
    priceTg: 1_250_000,
    unit: 'комплект',
    kw: 3.3,
    panelW: 550,
    panelsCount: 6,
    warrantyYears: 12,
    specs: ['6 × Longi Hi-MO 6 550 Вт (монокристалл)', 'Сетевой инвертор Growatt MIN 3300TL-X', 'Алюминиевый профиль, защита DC/AC, монтаж', 'Требует ≥ 16 м² чистой крыши'],
    tags: ['хит для старта', 'нетто-потребитель'],
    estimate: true,
  },
  {
    id: 'kit-opt-5k',
    cat: 'kit',
    brand: 'Longi + Huawei',
    title: 'СЭС «Оптимум 4,95 кВт» сетевая под ключ',
    subtitle: '9 панелей по 550 Вт + инвертор Huawei SUN2000 + монтаж',
    priceTg: 1_881_000,
    unit: 'комплект',
    kw: 4.95,
    panelW: 550,
    panelsCount: 9,
    warrantyYears: 12,
    specs: ['9 × Longi Hi-MO 6 550 Вт (КПД 21,3%)', 'Сетевой инвертор Huawei SUN2000-5KTL-M1', 'Крепёж на скатную/плоскую крышу + пусконаладка', 'Эталонный пакет (~380 тыс. ₸/кВт)'],
    tags: ['выбор большинства', 'оптимум для дома 120–180 м²'],
    estimate: true,
  },
  {
    id: 'kit-hybrid-6k',
    cat: 'kit',
    brand: 'JinkoSolar + Deye',
    title: 'Гибрид «Анти-блэкаут 5,85 кВт + 5,1 кВт·ч АКБ»',
    subtitle: '10 панелей N-type 585 Вт + гибрид Deye 6 кВт + LiFePO₄ резерв',
    priceTg: 3_190_000,
    unit: 'комплект',
    kw: 5.85,
    panelW: 585,
    panelsCount: 10,
    capKwh: 5.12,
    warrantyYears: 10,
    specs: ['10 × Jinko Tiger Neo N-type 585 Вт', 'Гибридный инвертор Deye SUN-6K (переключение 4 мс)', 'АКБ Deye SE-G5.1 Pro LiFePO₄ (6000 циклов, ~8 ч резерва котла)', 'Работает даже при отключении городской сети'],
    tags: ['резерв зимой', 'для частного сектора'],
    estimate: true,
  },
  {
    id: 'kit-max-11k',
    cat: 'kit',
    brand: 'JinkoSolar + Huawei',
    title: 'СЭС «Максимум 11,0 кВт» трёхфазная под ключ',
    subtitle: '20 панелей по 550 Вт под большой дом или тепловой насос',
    priceTg: 3_960_000,
    unit: 'комплект',
    kw: 11.0,
    panelW: 550,
    panelsCount: 20,
    warrantyYears: 12,
    specs: ['20 × 550 Вт Tier-1 (до 15 МВт·ч/год на юге)', 'Трёхфазный Huawei SUN2000-10KTL-M1 (380 В)', 'Продажа летних излишков РЭК по нетто-договору', 'Идеально в паре с тепловым насосом или электромобилем'],
    tags: ['380 В', 'под тепловой насос'],
    estimate: true,
  },

  // Панели поштучно
  {
    id: 'pnl-longi-550',
    cat: 'panel',
    brand: 'Longi Solar',
    title: 'Longi Hi-MO 6 Explorer 550 Вт',
    subtitle: 'Монокристалл HPBC, 2278×1134 мм, КПД 21,3%',
    priceTg: 74_000,
    unit: 'шт.',
    kw: 0.55,
    panelW: 550,
    warrantyYears: 25,
    specs: ['Мощность 550 Вт, технология HPBC без шин спереди', 'Снеговая нагрузка до 5400 Па (подходит для Астаны)', 'Деградация ≤ 0,4%/год, гарантия выработки 25 лет'],
    tags: ['стандарт 550 Вт', 'морозостойкая −40 °C'],
    estimate: true,
  },
  {
    id: 'pnl-jinko-585',
    cat: 'panel',
    brand: 'JinkoSolar',
    title: 'Jinko Tiger Neo N-Type 585 Вт Bifacial',
    subtitle: 'Двусторонняя N-type TOPCon, высокий сбор от снега зимой',
    priceTg: 82_000,
    unit: 'шт.',
    kw: 0.585,
    panelW: 585,
    warrantyYears: 30,
    specs: ['Мощность 585 Вт + до 10–15% прироста от отражения снега', 'КПД 22,65%, стекло-стекло (Dual Glass)', 'Гарантия линейной мощности 30 лет'],
    tags: ['двусторонняя', 'зима + снег'],
    estimate: true,
  },
  {
    id: 'pnl-trina-500',
    cat: 'panel',
    brand: 'Trina Solar',
    title: 'Trina Vertex S+ 500 Вт компактная',
    subtitle: 'Уменьшенный габарит 1961×1134 мм для сложных скатных крыш',
    priceTg: 69_000,
    unit: 'шт.',
    kw: 0.5,
    panelW: 500,
    warrantyYears: 25,
    specs: ['Удобно обходить мансардные окна и дымоходы', 'Двойное закалённое стекло, вес 21 кг', 'КПД 22,5%'],
    tags: ['компактная', 'для сложных крыш'],
    estimate: true,
  },

  // Инверторы
  {
    id: 'inv-huawei-5k',
    cat: 'inverter',
    brand: 'Huawei',
    title: 'Huawei SUN2000-5KTL-M1 (сетевой, 5 кВт)',
    subtitle: '2 MPPT-трекера под разные скаты крыши, защита от дуги AFCI',
    priceTg: 520_000,
    unit: 'шт.',
    kw: 5,
    warrantyYears: 10,
    specs: ['КПД 98,4%, 2 независимых входа MPPT', 'Тихий (без вентиляторов, IP65 от −25 до +60 °C)', 'Мониторинг в приложении FusionSolar'],
    tags: ['тихий', '2 ската'],
    estimate: true,
  },
  {
    id: 'inv-deye-8k',
    cat: 'inverter',
    brand: 'Deye',
    title: 'Deye SUN-8K-SG04LP3-EU (гибридный, 8 кВт, 3 фазы)',
    subtitle: 'Поддержка сети, АКБ 48 В и бензогенератора одновременно',
    priceTg: 960_000,
    unit: 'шт.',
    kw: 8,
    warrantyYears: 5,
    specs: ['Бесшовный переход на резерв за 4 мс (котёл не гаснет)', 'Несимметричная нагрузка по фазам 380 В', 'Цветной сенсорный экран, Wi-Fi логгер'],
    tags: ['гибрид №1 в РК', '3 фазы'],
    estimate: true,
  },

  // Аккумуляторы
  {
    id: 'bat-deye-5',
    cat: 'battery',
    brand: 'Deye',
    title: 'Deye SE-G5.1 Pro-B (LiFePO₄, 5,12 кВт·ч)',
    subtitle: 'Безопасная литий-железо-фосфатная батарея, ≥6000 циклов',
    priceTg: 740_000,
    unit: 'шт.',
    capKwh: 5.12,
    warrantyYears: 10,
    specs: ['Полезная ёмкость 4,6 кВт·ч (90% DoD) ≈ 7–8 ч работы котла и света', 'Встроенная BMS, масштабируется до 64 модулей', 'Не горит, срок службы 12–15 лет'],
    tags: ['LiFePO₄', 'резерв для котла'],
    estimate: true,
  },
  {
    id: 'bat-wall-10',
    cat: 'battery',
    brand: 'Pylontech / Deye',
    title: 'Настенный блок LiFePO₄ 10,24 кВт·ч (48 В)',
    subtitle: 'Полный вечер и ночь частного дома от дневного солнца',
    priceTg: 1_390_000,
    unit: 'шт.',
    capKwh: 10.24,
    warrantyYears: 10,
    specs: ['Полезная ёмкость 9,2 кВт·ч ≈ 15 ч базовой нагрузки дома', 'Настенный монтаж в тёплой котельной/прихожей', 'Более 6000 циклов при 80% остаточной ёмкости'],
    tags: ['полная ночь', '10 кВт·ч'],
    estimate: true,
  },

  // Отопление и утепление
  {
    id: 'hp-arctic-12',
    cat: 'heating',
    brand: 'Cooper&Hunter / Gree',
    title: 'Тепловой насос воздух–вода Arctic 12 кВт (до −25 °C)',
    subtitle: 'Инверторный EVI-компрессор с монтажом в систему батарей/тёплого пола',
    priceTg: 3_850_000,
    unit: 'комплект',
    kw: 12,
    warrantyYears: 3,
    specs: ['Работает на обогрев до −25 °C (в пиковые −35 °C помогает ТЭН/газ)', 'Сезонный COP ≈ 2,4–2,8: в 2,5 раза экономичнее электрокотла', 'Ноль угля, золы и дыма во дворе'],
    tags: ['без угля и дыма', 'до −25 °C'],
    estimate: true,
  },
  {
    id: 'insul-pack-120',
    cat: 'heating',
    brand: 'ТехноНИКОЛЬ / Knauf',
    title: 'Тёплый контур: утепление перекрытия чердака и фасада (дом ~120 м²)',
    subtitle: 'Базальтовая вата 150–200 мм + паро/ветрозащита (снижает расход тепла на ~25%)',
    priceTg: 1_450_000,
    unit: 'комплект',
    warrantyYears: 15,
    specs: ['Снижает расход угля или электричества на ≈20–30%', 'Самая быстрая окупаемость перед покупкой насоса или котла', 'Негорючая каменная вата НГ'],
    tags: ['шаг №1', 'меньше теплопотерь'],
    estimate: true,
  },

  // Ветрогенераторы
  {
    id: 'wind-3kw-kit',
    cat: 'wind',
    brand: 'Breeze-KZ',
    title: 'Бытовой ветрогенератор 3 кВт (ротор 4,5 м, мачта 18 м)',
    subtitle: 'Только для открытых участков без плотной застройки вокруг',
    priceTg: 4_000_000,
    unit: 'комплект',
    kw: 3,
    warrantyYears: 3,
    specs: ['Старт от 3 м/с, номинал на 11 м/с, мачта на растяжках 18 м', 'Честное предупреждение: в плотном частном секторе окупается хуже СЭС', 'Подходит как зимнее дополнение к солнцу на окраине/даче'],
    tags: ['нужен простор 150 м', 'гибрид с СЭС'],
    estimate: true,
  },
];

export interface CartLine { id: string; qty: number }

const CART_KEY = 'ks-shop-cart';

export function readCart(): CartLine[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x.id === 'string' && CATALOG.some((c) => c.id === x.id) && x.qty > 0)
      .map((x) => ({ id: x.id, qty: Math.min(99, Math.round(x.qty)) }));
  } catch {
    return [];
  }
}

export function writeCart(lines: CartLine[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CART_KEY, JSON.stringify(lines.filter((x) => x.qty > 0)));
  } catch { /* */ }
}

export function addToCart(id: string, delta = 1): CartLine[] {
  const cur = readCart();
  const idx = cur.findIndex((x) => x.id === id);
  if (idx >= 0) {
    cur[idx].qty += delta;
    if (cur[idx].qty <= 0) cur.splice(idx, 1);
  } else if (delta > 0 && CATALOG.some((c) => c.id === id)) {
    cur.push({ id, qty: delta });
  }
  writeCart(cur);
  return cur;
}

export function clearCart(): void {
  writeCart([]);
}

export function cartSummary(lines: CartLine[]): { items: (CatalogItem & { qty: number; lineTg: number })[]; totalTg: number; totalSolarKw: number; totalBatteryKwh: number; noteText: string } {
  const items = lines
    .map((l) => {
      const it = CATALOG.find((c) => c.id === l.id);
      return it ? { ...it, qty: l.qty, lineTg: it.priceTg * l.qty } : null;
    })
    .filter((x): x is CatalogItem & { qty: number; lineTg: number } => Boolean(x));
  const totalTg = items.reduce((s, x) => s + x.lineTg, 0);
  const totalSolarKw = +items
    .filter((x) => x.cat === 'kit' || x.cat === 'panel')
    .reduce((s, x) => s + (x.kw || 0) * x.qty, 0)
    .toFixed(2);
  const totalBatteryKwh = +items
    .reduce((s, x) => s + (x.capKwh || 0) * x.qty, 0)
    .toFixed(2);
  const noteText = items.length
    ? `Выбрано в каталоге (${totalTg.toLocaleString('ru-RU')} ₸, оценка): ` + items.map((x) => `${x.title} ×${x.qty}`).join('; ')
    : '';
  return { items, totalTg, totalSolarKw, totalBatteryKwh, noteText };
}

/** Автоподбор подходящих позиций из каталога под конкретный дом и бюджет. */
export function recommendForHouse(opts: {
  maxPanels: number;
  panels: number;
  hasCoal: boolean;
  budgetTg?: number;
  wantBattery?: boolean;
}): { kit: CatalogItem; extras: CatalogItem[]; fitNote: string } {
  const maxP = Math.max(1, opts.maxPanels || 9);
  const targetP = Math.min(maxP, Math.max(1, opts.panels || 9));
  const kits = CATALOG.filter((c) => c.cat === 'kit' && (c.panelsCount ?? 0) <= maxP);
  let kit =
    (opts.wantBattery ? kits.find((k) => k.id === 'kit-hybrid-6k') : undefined) ||
    kits
      .filter((k) => !opts.budgetTg || k.priceTg <= opts.budgetTg)
      .sort((a, b) => Math.abs((a.panelsCount || 9) - targetP) - Math.abs((b.panelsCount || 9) - targetP))[0] ||
    kits[0] ||
    CATALOG[0];

  const extras: CatalogItem[] = [];
  if (opts.wantBattery && !kit.capKwh) {
    const bat = CATALOG.find((c) => c.id === 'bat-deye-5');
    if (bat) extras.push(bat);
  }
  if (opts.hasCoal) {
    const ins = CATALOG.find((c) => c.id === 'insul-pack-120');
    if (ins) extras.push(ins);
  }
  const fitNote =
    (kit.panelsCount || 0) <= maxP
      ? `Влезает на вашу крышу (${kit.panelsCount} из ${maxP} мест под панели)`
      : `Крыша вмещает до ${maxP} панелей — подберём штучный комплект`;
  return { kit, extras, fitNote };
}
