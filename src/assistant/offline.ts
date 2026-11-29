// Офлайн-режим ассистента «без ИИ»: распознавание намерений по ключевым словам (ru/kk) + те же инструменты.
// Тексты собираются из результатов инструментов — чисел «от себя» здесь нет.
import { runTool, type AsstCtx, type Lang } from './tools';
import { NET_METERING_FACT } from '../config';

export interface ToolEvent { name: string; args: any; result: any }
export interface Reply { text: string; tools: ToolEvent[] }

const n0 = (x: number) => Math.round(x).toLocaleString('ru-RU');
const L = (lang: Lang, ru: string, kk: string) => (lang === 'kk' ? kk : ru);

export function detect(text: string): { intent: string; args: any } {
  const s = text.toLowerCase().replace(/ё/g, 'е');
  const num = s.match(/(\d{1,4})\s*(панел|панель|модул|шт)/);
  const why = /откуда|источник|почему так|на чем основ|дереккөз|қайдан|неге/.test(s);
  if (/заявк|монтажник|оформ|установщик|позвон|өтінім|орнатушы|шебер/.test(s)) return { intent: 'lead', args: {} };
  if (/гектар|(\d+(?:[.,]\d+)?)\s*га([^а-я]|$)|соток|сотк|участок|участк|земл|поле|ферм|теплиц|кх([^а-я]|$)|ветропарк|энергопарк|промбаз|склад|алқап|жер/.test(s)) {
    const ha = s.match(/(\d+(?:[.,]\d+)?)\s*(га|гектар)/);
    const sot = s.match(/(\d+(?:[.,]\d+)?)\s*(соток|сотк|сот)/);
    const areaHa = ha ? Number(ha[1].replace(',', '.')) : sot ? Number(sot[1].replace(',', '.')) / 100 : undefined;
    const kw = s.match(/\b(100|50|20|10|5)\s*квт/);
    const cnt = s.match(/(\d{1,2})\s*(ветряк|турбин|вэу)/);
    const net = /200\s*квт|нетто|склад|мсб/.test(s) ? 'net200' : undefined;
    return {
      intent: 'land',
      args: {
        ...(areaHa ? { areaHa } : {}),
        ...(kw ? { turbKw: Number(kw[1]) } : {}),
        ...(cnt ? { turbCount: Number(cnt[1]) } : {}),
        ...(net ? { regime: net } : {}),
      },
    };
  }
  if (/ветряк|ветер|ветроген|турбин|мачт|жел/.test(s)) {
    const kw = s.match(/\b(100|50|20|10|5|3|1)\s*квт/);
    const hm = s.match(/(\d{1,2})\s*м([^а-я]|$)/);
    const cnt = s.match(/(\d{1,2})\s*(шт|ветряк|турбин)/);
    const terr = /степ|поле|открыт|загород/.test(s) ? 'steppe' : /окраин/.test(s) ? 'suburb' : undefined;
    return {
      intent: 'wind',
      args: {
        ...(kw ? { ratedKw: Number(kw[1]) } : {}),
        ...(hm ? { hubM: Number(hm[1]) } : {}),
        ...(cnt ? { count: Number(cnt[1]) } : {}),
        ...(terr ? { terrain: terr } : {}),
      },
    };
  }
  if (/аккум|батаре|акб|lifepo|резерв|блэкаут|25\s*лет|lcoe|себестоим/.test(s)) {
    const cap = s.match(/(\d{1,2})\s*квт/);
    return { intent: 'battery25', args: cap ? { batteryKwh: Number(cap[1]) } : {} };
  }
  if (/каталог|магазин|маркет|комплект|оборудован|инвертор|longi|jinko|deye|huawei/.test(s)) {
    return { intent: 'catalog', args: { wantBattery: /гибрид|акб|аккум|батаре|резерв/.test(s) } };
  }
  if (/открой|включи|переключи|покажи экран/.test(s)) {
    if (/редактор|моя крыша/.test(s)) return { intent: 'action', args: { target: 'editor' } };
    if (/участок|поле|ферм|земл/.test(s)) return { intent: 'action', args: { target: 'land' } };
    if (/акимат/.test(s)) return { intent: 'action', args: { target: 'akimat' } };
    if (/справк|формул|методик/.test(s)) return { intent: 'action', args: { target: 'help' } };
    if (/скатн/.test(s)) return { intent: 'action', args: { target: 'roof_pitched' } };
    if (/плоск/.test(s)) return { intent: 'action', args: { target: 'roof_flat' } };
  }
  if (why || /^(какой|какая|каков)\s+(тариф|цена)/.test(s)) {
    const key = /газ/.test(s) ? 'gas' : /выкуп|продат|сату/.test(s) ? 'buyback' : /станц|под ключ|за квт|кВт/i.test(s) ? 'pricePerKw' : /угл|уголь|көмір/.test(s) && /цен|стоим|баға/.test(s) ? 'coalPrice' : /угл|уголь|көмір/.test(s) ? 'coalTons' : /насос|сорғы/.test(s) ? (/cop|коп/.test(s) ? 'hpCop' : 'hpCost') : /потреб|тұтын/.test(s) ? 'monthlyUse' : /co2|со2|выброс|шығарынд/.test(s) ? 'gridCo2' : /панел|панель/.test(s) ? 'panelW' : 'tariff';
    return { intent: 'assumption', args: { key } };
  }
  if (/угол|угл|уголь|газ|насос|отоплен|отопит|печ|көмір|жылу|сорғы|пеш/.test(s)) {
    const t = s.match(/(\d+(?:[.,]\d+)?)\s*(т(?![а-я])|тонн|тн)/);
    return { intent: 'heating', args: t ? { coalTons: Number(t[1].replace(',', '.')) } : {} };
  }
  if (num) return { intent: 'panels', args: { panels: Number(num[1]) } };
  if (/(^|[^а-я])эконом([^а-я]|$)|үнемді/.test(s)) return { intent: 'panels', args: { variant: 'econ' } };
  if (/оптимум|оңтайлы/.test(s)) return { intent: 'panels', args: { variant: 'opt' } };
  if (/максимум|вся крыша|всю крышу|ең көп|барлық шатыр/.test(s)) return { intent: 'panels', args: { variant: 'max' } };
  if (/тариф/.test(s)) return { intent: 'assumption', args: { key: 'tariff' } };
  if (/излиш|продать|продаж|нетто|субсид|200 квт|артығ|сату/.test(s)) return { intent: 'netmeter', args: {} };
  if (/зим|снег|облач|қыс|қар/.test(s)) return { intent: 'winter', args: {} };
  if (/pvgis|пвгис|откуда выработ/.test(s)) return { intent: 'pvgis', args: {} };
  if (/скольк|окуп|эконом|выработ|сэконом|выгод|стоит ли|қанша|өтел|үнем|пайда/.test(s)) return { intent: 'panels', args: {} };
  return { intent: 'help', args: {} };
}

