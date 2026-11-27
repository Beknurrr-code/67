# CREDITS — библиотеки, данные и лицензии (Күн-шатыр v5)

## Библиотеки (входят в сборку)
| Библиотека | Версия | Лицензия | Для чего |
|---|---|---|---|
| MapLibre GL JS | 5.24 | BSD-3-Clause | 3D-карта, объёмы домов, освещение `setLight` |
| suncalc (V. Agafonkin) | 2.1.4 | BSD-2-Clause | положение солнца для теней и ползунка времени |
| lucide | 1.81 | ISC | иконки |
| Unbounded, Onest (@fontsource-variable) | 5.3 | SIL OFL 1.1 | шрифты v5: заголовки и текст, кириллица и казахские буквы (локально, без Google Fonts) |
| three.js | — | MIT | редактор «Моя крыша» (3D) |
| Turf.js (@turf/area, bbox, boolean-point-in-polygon, helpers) | 7.4 | MIT | площадь и геометрия |

## Инструменты разработки (в сборку не входят)
| Инструмент | Лицензия |
|---|---|
| Vite 8 | MIT |
| TypeScript | Apache-2.0 |
| Vitest | MIT |
| Playwright | Apache-2.0 |

## Данные и сервисы
| Источник | Лицензия / условия | Как используем |
|---|---|---|
| © OpenStreetMap contributors | ODbL 1.0 | здания, улицы (через тайлы OpenFreeMap), названия улиц для «топа улиц» |
| OpenFreeMap (стили liberty/dark, тайлы) | бесплатно, с атрибуцией; схема OpenMapTiles (© OpenMapTiles, CC BY 4.0 для схемы) | подложка карты |
| Microsoft Global ML Building Footprints | ODbL 1.0 | контуры домов, которых нет в OSM (вырезки Астана 2 343 и Алматы 7 806 контуров в `public/data/`) |
| PVGIS v5.2 © European Commission, JRC | бесплатно, с указанием источника | выработка 1 кВт по месяцам, наклон и азимут |
| Esri World Imagery (Esri, Maxar, Earthstar Geographics) | условия Esri; **только демо**, для продакшна нужна лицензия или другой источник | слой «Спутник» |
| Nominatim (OSM) | политика использования: ≤1 запрос/с, без массовых запросов | поиск адреса (только демо-нагрузка) |
| Open-Meteo (ERA5) | CC BY 4.0 | годовые осадки для дождевой воды (6 городов, среднее 2015–2024) |
| Terrarium terrain tiles (AWS Open Data, Mapzen; источники SRTM, GMTED и др.) | открытые данные, атрибуция | рельеф и отмывка (v4) |
| Hono, zod, @libsql/client | MIT | API v4 |
| bcryptjs | BSD-3-Clause | хеши паролей |
| postgres (postgres.js) | Unlicense | драйвер Postgres/Supabase |
| @electric-sql/pglite | Apache-2.0 | Postgres в памяти, только тесты |
| Тарифы новых городов: k-zharyk.kz, zhkh24.kz; газ: bankchart.kz, Shyndyk.kz | публичные страницы | v4, ссылки во «Допущениях» |
| Ember / Our World in Data | CC BY 4.0 | выбросы CO₂ электросети Казахстана |
| Тарифы: Астана-РЭК, АлматыЭнергоСбыт; цены: Satu.kz, Nurkuat и др. | публичные страницы, ссылки — во вкладке «Допущения» | тарифы и оценки цен |
| Цифры акимата, ДЧС, СМИ (inform.kz, qazaq24, informburo, Kazinform) | публичные публикации, ссылки в приложении | экран акимата, лендинг |

<!-- media:start -->
## Иллюстрации и фото (v5)
Сгенерированные ИИ изображения подписаны в интерфейсе «Иллюстрация» и не выдаются за реальные фото. Оригиналы и описание — `kun-shatyr-assets/ASSETS.md`.

