# 10 — Roadmap Traceability Matrix

Матрица связывает каждый ID исходного roadmap с документами, результатом и обязательными зависимостями. Статусы задач намеренно не изменены: они должны отражать фактическое состояние кода после проверки.

| Roadmap ID | Направление / результат документации | Документы | Ключевые зависимости |
|---|---|---|---|
| FND-001 | CORS contract and Worker OPTIONS tests | 03, 04, 07 | Инвентаризация реальных client requests |
| FND-002 | Revision protocol and conflict semantics | 03, 04, 07, 09 | Выбор формата revision |
| FND-003 | Consistency ADR: LWW vs Durable Objects | 03, 04, 09 | FND-002, знание storage binding |
| FND-004 | Canonical save snapshot / dirty-state | 03, 04, 07 | Save schema audit |
| FND-005 | Single-writer sync queue / retries | 03, 04, 05, 07 | FND-002 / FND-003 |
| FND-006 | Cloud DELETE with local preservation | 03, 04, 05, 07 | CORS + revision protocol |
| FND-007 | Backup, import/export, recovery | 03, 04, 05, 07, 08 | Local storage audit |
| FND-008 | Save schema versions and migrations | 03, 04, 07, 08 | Current schema / fixtures |
| FND-009 | Worker integration test suite | 03, 04, 07 | Worker test harness |
| FND-010 | Multi-device conflict / recovery | 03, 04, 05, 07 | FND-002 / FND-003 / FND-005 |
| CORE-001 | Formula catalogue and balance audit | 00, 01, 04, 07, 09 | Baseline source extraction |
| CORE-002 | Deterministic economy simulator | 00, 01, 03, 04, 07 | CORE-001 |
| CORE-003 | Income breakdown and milestone UI | 00, 01, 05, 07 | CORE-001, domain calculation API |
| CORE-004 | Action feedback and pre-purchase preview | 00, 01, 05, 07 | Domain result contract |
| CORE-005 | Keyboard, focus, contrast, reduced motion | 05, 06, 07 | UI audit |
| CORE-006 | Rendering and memory profiling | 03, 05, 06, 07 | Baseline device matrix |
| CORE-007 | Desktop/mobile/browser QA matrix | 05, 06, 07, 08 | Target audience / support policy |
| RUNE-001 | Rune types, spawn, expiry and anti-streak | 00, 01, 02, 03, 05, 06, 07 | Foundation exit, event/save semantics |
| RUNE-002 | Sequence state machine and combo tests | 01, 02, 03, 05, 07 | RUNE-001 |
| RUNE-003 | Ritual contracts / atomic costs / duration | 01, 02, 03, 05, 06, 07 | RUNE-001 / RUNE-002 |
| RUNE-004 | Shard economy and first upgrade tree | 00, 01, 03, 05, 07, 09 | CORE-001 / CORE-002, RUNE systems |
| ASC-001 | Mechanically different paths | 00, 01, 02, 03, 07, 09 | Ascension reset audit |
| ASC-002 | Specialization trees | 01, 03, 05, 07 | ASC-001 |
| ASC-003 | Selection / respec / path preservation | 01, 03, 05, 07, 09 | Reset matrix, decision on respec |
| ASC-004 | Balance and old-save migration | 01, 03, 04, 07 | ASC-001..003, FND-008, CORE-002 |
| WORLD-001 | Chronicles content schema and archive | 00, 01, 02, 03, 05, 07, 08 | Unlock event model, localization |
| WORLD-002 | Isolated challenge state and anti-farm | 01, 03, 04, 05, 07 | Foundation, offline rules |
| WORLD-003 | Deterministic secrets / hints | 01, 02, 03, 05, 07 | Unlock / reward idempotency |
| END-001 | Automation commands and policy UI | 00, 01, 03, 04, 05, 07 | Stable economy, challenges, offline rules |
| END-002 | Additional meta progression | 00, 01, 03, 07, 09 | Balance / currency audit |
| END-003 | Personal stats and history | 00, 01, 03, 05, 07, 08 | Canonical event definitions, migration |
| REL-001 | Regression, PWA, saves, devices, accessibility | 03, 05, 06, 07 | All prior release-blocking tasks |
| REL-002 | README and player/developer docs | 02, 05, 08 | Actual production behavior and screenshots |
| REL-003 | CI, release, backup and rollback | 03, 04, 07, 08 | Stable scripts and deployment contract |

## Critical dependency chain

```text
FND-001 + FND-002 + FND-004
            ↓
FND-003 + FND-005 + FND-006 + FND-009
            ↓
FND-007 + FND-008 + FND-010
            ↓
Foundation Exit Gate
            ↓
CORE-001 → CORE-002 → CORE-003/004/005/006/007
            ↓
RUNE-001 → RUNE-002 → RUNE-003 → RUNE-004
            ↓
ASC-001 → ASC-002 → ASC-003 → ASC-004
            ↓
WORLD-001 / WORLD-002 / WORLD-003
            ↓
END-001 / END-002 / END-003
            ↓
REL-001 / REL-002 / REL-003 → Release 1.0
```

Порядок некоторых параллельных задач может меняться после аудита кода. Но Foundation Exit Gate нельзя обходить ради ускорения новых систем.
