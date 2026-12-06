# 07 — QA Strategy & Test Plan

**Статус:** Proposed QA plan  
**Основание:** ROADMAP.md §§4–6, 8–10, 13.

## 1. Цель качества

Ключевой риск incremental-игры — не только визуальная ошибка, но и тихая потеря часов или дней прогресса. Поэтому QA-приоритеты:

1. сохранения / backup / migrations;
2. cloud concurrency / offline / multi-device;
3. корректность экономики и больших чисел;
4. переходы состояния игровых систем;
5. UI / accessibility / devices;
6. производительность длительной сессии;
7. narrative / visual consistency.

## 2. Уровни тестирования

| Уровень | Что проверяет | Примеры |
|---|---|---|
| Unit | Чистые функции и доменные правила | cost, income, rune sequence, reset, migration |
| Property / boundary | Инварианты на диапазоне данных | валюта не отрицательна, награда не дублируется |
| Integration | Несколько модулей / Worker / storage | save queue, revision conflict, offline settlement |
| E2E / Browser | Реальный пользовательский поток | покупка, вознесение, reload, recovery |
| Visual | UI состояния и responsive | locked / available / error, mobile layouts |
| Performance | Ресурсы и responsiveness | длительная сессия, frame time, memory |
| Manual exploratory | Неочевидные сценарии | смена устройства, sleep/wake, необычная последовательность |

## 3. Foundation — критические сценарии сохранения

### Local save

- новая игра создаёт валидное сохранение;
- каждый значимый state change становится dirty;
- золото меняется от passive tick и сохраняется;
- покупка и milestone сохраняются;
- перезагрузка восстанавливает ровно ожидаемый state;
- close / crash / reload в разных моментах не уничтожают backup;
- backup rotation сохраняет заданное количество последних валидных снимков.

### Corrupt save / import-export

- пустой файл;
- JSON с синтаксической ошибкой;
- отсутствующие обязательные поля;
- неверные типы;
- большие числа в некорректном формате;
- несовместимая старая версия;
- неизвестная будущая версия;
- импорт валидной копии;
- импорт некорректной копии;
- экспорт и повторный импорт без потери значимых полей.

### Cloud sync

- OPTIONS для каждого поддерживаемого метода;
- разрешённый и запрещённый origin;
- GET отсутствующего save;
- первое PUT;
- PUT текущей revision;
- PUT устаревшей revision;
- конфликт двух одновременных запросов;
- DELETE с текущей и устаревшей revision;
- ошибка / timeout хранилища;
- payload слишком большого размера;
- неверная схема;
- восстановление сети и повторная отправка;
- локальное изменение во время in-flight PUT;
- закрытие вкладки при отправке.

### Multi-device

| Шаг | Устройство A | Устройство B | Ожидаемый результат |
|---|---|---|---|
| 1 | Читает revision R | Читает revision R | Обе копии синхронны |
| 2 | Записывает R→R1 | — | Сервер принимает A |
| 3 | — | Пишет с устаревшей R | Сервер отклоняет B / conflict |
| 4 | Выбирает recovery | Видит conflict | Ни одна версия не потеряна без уведомления |
| 5 | Экспорт / выбор | — | Устаревший snapshot остаётся доступен как backup |

## 4. Экономика и большие числа

- начальная цена каждого генератора;
- цена до / после milestone;
- все источники глобальных и локальных множителей;
- порядок применения множителей;
- round-trip сериализации больших чисел;
- сравнение стоимости при очень больших значениях;
- отрицательные и некорректные значения;
- отображение краткого и точного числа;
- покупка при балансе ровно равном цене;
- покупка при балансе на минимальную единицу меньше;
- repeated purchase / double click;
- milestone нельзя выдать повторно;
- ascension reward корректно округляется / сериализуется.

Симулятор используется для regression: baseline фиксируется, каждое изменение баланса формирует diff по времени milestones, времени до вознесения и доходу.

## 5. Rune testing

### Spawn

- минимальный / максимальный interval;
- две руны подряд;
- плохая серия RNG;
- переход вкладки background / foreground;
- пропущенная руна;
- сохранение в момент Available;
- reload в момент Resolving;
- попытка повторного сбора.

### Combo

- верная цепочка;
- неправильный тип;
- неправильный порядок;
- timeout на границе;
- двойной ввод;
- reload в середине последовательности;
- повторная выдача награды;
- смена системного времени назад / вперёд.

### Ritual / shards