| Ключ | Что | Тип | Автор / лицензия |
|---|---|---|---|
| `hero-winter-house-16x9` | Зимний частный дом с солнечными панелями и чистым небом; у соседей дым из труб | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `hero-winter-house-9x16` | Та же сцена, вертикальная композиция | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `step-find-house` | Зимняя улица частного сектора, дом отмечен солнечным кругом | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `step-place-panels` | Крыша с рядом панелей и силуэтом человека, который их ставит | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `step-get-installer` | Житель и монтажник с панелью у дома, рядом фургон | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `role-resident` | Житель спиной у окна смотрит на дом с панелями | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `role-installer` | Монтажник на крыше ставит панель | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `role-akimat` | Сотрудник акимата спиной смотрит на карту района (без подписей) | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `wind-turbine-yard` | Частный дом с панелями и небольшим бытовым ветряком во дворе | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `empty-no-leads` | Пустой стол, пустой лоток и зимнее окно | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `empty-404` | Пустой фундамент за забором, дерево, солнце в степи | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `empty-no-houses` | Копия `empty-404.jpg` — тот же кадр, отдельное имя для вставки | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр»  |
| `photo-smog-almaty-jefimovs` | Зимний смог над Алматы, инверсия, горы над грядой дымки. Снято с Коктобе, 12 января 2014. Оригинал 5184×3456. | фото, автор Igors Jefimovs, лицензия CC BY 3.0, страница https://commons.wikimedia.org/wiki/File:Smog_over_Almaty.jpg | Igors Jefimovs, «Smog over Almaty», Wikimedia Commons, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)  |
| `photo-smog-almaty-kalabaha` | Смог над Алматы, вид с гор (Кок-Жайляу), видна телебашня на Коктобе. 7 января 2013. Оригинал 4000×3000. | фото, автор Kalabaha1969, лицензия CC BY-SA 3.0, страница https://commons.wikimedia.org/wiki/File:%D0%A1%D0%BC%D0%BE%D0%B3_%D0%BD%D0%B0%D0%B4_%D0%90%D0%BB%D0%BC%D0%B0%D1%82%D1%8B.JPG | Kalabaha1969, «Смог над Алматы», Wikimedia Commons, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)  |
| `photo-talgar-village-skakov` | Частный сектор в Талгаре (Алматинская область): одноэтажные дома, дымок над посёлком, горы. Оригинал 2688×4032. | фото, автор Aibek Skakov, лицензия Pexels License, страница https://www.pexels.com/photo/scenic-village-with-snow-capped-mountains-in-kazakhstan-37010340/ | Photo by Aibek Skakov on Pexels, [Pexels License](https://www.pexels.com/license/)  |
| `photo-talgar-winter-street-skakov` | Зимняя улица частного сектора в Талгаре, чёрно-белая. Людей в кадре нет. Оригинал 3025×4538. | фото, автор Aibek Skakov, лицензия Pexels License, страница https://www.pexels.com/photo/snowy-winter-street-scene-in-talgar-kazakhstan-29775617/ | Photo by Aibek Skakov on Pexels, [Pexels License](https://www.pexels.com/license/)  |
| `photo-panels-private-roof-pujanak` | Солнечные панели на скатной крыше частного дома. Апрель 2007. Оригинал 2043×1037. | фото, автор Pujanak, общественное достояние, страница https://commons.wikimedia.org/wiki/File:Solar_panels_on_a_roof.jpg | Pujanak, «Solar panels on a roof», Wikimedia Commons, общественное достояние  |
| `photo-install-rooftop-devries` | Монтаж панелей на жилой крыше, специалист спиной, лицо не крупно. Оригинал 5184×3888. | фото, автор Stefan de Vries, лицензия Pexels License, страница https://www.pexels.com/photo/technician-installing-solar-panels-on-rooftop-29206488/ | Photo by Stefan de Vries on Pexels, [Pexels License](https://www.pexels.com/license/)  |
| `photo-domestic-turbine-kellner` | Бытовой ветряк Evance R9000 5 кВт близ Machynlleth, Уэльс. 12 марта 2013. Оригинал 3264×2448. | фото, автор Tobi Kellner, лицензия CC BY-SA 3.0, страница https://commons.wikimedia.org/wiki/File:Evance_R9000_5kW_small_domestic_wind_turbine.JPG | Tobi Kellner, «Evance R9000 5kW small domestic wind turbine», Wikimedia Commons, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)  |
| `photo-sunset-steppe-kasatkin` | Закат над степью Южного Казахстана (Боралдай). 7 августа 2011. Оригинал 2048×1360. | фото, автор Андрей Касаткин, лицензия CC BY 2.0, страница https://commons.wikimedia.org/wiki/File:Sunset_on_the_South_Kazakhstani_steppe.jpg | Андрей Касаткин, «Sunset on the South Kazakhstani steppe», Wikimedia Commons, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)  |
| `photo-astana-steppe-ken-nyetta` | Астана со окружающей степи, весна. 19 мая 2013. Широкий кадр 4245×1203. | фото, автор Ken and Nyetta, лицензия CC BY 2.0, страница https://commons.wikimedia.org/wiki/File:Springtime_on_the_steppe_that_surrounds_Astana.jpg | Ken and Nyetta, «Springtime on the steppe that surrounds Astana», Wikimedia Commons, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)  |
<!-- media:end -->

## ИИ (необязательно, по ключу владельца)
- Ollama Cloud (`OLLAMA_API_KEY`, v5, приоритетный), Google Gemini API (`GEMINI_API_KEY`) или Groq, Llama 3.3 70B (`GROQ_API_KEY`) — «Объяснить простыми словами» и ИИ-ассистент v4 (ключ только на сервере). Без ключа — шаблон с пометкой «шаблон, без ИИ».

## Разработка
- Код, спецификация, подбор источников: Grok Bot (ИИ-агент) под руководством команды QCS Tigers.

## Пометки
- «ДЕМО-ДАННЫЕ»: слой «дома на угле», демо-заявки монтажника (имена «ДЕМО-заявка N»).
- «оценка»: цены станции/утепления/насоса, КПД печи, COP, потребление, множитель ориентации панелей, тени (упрощённая проекция).
