# 04 — Engineering Requirements: реализационные ТЗ по Roadmap

**Назначение:** исполнимые требования для ведущих программистов и AI coding agents.  
**Источник приоритетов:** ROADMAP.md. Все статусы остаются `NOT STARTED` до проверки фактической ветки.

## 1. Общие правила выполнения

Перед каждой задачей: прочитать актуальные файлы; проверить, не реализована ли задача; зафиксировать текущий контракт; определить минимальные изменения; описать план, если затронуто несколько модулей; добавить тесты; прогнать доступные проверки; приложить отчёт. Не выполнять несвязанный рефакторинг и не очищать существующие сохранения.

## 2. Foundation — P0 / P1

### FND-001 — CORS контракт

**Задача:** согласовать клиентские запросы и Worker.

**Требования:**
- инвентаризировать все фактические URL, HTTP methods и request headers клиента;
- получить единый allowlist production origins;
- разрешить только необходимые methods/headers;
- корректно отвечать на preflight OPTIONS;
- для OPTIONS проверить `Origin`, `Access-Control-Request-Method`, `Access-Control-Request-Headers`;
- корректно обрабатывать отсутствие / неподдерживаемый Origin;
- не использовать `*` совместно с credentialed requests, если credentials включены.

**Тесты:** preflight каждого метода; разрешённый origin; запрещённый origin; недостающий header; production domain; dev origin.  
**Приёмка:** browser fetch для всех поддерживаемых cloud operations не блокируется CORS; Worker integration test подтверждает заголовки.

### FND-002 — revision protocol

**Требования:**
- определить тип и формат revision;
- формализовать первое сохранение (remote absent);
- согласовать expected revision для read/write/delete;
- успешная запись возвращает authoritative revision;
- устаревшая запись отклоняется однозначным конфликтом;
- клиент обновляет revision только после успешного ответа;
- конфликт не приводит к автоматической перезаписи более новой версии.

**Тесты:** first write; valid update; stale update; same revision concurrent writes; delete with current / stale revision.  
**Приёмка:** два клиента не могут молча затереть более свежую revision.

### FND-003 — consistency model

**Требования:**
- описать возможные гонки и propagation behavior хранилища;
- оценить достаточность LWW для продукта;
- если требуется строгая координация, провести spike Durable Objects;
- сравнить latency, operational cost, failure modes, complexity;
- зафиксировать ADR с выбранной моделью и recovery flow.

**Запрет:** не внедрять Durable Objects только потому, что они упомянуты в roadmap.  
**Приёмка:** архитектурное решение утверждено, конкурентные сценарии имеют тесты.

### FND-004 — dirty state / fingerprint

**Требования:**
- инвентаризировать все сохраняемые поля;
- выделить canonical save snapshot;
- учитывать доход, покупки, статистику, milestones, unlocks, временные эффекты и настройки, если они сохраняются;
- изменения passive income и offline settlement помечают snapshot dirty;
- чисто визуальные / ephemeral данные не вызывают лишнюю синхронизацию;
- canonicalization не зависит от порядка ключей и нестабильных полей.

**Тесты:** золото изменилось; покупка; passive tick; offline reward; rune collection; settings-only change; no-change snapshot.  
**Приёмка:** ни одно значимое поле не теряется из fingerprint; неизменённое состояние не отправляется повторно без причины.

### FND-005 — sync queue

**Требования:**
- одна активная запись на save identity;
- новые snapshot во время in-flight request не теряются;
- последовательная запись либо coalescing latest snapshot;
- ограниченные retry с exponential backoff и jitter;
- классификация временных / постоянных ошибок;
- 409 запускает conflict handling;
- `pagehide` / unload — только best effort;
- UI отображает честный sync status.

**Тест:** во время задержанного PUT выполнить passive tick и покупку; после ответа первого PUT второй snapshot обязан содержать последнее состояние.  
**Приёмка:** последний прогресс не теряется при быстрых изменениях.

### FND-006 — удаление облачного сохранения

