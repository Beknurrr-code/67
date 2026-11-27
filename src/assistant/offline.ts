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
const noHouse = (lang: Lang) => L(lang, 'Сначала выберите дом: нажмите на крышу на карте или «Показать пример дома».', 'Алдымен үйді таңдаңыз: картадағы шатырды басыңыз немесе «Үй мысалын көрсету».');
export const leadText = (lang: Lang) => L(lang, 'Подготовил черновик заявки — проверьте, впишите контакты и отметьте согласие. Пока вы не нажмёте «Отправить», ничего не уйдёт.', 'Өтінім жобасы дайын — тексеріп, байланыс деректерін жазып, келісімді белгілеңіз. «Жіберу» баспайынша, ештеңе жіберілмейді.');

export function offlineReply(text: string, ctx: AsstCtx): Reply {
  const lang = ctx.lang; const { intent, args } = detect(text);
  const call = (name: string, a: any): ToolEvent => ({ name, args: a, result: runTool(name, a, ctx) });
  if (intent === 'panels') { const t = call('recalc_panels', args); return { text: fmtRecalc(t.result, lang), tools: t.result.error ? [] : [t] }; }
  if (intent === 'heating') { const t = call('compare_heating', args); return { text: fmtHeating(t.result, lang), tools: [t] }; }
  if (intent === 'lead') { const t = call('create_lead_draft', {}); return t.result.error ? { text: noHouse(lang), tools: [] } : { text: leadText(lang), tools: [t] }; }
  if (intent === 'assumption') { const t = call('get_assumption', args); return { text: fmtAssumption(t.result, lang), tools: [t] }; }
  if (intent === 'netmeter') return { text: L(lang, `${NET_METERING_FACT.text}. Источник: ${NET_METERING_FACT.url}. Цена выкупа излишков в расчёте = средний тариф (оценка).`, `Жеке тұлғаларға панельге субсидия жоқ; нетто-тұтынушы 200 кВт-қа дейін орнатып, артық электрді желіге сата алады. Дереккөз: ${NET_METERING_FACT.url}. Есепте артығын сатып алу бағасы = орташа тариф (бағалау).`), tools: [] };
  if (intent === 'winter') return { text: L(lang, 'Зимой выработка в разы ниже — это уже учтено: PVGIS считает по месяцам (график «по месяцам» на вкладке дома). Со скатных панелей снег обычно сходит сам, на плоских крышах иногда нужно чистить.', 'Қыста өндіріс әлдеқайда аз — бұл есепке алынған: PVGIS ай сайын есептейді (үй қойындысындағы «айлар бойынша» график). Еңісті панельдерден қар әдетте өзі түседі, жалпақ шатырда кейде тазалау керек.'), tools: [] };
  if (intent === 'pvgis') return { text: L(lang, 'PVGIS — бесплатный сервис Еврокомиссии (JRC): спутниковые данные о солнце для вашей точки, потери системы 14%. Выработку берём оттуда, а не придумываем; если сервис недоступен — заранее посчитанная таблица PVGIS.', 'PVGIS — Еуропалық комиссияның (JRC) тегін сервисі: сіздің нүктеңіз үшін күн туралы спутниктік деректер, жүйе шығыны 14%. Өндірісті сол жерден аламыз; сервис қолжетімсіз болса — алдын ала есептелген PVGIS кестесі.'), tools: [] };
  return { text: L(lang, 'Я работаю без ИИ (по правилам) и умею: пересчитать станцию («20 панелей», «оптимум»), сравнить уголь, газ и тепловой насос, показать источник допущения («откуда тариф?») и подготовить заявку монтажнику.', 'Мен ЖИ-сіз (ережелер бойынша) жұмыс істеймін: станцияны қайта есептеймін («20 панель», «оңтайлы»), көмір, газ және жылу сорғысын салыстырамын, болжам дереккөзін көрсетемін («тариф қайдан?») және монтажшыға өтінім дайындаймын.'), tools: [] };
}