export function fmtRecalc(r: any, lang: Lang): string {
  if (r.error) return noHouse(lang);
  const pb = r.paybackYears == null ? L(lang, 'не окупается', 'өтелмейді') : `${String(r.paybackYears).replace('.', ',')} ${L(lang, 'года', 'жыл')}`;
  return L(lang,
    `${r.variant ? r.variant + ': ' : ''}${r.panels} панелей = ${String(r.kwp).replace('.', ',')} кВт. Выработка ≈ ${n0(r.kwhYear)} кВт·ч/год, экономия ≈ ${n0(r.savingsTgYear)} ₸/год, цена станции ≈ ${n0(r.costTg)} ₸ (оценка), окупаемость ≈ ${pb}, минус ${String(r.co2TonsYear).replace('.', ',')} т CO₂/год. На эту крышу помещается до ${r.maxPanels} панелей.${r.clampedFrom ? ` (Вы просили ${r.clampedFrom} — столько не помещается.)` : ''}`,
    `${r.panels} панель = ${String(r.kwp).replace('.', ',')} кВт. Жылдық өндіріс ≈ ${n0(r.kwhYear)} кВт·сағ, үнемдеу ≈ ${n0(r.savingsTgYear)} ₸/жыл, станция бағасы ≈ ${n0(r.costTg)} ₸ (бағалау), өтелу ≈ ${pb}, CO₂ жылына ${String(r.co2TonsYear).replace('.', ',')} т азаяды. Бұл шатырға ${r.maxPanels} панельге дейін сыяды.${r.clampedFrom ? ` (${r.clampedFrom} панель сыймайды.)` : ''}`);
}
export function fmtHeating(r: any, lang: Lang): string {
  return L(lang,
    `Для того же тепла (≈${n0(r.usefulHeatKwh)} кВт·ч/год): уголь ≈ ${n0(r.coal.costTgYear)} ₸/год и ${String(r.coal.co2TonsYear).replace('.', ',')} т CO₂; газ ≈ ${n0(r.gas.costTgYear)} ₸/год (${String(r.gas.priceTgM3).replace('.', ',')} ₸/м³${r.gas.priceIsEstimate ? ', оценка' : ''}); тепловой насос ≈ ${n0(r.heatPump.costTgYear)} ₸/год за электричество (COP ${String(r.heatPump.cop).replace('.', ',')}, оценка). Дым во дворе — только у угля. Подключение газа и цена насоса (≈${n0(r.heatPump.equipmentTg)} ₸, оценка) — по смете.`,
    `Бірдей жылу үшін (≈${n0(r.usefulHeatKwh)} кВт·сағ/жыл): көмір ≈ ${n0(r.coal.costTgYear)} ₸/жыл және ${String(r.coal.co2TonsYear).replace('.', ',')} т CO₂; газ ≈ ${n0(r.gas.costTgYear)} ₸/жыл (${String(r.gas.priceTgM3).replace('.', ',')} ₸/м³${r.gas.priceIsEstimate ? ', бағалау' : ''}); жылу сорғысы ≈ ${n0(r.heatPump.costTgYear)} ₸/жыл электрге (COP ${String(r.heatPump.cop).replace('.', ',')}, бағалау). Аулада түтін — тек көмірден. Газ қосу мен сорғы бағасы (≈${n0(r.heatPump.equipmentTg)} ₸, бағалау) — смета бойынша.`);
}
export function fmtAssumption(r: any, lang: Lang): string {
  if (r.error) return L(lang, 'Такого допущения нет. Все допущения с источниками — во вкладке «Допущения».', 'Мұндай болжам жоқ. Барлық болжамдар дереккөздерімен — «Болжамдар» қойындысында.');
  return `${r.label}: ${String(r.value).replace('.', ',')} ${r.unit}${r.estimate ? L(lang, ' (оценка)', ' (бағалау)') : ''}. ${L(lang, 'Источник', 'Дереккөз')}: ${r.source}`;
}
export function fmtWind(r: any, lang: Lang): string {
  const cnt = r.count && r.count > 1 ? `${r.count} × ` : '';
  return L(lang,
    `Турбина ${cnt}${r.turbine} на мачте ${r.hubM} м (${r.city}, ${r.terrain === 'steppe' ? 'степь/поле' : r.terrain === 'suburb' ? 'окраина' : 'застройка'}): средний ветер на высоте мачты ≈ ${String(r.windAtHubMs).replace('.', ',')} м/с (${r.prevailingDir}), выработка ≈ ${n0(r.kwhYear)} кВт·ч/год (≈${n0(r.savingsTgYear)} ₸/год), цена под ключ ≈ ${n0(r.priceTgEstimate)} ₸ (оценка). ${r.verdictText} (${r.disclaimer})`,
    `Турбина ${cnt}${r.turbine}, діңгек ${r.hubM} м (${r.city}): өндіріс ≈ ${n0(r.kwhYear)} кВт·сағ/жыл (≈${n0(r.savingsTgYear)} ₸/жыл), бағасы ≈ ${n0(r.priceTgEstimate)} ₸ (бағалау). Бұл CFD емес, алдын ала бағалау.`);
}
export function fmtBattery25(r: any, lang: Lang): string {
  return L(lang,
    `За 25 лет станция ${String(r.kwp).replace('.', ',')} кВт выработает ≈ ${n0(r.totalKwh25y)} кВт·ч: себестоимость своего кВт·ч (LCOE) ≈ ${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸ против тарифа ${String(r.gridTariffTgPerKwh).replace('.', ',')} ₸/кВт·ч, чистая выгода без роста тарифа ≈ +${n0(r.netProfit25yFlatTg)} ₸ (с ростом 6%/год ≈ +${n0(r.netProfit25yIndexed6PctTg)} ₸, оценка). Аккумулятор LiFePO₄ ${r.batteryKwh} кВт·ч даст ≈ ${String(r.backupHoursAt600W).replace('.', ',')} ч резерва для котла и света (доплата ≈ ${n0(r.batteryCostTgEstimate)} ₸, оценка).`,
    `25 жылда станция ≈ ${n0(r.totalKwh25y)} кВт·сағ береді, өзіндік құны (LCOE) ≈ ${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸/кВт·сағ (бағалау). LiFePO₄ ${r.batteryKwh} кВт·сағ батареясы ≈ ${String(r.backupHoursAt600W).replace('.', ',')} сағат резерв береді.`);
}
export function fmtCatalog(r: any, lang: Lang): string {
  const ex = r.extras?.length ? ` + ${r.extras.map((x: any) => `${x.title} (${n0(x.priceTg)} ₸)`).join(', ')}` : '';
  return L(lang,
    `Подобрал комплект из нашего каталога: «${r.kit.title}» (${n0(r.kit.priceTg)} ₸)${ex}. Итого ориентир ≈ ${n0(r.totalBundleTgEstimate)} ₸ (оценка). ${r.fitNote}.`,
    `Каталогтан таңдалған жиынтық: «${r.kit.title}» (${n0(r.kit.priceTg)} ₸)${ex}. Жиыны ≈ ${n0(r.totalBundleTgEstimate)} ₸ (бағалау).`);
}
export function fmtLandPark(r: any, lang: Lang): string {
  const pb = r.paybackYears ? `${String(r.paybackYears).replace('.', ',')} лет` : '—';
  return L(lang,
    `Участок ${r.areaLabel} (${r.city}): наземная СЭС ${String(r.solarKwp).replace('.', ',')} кВт (${r.tablesUsed} столов, ${n0(r.panels)} модулей) + ВЭС ${r.turbCount} × ${r.windTurbine} (мачта ${r.hubM} м) = суммарно ${String(r.totalKw).replace('.', ',')} кВт. Годовая выработка ≈ ${n0(r.totalKwhYear)} кВт·ч (покрытие зимой ${r.winterCoveragePct}%, за год ${r.annualCoveragePct}%), экономия ≈ ${n0(r.savingsTgYear)} ₸/год, CAPEX ≈ ${n0(r.totalCapexTgEstimate)} ₸ (оценка), окупаемость ≈ ${pb}, LCOE ≈ ${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸/кВт·ч против тарифа ${String(r.tariffAppliedTg).replace('.', ',')} ₸, минус ${String(r.co2TonsYear).replace('.', ',')} т CO₂/год. (${r.disclaimer})`,
    `Учаске ${r.areaLabel} (${r.city}): жерүсті КЭС ${String(r.solarKwp).replace('.', ',')} кВт + ЖЭС ${String(r.windKw).replace('.', ',')} кВт = барлығы ${String(r.totalKw).replace('.', ',')} кВт. Жылдық өндіріс ≈ ${n0(r.totalKwhYear)} кВт·сағ, қысқы жабылу ${r.winterCoveragePct}%, өтелу ≈ ${pb}, LCOE ≈ ${String(r.lcoe25yTgPerKwh).replace('.', ',')} ₸/кВт·сағ (бағалау, CFD емес).`);
}
const noHouse = (lang: Lang) => L(lang, 'Сначала выберите дом: нажмите на крышу на карте или «Показать пример дома».', 'Алдымен үйді таңдаңыз: картадағы шатырды басыңыз немесе «Үй мысалын көрсету».');
export const leadText = (lang: Lang) => L(lang, 'Подготовил черновик заявки — проверьте, впишите контакты и отметьте согласие. Пока вы не нажмёте «Отправить», ничего не уйдёт.', 'Өтінім жобасы дайын — тексеріп, байланыс деректерін жазып, келісімді белгілеңіз. «Жіберу» баспайынша, ештеңе жіберілмейді.');