- хватает ресурсов ровно;
- не хватает на минимальное значение;
- активируется дважды быстро;
- закрытие вкладки между списанием и эффектом;
- истечение длительности;
- взаимодействие с другим баффом;
- ascension во время действия;
- повторная выдача осколков.

## 6. Ascension / specialization

- выбор в момент unlock;
- попытка выбора до unlock;
- покупка узла при нехватке ресурса;
- prerequisite выполнен / не выполнен;
- смена пути при разных состояниях;
- сброс забега;
- permanent upgrades сохраняются;
- временные эффекты очищаются или переносятся по правилам;
- challenge restrictions;
- save migration из до-ASC версии;
- cloud conflict в момент выбора / respec.

## 7. Challenges

Для каждого challenge проверить:

- старт / отказ от старта;
- соблюдение ограничения на уровне доменной функции;
- обход через automation;
- обход через offline progression;
- reload / crash;
- success / fail / abandon;
- повторная выдача reward;
- влияние на основной run state;
- сохранение результата;
- migration старого challenge state.

## 8. Automation

- автоматическая покупка при достаточной валюте;
- остановка при нехватке валюты;
- изменение priority во время работы;
- ручная покупка одновременно с auto-buy;
- auto-upgrade выключен / включён;
- скрытые / недоступные upgrades;
- automation запрещена challenge;
- ascension во время automation tick;
- offline расчёт и запуск после восстановления;
- повторная команда не тратит ресурсы дважды.

## 9. UI / accessibility

- keyboard-only основного игрового цикла;
- focus order и focus visibility;
- zoom 200%;
- reduced motion;
- contrast checks;
- screen reader labels для критических контролов;
- текст не обрезан в локализации;
- mobile touch target;
- portrait / landscape;
- empty / locked / unavailable / loading / error states;
- modal close / escape / focus return.

## 10. Device / browser matrix

Точный перечень версий утвердить перед Release 1.0. Базовые классы:

- Chromium desktop (актуальная стабильная версия на момент релиза);
- Firefox desktop;
- Safari macOS;
- Safari iOS;
- Chrome Android;
- устройства с ограниченными GPU / памятью;
- Full HD desktop и узкий viewport.

Проверить: сон устройства, background tab throttling, возврат, смену сети, низкий FPS, WebGL отключён / context lost, resize и DPR.

## 11. Performance test protocol

1. Запустить фиксированный save fixture.
2. Прогнать одинаковую последовательность действий.
3. Измерить начальную загрузку, frame time, CPU, memory, GPU / texture count, UI update cost.
4. Оставить игру активной 30–60 минут.
5. Повторить с reduced motion и Low quality.
6. Сравнить с baseline и записать hardware/browser.

Нельзя принимать оптимизацию только по субъективному ощущению разработчика. Сравнивать реальные цифры и не ухудшать корректность экономики.

## 12. Регрессия и тестовые данные

Вести fixtures:

- earliest supported save;
- save до добавления рун;
- save до specialization;
- large-number save;
- active timers;
- active challenge;
- cloud conflict local/remote pair;
- corrupted save samples;
- maximum supported state.

Fixtures не должны содержать секретов или реальных персональных данных.

## 13. Release gates

### v0.2 Stability Update

- CORS / Worker integration tests;
- revision success / conflict;
- dirty state coverage;
- sync queue race test;
- cloud delete with local preservation;
- regression local save / backup.

### До Runes Evolution

- Foundation exit criteria выполнены;
- Core economy baseline создан;
- simulator воспроизводим;
- текущая save schema документирована.

### Release 1.0

- нет известных blocker ошибок;
- все поддерживаемые save versions протестированы;
- cloud conflict workflow понятен;
- основные системы имеют автоматизированное покрытие;
- CI блокирует release при провале обязательных проверок;
- проверена согласованная device matrix;
- документация и production config актуальны.

## 14. Bug severity

- **S0 Critical:** потеря / порча сохранений, секреты, массовая невозможность загрузки.
- **S1 High:** прогресс блокируется, экономика / reset выдают неверный результат, cloud overwrite без предупреждения.
- **S2 Medium:** механика работает неверно, но есть обходной путь; серьёзный UX / responsive дефект.
- **S3 Low:** косметика, мелкий текст, незначительная визуальная ошибка.

Каждый bug report содержит build / commit, browser/device, save fixture (без персональных данных), шаги, expected/actual, console / Worker error ID при необходимости.