**Требования:**
- проверить поддержку DELETE клиентом, Worker и CORS;
- если DELETE не поддерживается end-to-end, скрыть / отключить UI действие до готовности;
- подтверждение с чётким названием удаляемой копии;
- удаление cloud не удаляет local save;
- статус результата соответствует серверному ответу;
- после удаления клиент корректно обрабатывает remote absent / first save.

**Приёмка:** облако удаляется явно; локальный прогресс сохраняется; нет ложного success.

### FND-007 — backup / recovery

**Требования:** backup до замены корректного save; ротация по определённому числу и политике; целостность каждой копии; ручное восстановление; экспорт/импорт; сообщение о повреждении без перезаписи исходных байтов.

**Тесты:** empty file, truncated file, malformed JSON, unsupported schema, valid old backup, failed import, restore after corrupt current save.  
**Приёмка:** повреждение текущей копии не уничтожает другие валидные копии.

### FND-008 — schema version / migrations

**Требования:** зафиксировать реальную текущую schema; создать перечень поддерживаемых versions; последовательные миграции; реальные fixtures; неизвестная будущая версия — безопасный read-only отказ; сохранение оригинала перед миграцией.

**Приёмка:** старые fixtures успешно мигрируют; будущая версия не перезаписывается; миграции проверяются автоматизированно.

### FND-009 — Worker integration tests

Покрыть OPTIONS/CORS; GET/PUT/DELETE при наличии; пустой/неверный payload; validation; размер; revision conflicts; KV/DO errors; отсутствие записи; повторный запрос. Моки не заменяют интеграционную проверку реального Worker runtime / test harness.

### FND-010 — multi-device сценарии

Сценарии: два клиента стартуют с одной revision; A пишет; B пишет устаревшую revision; два конкурентных write; удаление из одного устройства при активной сессии другого; восстановление backup; offline / online; conflict resolution. Ни один старый snapshot не применяется незаметно.

### Foundation Exit Gate

Все пункты ROADMAP §§4.1–4.10 имеют автоматизированное покрытие; известны модель консистентности и политика конфликтов; проверены экспорт/импорт/backup/migrations; золото и passive/offline изменения надежно обнаруживаются.

## 3. Core Polish — P0 / P1

### CORE-001 — аудит экономики

Собрать формулы генераторов, тапов, множителей, milestones, достижений, перков, upgrade и ascension. Для каждой формулы задокументировать input, output, порядок операций, тип числа, условия применения и тесты. Балансные изменения не входят в аудит автоматически.

### CORE-002 — simulator

Создать исполняемый симулятор активного, пассивного и гибридного режима; определить стратегии игрока; измерять время до milestones и ascension; сохранить regression baseline; сравнивать конфигурации; проверять крайние числа.

### CORE-003 — экономика в UI

Показать общий доход/сек, вклад генераторов, источники множителей, ближайшую milestone. Отображать прогноз результата покупки. Все значения вычисляются общим доменным слоем.

### CORE-004 — feedback

Для покупки / награды обеспечить короткий визуальный и текстовый ответ. Развести available / unavailable / locked / purchased / active. Перед покупкой показывать стоимость и effect delta. Не полагаться только на цвет.

### CORE-005 — accessibility

Критические действия доступны клавиатуре; виден focus; scale/zoom не заблокированы; контраст проверен; reduced-motion влияет на существенные анимации; интерактивные элементы имеют понятные labels и hit area.

### CORE-006 — performance

Профилировать главную цифру, сцену Three.js, частоту UI update, длительные сессии, memory и GPU resource lifecycle. Сравнить Three.js rendering с DOM/CSS overlay на конкретном target. Любое улучшение сопровождается before/after измерением.

### CORE-007 — device matrix

Согласовать desktop browser targets и mobile Safari/Chrome targets. Проверить узкие экраны, landscape/portrait, tab background, sleep/wake, длительную сессию, touch и keyboard. Список поддерживаемых версий фиксируется в release docs.

## 4. Runes Evolution — P1

### RUNE-001 — типы рун

Добавить конфигурируемые типы, частоту/длительность появления, условия сбора, описание эффекта, защиту RNG от плохих серий, корректный offline/background flow. Разные типы должны иметь различные роли. Тестировать дубль события и повторный render.

### RUNE-002 — комбинации

