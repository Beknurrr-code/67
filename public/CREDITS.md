# CREDITS — библиотеки, источники данных и авторы фотографий (Күн-шатыр v5.4)

## Авторы проекта
- **Команда 67hack** (Астана, школьная команда, Órleu Hack 2026 — кейс №1 «Экология: воздух, вода, отходы, энергия»): постановка задачи, полевой контекст районов Астаны, проверка тарифов и инженерной логики, тестирование и защита проекта.
- **Участники команды:** Beknur Baurzhanuly, Akanov Aldiyar, Laura Tazhibaeva.
- Использование ИИ-инструментов при разработке раскрыто согласно п. 6.3 регламента в файле `ai-tools.md`.

## Библиотеки (входят в сборку)
| Библиотека | Версия | Лицензия | Назначение |
|---|---|---|---|
| MapLibre GL JS | 5.24 | BSD-3-Clause | 3D-карта города, экструзия зданий, солнечное освещение `setLight`, кастомные WebGL-слои крыш и ветряка |
| suncalc (V. Agafonkin) | 2.1.4 | BSD-2-Clause | расчёт высоты и азимута солнца для теней по дате и часу |
| lucide | 1.81 | ISC | линейные пиктограммы интерфейса |
| Unbounded, Onest (@fontsource-variable) | 5.3 | SIL OFL 1.1 | локальные шрифты с поддержкой кириллицы и казахского алфавита (без внешних запросов к Google Fonts) |
| three.js | — | MIT | 3D-редактор «Моя крыша» с картой годовой инсоляции скатов |
| Turf.js (@turf/area, bbox, boolean-point-in-polygon, helpers) | 7.4 | MIT | расчёт площадей контуров в м² и геометрия пересечений |
| Hono, zod, @libsql/client, postgres, bcryptjs | — | MIT / BSD / Unlicense | сервер ролей, валидация входных данных, сессии и работа с SQLite/Turso/Postgres |

## Инструменты проверки (в клиентскую сборку не входят)
| Инструмент | Лицензия |
|---|---|
| Vite 8 | MIT |
| TypeScript | Apache-2.0 |
| Vitest + @electric-sql/pglite | MIT / Apache-2.0 |
| Playwright | Apache-2.0 |

## Геоданные, климат и тарифы
| Источник | Лицензия / режим | Где используется |
|---|---|---|
| © OpenStreetMap contributors | ODbL 1.0 | контуры и этажность зданий по всему городу, граф улиц |
| OpenFreeMap (тайлы, схема © OpenMapTiles) | CC BY 4.0 / ODbL | векторная подложка карты без ключей |
| Microsoft Global ML Building Footprints | ODbL 1.0 | 20 385 контуров домов в 11 жилых массивах 6 городов РК, где в OSM были пропуски |
| PVGIS v5.2 © European Commission, JRC | открытый доступ с атрибуцией | помесячная солнечная выработка 1 кВт с учётом уклона, азимута и потерь |
| Open-Meteo Forecast & Historical ERA5 | CC BY 4.0 | живая погода и солнечная радиация сейчас, 8 760 часов ветра за 2025 год, ГСОП и осадки |
| Terrarium Terrain Tiles (Mapzen / AWS Open Data) | открытые данные | 3D-рельеф и отмывка склонов (особенно предгорья Алматы и Усть-Каменогорска) |
| Esri World Imagery (Esri, Maxar) | только для демонстрации на хакатоне | опциональная спутниковая подложка при обводке новой крыши |
| Ember / Our World in Data (2025) | CC BY 4.0 | углеродный след электросети РК (0,805 кг CO₂e/кВт·ч) |
| Официальные тарифы энергоснабжающих организаций (Астана-РЭК, АлматыЭнергоСбыт, Қарағанды Жарық, Оңтүстік Жарық Транзит, ОЭСК) и сводки акимата Астаны / ДЧС | открытые публикации, прямые ссылки во вкладке «Допущения» | расчёт годовой экономии в тенге и справка по газификации |

<!-- media:start -->
## Документальные фотографии (v5.4)
В интерфейсе v5.4 **не используются сгенерированные ИИ-иллюстрации** — оставлены исключительно документальные фотографии с открытыми лицензиями и живая инженерная графика по реальным формулам проекта.

| Ключ | Сюжет | Лицензия и источник |
|---|---|---|
| `photo-smog-almaty-jefimovs` | Зимний смог и температурная инверсия над Алматы, вид с Коктобе (12.01.2014) | Igors Jefimovs, Wikimedia Commons, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `photo-smog-almaty-kalabaha` | Зимняя пелена смога, вид с Кок-Жайляу (07.01.2013) | Kalabaha1969, Wikimedia Commons, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `photo-talgar-village-skakov` | Одноэтажный частный сектор в Талгаре у предгорий Алатау | Aibek Skakov, [Pexels License](https://www.pexels.com/license/) |
| `photo-talgar-winter-street-skakov` | Зимняя улица частного сектора в Талгаре | Aibek Skakov, [Pexels License](https://www.pexels.com/license/) |
| `photo-panels-private-roof-pujanak` | Кремниевые солнечные модули на скатной крыше частного дома | Pujanak, Wikimedia Commons, общественное достояние (Public Domain) |
| `photo-install-rooftop-devries` | Монтаж направляющих профилей и солнечных панелей на жилой крыше | Stefan de Vries, [Pexels License](https://www.pexels.com/license/) |
| `photo-domestic-turbine-kellner` | Малая ветроустановка Evance R9000 (5 кВт) на мачте вне застройки | Tobi Kellner, Wikimedia Commons, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `photo-sunset-steppe-kasatkin` | Открытый степной горизонт под Боралдаем | Андрей Касаткин, Wikimedia Commons, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `photo-astana-steppe-ken-nyetta` | Панорама Астаны со стороны открытой степи | Ken and Nyetta, Wikimedia Commons, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
<!-- media:end -->

## Разграничение фактов, оценок и тестовых данных
- **`факт / источник`** — проверяемые величины с прямой ссылкой (тарифы РЭК, PVGIS, ERA5, статистика ДЧС и акимата).
- **`оценка`** — рыночные ориентиры цен оборудования, КПД бытовой печи, расход угля, сезонный COP теплового насоса, логарифмический профиль ветра (упрощённая инженерная оценка, **не CFD**).
- **`ДЕМО-ДАННЫЕ`** — модельный слой распределения угольных печей (по средней доле 73% ДЧС) и тестовые учётные записи в `server/seed.ts`.