export function offlineReply(text: string, ctx: AsstCtx): Reply {
  const lang = ctx.lang; const { intent, args } = detect(text);
  const call = (name: string, a: any): ToolEvent => ({ name, args: a, result: runTool(name, a, ctx) });
  if (intent === 'panels') { const t = call('recalc_panels', args); return { text: fmtRecalc(t.result, lang), tools: t.result.error ? [] : [t] }; }
  if (intent === 'heating') { const t = call('compare_heating', args); return { text: fmtHeating(t.result, lang), tools: [t] }; }
  if (intent === 'wind') { const t = call('eval_wind', args); return { text: fmtWind(t.result, lang), tools: [t] }; }
  if (intent === 'land') { const t = call('eval_land_park', args); return { text: fmtLandPark(t.result, lang), tools: [t] }; }
  if (intent === 'battery25') { const t = call('calc_battery_25y', args); return { text: fmtBattery25(t.result, lang), tools: [t] }; }
  if (intent === 'catalog') { const t = call('recommend_catalog', args); return { text: fmtCatalog(t.result, lang), tools: [t] }; }
  if (intent === 'action') { const t = call('ui_action', args); return { text: L(lang, 'Переключил экран по вашему запросу.', 'Экран ауыстырылды.'), tools: [t] }; }
  if (intent === 'lead') { const t = call('create_lead_draft', {}); return t.result.error ? { text: noHouse(lang), tools: [] } : { text: leadText(lang), tools: [t] }; }
  if (intent === 'assumption') { const t = call('get_assumption', args); return { text: fmtAssumption(t.result, lang), tools: [t] }; }
  if (intent === 'netmeter') return { text: L(lang, `${NET_METERING_FACT.text}. Источник: ${NET_METERING_FACT.url}. Цена выкупа излишков в расчёте = средний тариф (оценка).`, `Жеке тұлғаларға панельге субсидия жоқ; нетто-тұтынушы 200 кВт-қа дейін орнатып, артық электрді желіге сата алады. Дереккөз: ${NET_METERING_FACT.url}. Есепте артығын сатып алу бағасы = орташа тариф (бағалау).`), tools: [] };
  if (intent === 'winter') return { text: L(lang, 'Зимой солнечная выработка в Астане в 3,7 раза ниже майской — это учтено по месяцам PVGIS. Для больших загородных участков зимой выручает связка наземной СЭС 35° и степных ветряков.', 'Қыста өндіріс әлдеқайда аз — бұл PVGIS айлық деректерінде есепке алынған. Ашық учаскелерде қысқы жүктемені күн + жел гибриді жабады.'), tools: [] };
  if (intent === 'pvgis') return { text: L(lang, 'PVGIS — бесплатный сервис Еврокомиссии (JRC): спутниковые данные о солнце для вашей точки, потери системы 14%. Выработку берём оттуда, а не придумываем; если сервис недоступен — заранее посчитанная таблица PVGIS.', 'PVGIS — Еуропалық комиссияның (JRC) тегін сервисі: сіздің нүктеңіз үшін күн туралы спутниктік деректер, жүйе шығыны 14%.'), tools: [] };
  return { text: L(lang, 'Работаю без ИИ (по инженерным формулам): могу пересчитать крышу («20 панелей», «оптимум»), оценить ветряк во дворе или степи, спроектировать большой участок («ферма 2,4 га с ветряками»), посчитать АКБ и LCOE за 25 лет, подобрать ведомость оборудования и сравнить уголь, газ и тепловой насос.', 'Мен ЖИ-сіз (инженерлік формулалар бойынша) есептеймін: үй шатыры, жел генераторы, үлкен жер учаскесі (гектар + жел паркі), LiFePO₄ резерві, жабдық тізімі және жылыту салыстыруы.'), tools: [] };
}
