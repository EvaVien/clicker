# 08 — Technical Writing & Release Documentation

**Статус:** Documentation plan  
**Основание:** ROADMAP.md §§10, 13–15.

## 1. Документационная система

Документы делятся на четыре группы:

1. **Player-facing:** README / описание игры, управление, механики, FAQ, сохранения и восстановление.
2. **Developer-facing:** локальный запуск, структура проекта, тесты, архитектура, data schema, Worker deployment.
3. **Production-facing:** roadmap, GDD, design specs, ADR, balance data, release checklist.
4. **Release-facing:** changelog, version notes, known issues, rollback / backup runbook.

Одна и та же истина не должна вручную расходиться в нескольких документах. Для API и save schema назначается один authoritative source, остальные документы ссылаются на него.

## 2. Рекомендуемая структура docs/

```text
docs/
  design/
    00_PRODUCT_GDD.md
    01_GAME_SYSTEMS_TZ.md
    02_NARRATIVE_BIBLE.md
    05_UI_UX_ACCESSIBILITY.md
    06_ART_DIRECTION_TECH_ART.md
  engineering/
    ARCHITECTURE.md
    SAVE_FORMAT.md
    CLOUD_SYNC_PROTOCOL.md
    WORKER_OPERATIONS.md
    TESTING.md
    ADR/
  production/
    ROADMAP.md
    TRACEABILITY.md
    RELEASE_CHECKLIST.md
  player/
    CONTROLS.md
    GAMEPLAY_GUIDE.md
    SAVES_AND_RECOVERY.md
    FAQ.md
  releases/
    CHANGELOG.md
    KNOWN_ISSUES.md
```

Это целевая структура. Перед переносом сравнить с актуальным `docs/`, чтобы не создать дубликаты существующих материалов.

## 3. README — обязательное содержание

1. Название и one-line pitch.
2. Короткое описание игрового цикла.
3. Ссылка на опубликованную игру (только реальный production URL).
4. Скриншоты / GIF, снятые из текущей версии.
5. Управление и поддерживаемые устройства.
6. Сохранения: local / cloud / export / recovery.
7. Ссылка на руководство игрока.
8. Технологии и лицензии.
9. Локальный запуск и команды.
10. Ссылка на CONTRIBUTING / issue templates, если они используются.

Не размещать обещания о функциях, которых ещё нет в production.

## 4. Developer setup guide

Должен включать:

- prerequisites / поддерживаемые версии Node и package manager;
- клонирование репозитория;
- установку зависимостей;
- `npm run dev`;
- `npm run typecheck`;
- `npm test`;
- `npm run build` / `npm run check`;
- локальный запуск Worker test / dev runtime, когда уточнён текущий конфиг;
- переменные окружения без значений секретов;
- где хранятся артефакты build;
- troubleshooting common issues.

Команды должны сверяться с актуальным `package.json`, конфигурацией Worker и CI перед публикацией документа.

## 5. Документация сохранений

Отдельный authoritative `SAVE_FORMAT.md` описывает:

- текущий schema version;
- структуру поля;
- обязательность / nullable / defaults;
- формат больших чисел;
- временные отметки и timezone semantics;
- migration path;
- unsupported future version behavior;
- export/import constraints;
- backup policy;
- fixture policy.

При каждом изменении schema документ обновляется в том же PR, что и код + migration tests.

## 6. Документация Cloud Sync API

`CLOUD_SYNC_PROTOCOL.md` должен содержать:

- endpoints, methods и request/response schema;
- revision semantics;
- first-save semantics;
- 409 conflict contract;
- auth model (после подтверждения фактического решения);
- CORS allowlist policy;
- max payload;
- retry policy;
- DELETE semantics;
- KV / Durable Objects consistency model;
- error code table;
- test cases.

Примеры в docs обязаны соответствовать текущему Worker; не копировать проектный пример из design doc как будто это реальный deployed API.

## 7. Player help

Минимальные статьи:

- Как работает золото и доход в секунду.
- Что дают генераторы и milestones.
- Как работают руны и комбинации.
- Что такое ритуалы.
- Что сбрасывается при вознесении.
- Чем отличаются специализации.
- Как начать / выйти из испытания.
- Как работает offline progress.
- Как сохраняется игра.
- Как перенести прогресс / восстановить backup.
- Что делать при конфликте cloud save.

Пользовательские инструкции не должны содержать внутренних названий модулей, исключений или technical stack trace.

## 8. Glossary

| Термин | Определение |
|---|---|
| Забег | Текущий цикл прогрессии между вознесениями |
| Вознесение | Переход на следующий цикл с выдачей постоянной прогрессии и определённым reset |
| Генератор | Источник пассивного дохода |
| Веха / milestone | Порог развития генератора / системы с отдельным эффектом |
| Руническое событие | Временное событие с руной, на которое игрок может отреагировать |
| Комбинация | Допустимая последовательность рун |
| Ритуал | Более крупное действие, использующее условия / ресурсы / комбинации |
| Осколки | Предлагаемый ресурс развития рунической системы |
| Специализация | Один из путей развития после вознесения |
| Испытание | Отдельный режим с ограничениями и результатом |
| Хроника | Коллекционная запись мира, открываемая за игровые события |
| Локальное сохранение | Данные на устройстве игрока |
| Облачная revision | Версия сохранения, возвращаемая сервером |
| Конфликт | Ситуация, когда клиент пытается записать данные на основе устаревшей revision |

Термины в интерфейсе, коде и документации должны использовать одну семантику. Английские идентификаторы могут отличаться, но соответствие описывается.

## 9. Changelog

Рекомендуемый формат — Keep a Changelog style:

- Added
- Changed
- Fixed
- Performance
- Security
- Save compatibility
- Known issues

Отдельным блоком перечислять breaking changes, migration requirements и server-side changes. Не писать «улучшена стабильность» без описания проверенного результата.

## 10. Release runbook

### Перед релизом

- закрыть S0/S1 bugs;
- подтвердить CI green;
- проверить production env и origins;
- убедиться, что секреты отсутствуют в bundle;
- проверить save migration fixtures;
- подготовить резервную копию / backup policy;
- подготовить rollback инструкцию;
- сверить worker и клиентские версии;
- проверить опубликованные тексты и скриншоты.

### Релиз

1. Зафиксировать release candidate commit.
2. Пройти smoke tests.
3. Создать git tag.
4. Опубликовать клиент / Worker согласно порядку совместимости API.
5. Проверить health / реальные операции сохранения.
6. Зафиксировать changelog и release notes.

### Rollback

- определить, можно ли откатить frontend отдельно от Worker;
- проверить backward compatibility API;
- не откатывать storage / save schema без проверенного обратного плана;
- сохранить ошибочную ревизию для диагностики;
- сообщить пользователям о статусе, не скрывая факт проблемы.

## 11. Issue / feedback template

Собирать только необходимые данные:

- краткое название;
- тип: bug / balance / UX / content / accessibility;
- build version;
- browser / device;
- шаги воспроизведения;
- ожидаемый результат;
- фактический результат;
- повторяемость;
- при необходимости экспортированный test save (без персональной информации и только по согласию).

Не запрашивать пароли, токены, личные аккаунты, полное облачное сохранение без объяснения его состава.

## 12. Release acceptance checklist

- README актуален;
- player guide соответствует production;
- developer setup воспроизводим;
- save schema / API docs совпадают с кодом;
- changelog перечисляет фактические изменения;
- известные проблемы указаны;
- production URL / скриншоты работают;
- CI блокирует неуспешный релиз;
- rollback / backup plan проверен.