Добавить список последовательностей, timeout, прогресс UI, распознавание, сброс и награду. Все переходы должны быть детерминированы и покрыты позитивными / негативными / граничными тестами.

### RUNE-003 — ритуалы

Первый ограниченный набор; для каждого — requirements, cost, duration, effect, stacking, reset, offline semantics, feedback. Списание и применение эффекта атомарны относительно сохранения.

### RUNE-004 — shards/tree

Согласовать источники и sinks; добавить узлы дерева; UI показывает cost/effect/requirements; защитить от softlock и неуправляемого farm; добавить save migration и economy simulation.

## 5. Ascension 2.0 — P1

### ASC-001 — механические отличия путей

Пламя — активные действия; Пепел — idle/генераторы/offline; Руны — события/комбинации/ритуалы. Различие должно быть алгоритмическим и выражаться в поведении, а не только в числах.

### ASC-002 — деревья

Определить ID, prerequisites, стоимость, эффект, ограничения, reset / respec rule, UI presentation. Не создавать тупиковых расходов. Симулировать стратегии.

### ASC-003 — выбор и смена

Определить unlock moment, path selection, respec cost / rule; защитить купленные permanent upgrades; тестировать смену при сохранении, миграции и конфликте.

### ASC-004 — баланс и сохранения

Unit tests на каждый узел и path; integration tests с ascension; fixtures старых версий; multi-strategy simulator runs; доказать, что у каждого пути есть полезный диапазон без универсального доминирования.

## 6. World Expansion — P1 / P2

### WORLD-001 — хроники

Контентные записи с устойчивым ID и unlock condition; локализация отдельно; archive UI; сохраняемые flags; повторный запуск не выдаёт запись второй раз. Тексты не прерывают core loop.

### WORLD-002 — испытания

Выбрать 2–3 испытания; определить правила, ограничения, завершение, провал, награду, offline, exit, reset, anti-farm. Состояние отделить от обычного run-state при необходимости. Проверять ограничения в доменной логике.

### WORLD-003 — секреты

Добавить небольшой набор; каждое условие детерминировано и тестируемо; редкие события имеют верхнюю / нижнюю границу ожидания; секреты не блокируют core progression; повторная награда предотвращена.

## 7. Endgame — P2

### END-001 — automation

Auto-buy, priority, auto-upgrade, rune assist разблокируются постепенно. Все действия используют те же валидаторы, что ручные. Не допускается скрытый расход. Тестировать offline, save, challenge, ascension, race with manual input.

### END-002 — постоянная прогрессия

Новые уровни perks / artifacts вводить только при уникальной механике. Для каждой валюты определить источник, расход и потолок инфляции. Избегать currency sprawl.

### END-003 — personal history

Сформировать определения полей статистики и правила агрегации; обеспечить миграции; не собирать лишние персональные данные; отображать статистику игроку прозрачно.

## 8. Release 1.0

### REL-001 — quality

Полный regression; local/cloud save; migration fixtures; PWA/offline; performance; accessibility; localization; устранение blocker bugs.

### REL-002 — docs

README, screenshots/GIF capture, public URL, mechanics/controls, tech stack/local setup, issue/feedback guidelines, repository description/topics.

### REL-003 — release process

CI typecheck/test/build; block release on failure; changelog; production config and secret scan; backup and rollback plan; signed / tagged release according to chosen process.

## 9. Definition of Done

Задача может быть `DONE` только если:

- фактическая реализация проверена против ожидаемого поведения;
- нет несвязанных изменений;
- unit / integration / regression tests обновлены;
- typecheck, tests, build (и Worker tests, где применимо) реально запускались;
- data compatibility / migration проверена;
- user-facing and developer docs обновлены;
- перечислены файлы, команды, результаты, ограничения и следующая задача.

## 10. Обязательный формат отчёта

```text
Задача: <ID и название>
Статус: DONE | PARTIAL | BLOCKED

Что изменено:
- <файл>: <изменение>

Проверки:
- <команда>: PASS | FAIL | NOT RUN

Совместимость и риски:
- <сохранения / API / браузеры / баланс>

Осталось:
- <список или NONE>

Следующая рекомендуемая задача:
- <ID и причина>
```
