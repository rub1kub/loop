# Архитектура и данные

## Компоненты времени выполнения

| Компонент       | Код                                   | Ответственность                                                    |
| --------------- | ------------------------------------- | ------------------------------------------------------------------ |
| Mini App        | `apps/web/src`                        | Telegram lifecycle, UI, TON Connect и построение сообщений         |
| Browser control | `apps/web/src/control`                | owner login, intake switches и подготовка admin transactions       |
| API             | `apps/api/app/main.py`, routers       | auth, валидация, quote/intents, read models                        |
| Telegram bot    | `apps/api/app/bot.py`                 | `/start`, menu button, webhook и inline DUEL                       |
| Chain worker    | `apps/api/app/chain_worker.py`        | finalized TON transactions → идемпотентные PostgreSQL projections  |
| Result notifier | `apps/api/app/notification_worker.py` | подтверждённая выплата → одна карточка в личные сообщения Telegram |
| PostgreSQL      | SQLAlchemy + Alembic                  | продуктовые данные, проекции, checkpoints и audit                  |
| Redis           | `nonce_store.py`, middleware, metrics | одноразовые challenge, rate limits и временная координация         |
| Contracts       | `contracts/bank`, `contracts/duel`    | финансовые правила, escrow, выплаты и recovery                     |
| Reverse proxy   | `deploy/apache`, `deploy/nginx`       | TLS, CSP, rate limits, static assets и API proxy                   |

## Главные потоки

### Запуск Mini App

1. Клиент ставит interaction/viewport guards.
2. Telegram bridge читается сразу или загружается асинхронно.
3. `initData` берётся из `Telegram.WebApp.initData`; desktop fallback читает исходный
   `tgWebAppData` из hash/query.
4. `POST /api/v1/auth/telegram` проверяет HMAC Bot API, duplicate keys, возраст, future skew и
   одноразовый digest.
5. API создаёт/обновляет `User`, записывает допустимый referral start param и выдаёт короткую
   подписанную bearer session.
6. Zustand параллельно загружает profile, BANK, DUEL и rating.
7. `duel_<code>` открывает проверенный invite; неподписанный `start_param` сам по себе не
   является авторитетным.

Bearer token хранится только в памяти модуля `api.ts`. При `401` один общий reauthentication
promise повторяет Telegram auth и повторяет только безопасный запрос.

### Привязка внешнего кошелька

1. Аутентифицированный пользователь запрашивает одноразовый TON proof payload.
2. TON Connect подписывает proof внешним кошельком.
3. API получает публичный ключ кошелька из TON, проверяет signature, origin, payload, timestamp,
   network и canonical address.
4. В PostgreSQL ровно один wallet пользователя становится active; пара `(network,address)`
   уникальна.

Proof не переводит средства и не подтверждает будущую транзакцию.
Поле `publicKey` в account-ответе TON Connect необязательно; при его отсутствии всё равно
нужны одноразовый challenge и валидная подпись под ключом, прочитанным из контракта кошелька.

### Финансовое действие

1. Клиент проверяет ввод и запрашивает preview/quote или action intent.
2. API проверяет intake switch, текущий контракт, verified wallet, лимиты, race constraints и
   создаёт `pending_*` запись.
3. API возвращает ограниченный по времени contract call; для direct DUEL — address-bound permit.
4. Клиент повторно проверяет context quote и сериализует Tolk message body.
5. TON Connect просит внешний кошелёк подписать и отправить.
6. UI остаётся pending: wallet callback не меняет финансовый статус.
7. Worker читает транзакции контракта в порядке logical time и принимает только успешные
   masterchain-finalized события.
8. Одна PostgreSQL transaction/savepoint применяет соответствующую BANK или DUEL projection.
9. Повторная доставка отбрасывается по уникальной event identity.

### Owner control

1. `/control` не инициализирует Telegram.
2. TON proof challenge имеет роль `control`, production origin и network.
3. Для session адрес должен совпасть с `LOOP_CONTROL_ADMIN_WALLET`; подготовка contract
   transaction дополнительно требует совпадения с живым owner выбранного контракта.
4. API выдаёт cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/control` на один час.
5. UI готовит BOC payload, а внешний owner wallet подписывает admin transaction.
6. Контракт повторно проверяет owner и reserve invariants.
7. Worker синхронизирует `ContractControl` и добавляет подтверждённый audit event.

Browser и API не могут выполнить admin действие без owner signature.

## Frontend

### Entrypoints

- `apps/web/src/main.tsx` выбирает surface по pathname.
- Mini App: `bootstrap.tsx` → `App.tsx`.
- Control: `control/bootstrap.tsx` → `control/ControlApp.tsx`.
- `/control/*` обслуживается тем же Vite bundle и SPA fallback, но загружает отдельные CSS и
  React tree.

### Состояние Mini App

`store.ts` хранит:

- `activeTab`: `duel | rating | bank | teams | profile`;
- profile и verified wallet;
- текущую BANK position и историю;
- offers, duels и открытый invite;
- rating и недельный обзор команд;
- onboarding/error/loading.

Активные BANK/DUEL состояния обновляются каждые пять секунд. Рейтинг на активной вкладке —
каждые двадцать секунд. Секрет завершённого DUEL удаляется из SecureStorage.

### Клиентская валидация

- Все основные API responses проверяются Zod-схемами.
- GET/auth запросы повторяются на `408/425/429/502/503/504`; мутации автоматически не
  повторяются.
- Transaction builder допускает только network `-3` или `-239`, требует точного совпадения
  network/contract/context с ответом API и ожидаемые quote fields.
- Browser mock включается только compile-time флагом и не умеет broadcast.

### Важные frontend-файлы

| Зона                      | Файл                                            |
| ------------------------- | ----------------------------------------------- |
| композиция приложения     | `apps/web/src/App.tsx`                          |
| API/session/retry         | `apps/web/src/api.ts`                           |
| глобальное состояние      | `apps/web/src/store.ts`                         |
| типы wire model           | `apps/web/src/types.ts`                         |
| Telegram bridge           | `apps/web/src/telegram.ts`                      |
| safe areas/keyboard       | `apps/web/src/viewport.ts`                      |
| запрет select/zoom/drag   | `apps/web/src/interactionGuards.ts`             |
| TON message builders      | `apps/web/src/ton.ts`                           |
| BANK                      | `apps/web/src/features/bank/BankScreen.tsx`     |
| DUEL                      | `apps/web/src/features/duel/DuelScreen.tsx`     |
| DUEL arena/result         | `apps/web/src/features/duel/DuelOrbit.tsx`      |
| wallet error classes      | `apps/web/src/errors.ts`                        |
| рейтинг                   | `apps/web/src/features/rating/RatingScreen.tsx` |
| команды                   | `apps/web/src/features/teams/TeamsScreen.tsx`   |
| профиль                   | `apps/web/src/components/ProfileScreen.tsx`     |
| control                   | `apps/web/src/control/ControlApp.tsx`           |
| глобальные стили Mini App | `apps/web/src/styles.css`                       |
| стили control             | `apps/web/src/control/control.css`              |

### Независимое полотно (за флагом)

`modules/pixels/` и `features/pixels/` образуют отдельный серверный режим. Состояние не проходит
через финансовый store или chain worker. Семь `pixel_*` таблиц добавляет миграция `20260928_0025`;
только они меняются при ходе. Блокировки пользователя и раунда сериализуют cooldown, владение,
очки и ревизию. Redis pub/sub ускоряет long poll, но не определяет результат.
Серверный cooldown — 0,5 секунды на пользователя (`modules/pixels/rules.py`); смена сессии или
раунда его не сбрасывает. Клиент получает интервал из снимка и отдельно соблюдает `ready_at`.
Контракты API и доверие описаны в [pixel-battle.md](../pixel-battle.md). По умолчанию режим
выключен и не создаёт раунды. Клиент изолирован error boundary. Telegram BackButton использует
стек с приоритетом, чтобы закрытие полотна возвращало обработчик прежнего экрана.

## HTTP API

Все пути ниже, кроме health/internal, имеют базу `/api/v1`.

### Identity и social

| Method   | Path                        | Назначение                                              |
| -------- | --------------------------- | ------------------------------------------------------- |
| `POST`   | `/auth/telegram`            | проверить initData и выдать bearer session              |
| `GET`    | `/me`                       | профиль, доступ S2, кошелёк, статистика, `duel_fee_bps` |
| `PATCH`  | `/me/settings`              | onboarding flags                                        |
| `POST`   | `/wallet/challenge`         | одноразовый TON proof payload                           |
| `POST`   | `/wallet/verify`            | проверить и активировать внешний wallet                 |
| `GET`    | `/onchain/contracts/{mode}` | live contract state + hash match                        |
| `GET`    | `/referrals`                | referral link, counts и reward history                  |
| `GET`    | `/rating`                   | вычисляемый season score, lists и pulse                 |
| `GET`    | `/teams/overview`           | сезон, своя команда и общий список                      |
| `GET`    | `/teams/search`             | поиск и постраничный список команд                      |
| `POST`   | `/teams`                    | создать команду                                         |
| `GET`    | `/teams/{slug}`             | команда, права и заявки                                 |
| `PATCH`  | `/teams/{slug}`             | оформление и режим вступления                           |
| `PUT`    | `/teams/{slug}/avatar`      | нормализовать и сохранить аватар                        |
| `DELETE` | `/teams/{slug}/avatar`      | удалить пользовательский аватар                         |
| `POST`   | `/teams/{slug}/join`        | войти или отправить заявку                              |
| `POST`   | `/teams/{slug}/share`       | Telegram-карточка приглашения                           |
| `GET`    | `/invites/{code}`           | preview прямого DUEL                                    |
| `POST`   | `/invites/{code}/accept`    | привязать invite к verified user wallet                 |

`GET /onchain/contract` — скрытый legacy alias текущего DUEL diagnostics.

В `/me` признак `season2_pilot` равен `app_open`. Комиссия новых заявок — `duel_fee_bps`.
Для закэшированных клиентов оставлено поле `plush_brick` с той же комиссией, нулевым
балансом и выключенными признаками. Запросов баланса нет. Маршрут проверки Jetton снят.

### BANK

| Method | Path                      | Назначение                                 |
| ------ | ------------------------- | ------------------------------------------ |
| `POST` | `/bank/positions/preview` | чистая математика суммы/цели/комиссии/газа |
| `POST` | `/bank/positions/quote`   | создать pending intent и contract call     |
| `GET`  | `/bank/limits`            | текущий лимит и следующая ступень          |
| `GET`  | `/bank/pulse`             | очередь, ближайшие выплаты и Волна         |
| `GET`  | `/bank/positions/current` | текущая активная position                  |
| `GET`  | `/bank/positions`         | история пользователя                       |

### DUEL

| Method | Path                                     | Назначение                              |
| ------ | ---------------------------------------- | --------------------------------------- |
| `POST` | `/duels/offers/quote`                    | создать AFK/direct/accept intent        |
| `GET`  | `/duels/offers`                          | offers пользователя                     |
| `GET`  | `/duels`                                 | duels пользователя                      |
| `POST` | `/duels/{duel_id}/boost-intent`          | context для дополнительного взноса      |
| `POST` | `/duels/{duel_id}/reveal-intent`         | BOC context для reveal                  |
| `POST` | `/duels/offers/{offer_id}/discard`       | удалить только доказанно unfunded quote |
| `POST` | `/duels/offers/{offer_id}/match-intent`  | подготовить найденную on-chain пару     |
| `POST` | `/duels/offers/{offer_id}/cancel-intent` | отмена открытого offer                  |
| `POST` | `/duels/offers/{offer_id}/expire-intent` | permissionless expiry offer             |
| `POST` | `/duels/{duel_id}/expire-intent`         | settlement/refund после reveal deadline |
| `GET`  | `/duels/offers/{offer_id}/preview`       | публичный preview прямого вызова        |
| `POST` | `/duels/offers/{offer_id}/share`         | prepared Telegram invitation            |

`POST /duels/quote` — скрытый legacy alias quote.

### Control

| Method   | Path                                         | Назначение                                 |
| -------- | -------------------------------------------- | ------------------------------------------ |
| `POST`   | `/control/challenge`                         | owner TON proof payload                    |
| `POST`   | `/control/session`                           | создать owner cookie                       |
| `GET`    | `/control/session`                           | проверить session                          |
| `DELETE` | `/control/session`                           | logout                                     |
| `GET`    | `/control/overview`                          | intake, metrics, live contracts и audit    |
| `GET`    | `/control/participants`                      | участники и подтверждённая статистика      |
| `GET`    | `/control/analytics`                         | серверная воронка и динамика 7/30/90 дней  |
| `GET`    | `/control/referral-payouts`                  | очередь реферальных выплат                 |
| `POST`   | `/control/referral-payouts/{id}/transaction` | перевод из live BANK treasury              |
| `POST`   | `/control/referral-payouts/{id}/confirm`     | проверка BOC, суммы и финальности TON      |
| `POST`   | `/control/referral-payouts/{id}/reject`      | отклонить ещё не подписанную заявку        |
| `PATCH`  | `/control/application`                       | maintenance/BANK/DUEL intake               |
| `POST`   | `/control/transactions`                      | подготовить owner-signed admin transaction |

### Result cards

| Method | Path                             | Назначение                                  |
| ------ | -------------------------------- | ------------------------------------------- |
| `GET`  | `/results`                       | последние карточки текущего пользователя    |
| `POST` | `/results/{id}/seen`             | больше не показывать карточку автоматически |
| `POST` | `/results/{id}/prepare`          | нативное сообщение для публикации Telegram  |
| `GET`  | `/results/cards/{public_id}.jpg` | публичный неизменяемый JPEG для Telegram    |

### Operational

- `GET /live` — процесс отвечает.
- `GET /ready` — PostgreSQL и Redis доступны.
- `GET /metrics` — bearer-protected Prometheus metrics; публичный nginx возвращает `404`.
- `POST /api/internal/duel-canary` — bearer-protected отчёт, который сервер перепроверяет в TON.
- Telegram webhook path конфигурируется и защищён secret-token header.

## PostgreSQL

Текущая Alembic head: `20260812_0024`.

### Shared

| Таблица                    | Назначение                                            |
| -------------------------- | ----------------------------------------------------- |
| `users`                    | Telegram identity и onboarding                        |
| `auth_exchanges`           | одноразовый digest принятого initData                 |
| `wallets`                  | доказанные адреса, один active wallet на user         |
| `referral_codes`           | один код на owner user                                |
| `referral_attributions`    | один inviter edge на invitee и qualification          |
| `referral_rewards`         | начисления, reservation request и proof выплаты       |
| `referral_payout_requests` | фиксированная очередь request → signature → TON proof |
| `chain_checkpoints`        | per-contract last LT и heartbeat                      |
| `application_control`      | durable intake switches                               |
| `contract_control`         | последняя проверенная admin-конфигурация контракта    |
| `admin_audit_events`       | prepared/applied/confirmed административные действия  |
| `result_cards`             | неизменяемые факты подтверждённых BANK/DUEL выплат    |
| `notification_outbox`      | идемпотентная доставка карточек и личных сигналов     |

### Teams bounded context

| Таблица                    | Назначение                                                 |
| -------------------------- | ---------------------------------------------------------- |
| `teams`                    | имя, описание, avatar JPEG/hash, owner и режим вступления  |
| `team_memberships`         | временной интервал членства и роль                         |
| `team_invites`             | хешированные короткоживущие приглашения                    |
| `team_join_requests`       | заявки и решение администратора                            |
| `team_seasons`             | недельные окна понедельник–понедельник по Москве           |
| `team_score_events`        | неизменяемые подтверждённые источники командной статистики |
| `team_season_stats`        | агрегат команды за сезон                                   |
| `team_member_season_stats` | агрегат участника внутри команды                           |

Один пользователь имеет не более одного активного членства, а команда — ровно одного активного
владельца. Основной `flow_nano` растёт только от подтверждённого principal BANK. Событие
прикрепляется к членству, действовавшему в момент транзакции. Уникальный `source_key` защищает от
повторного начисления; фоновая сверка восстанавливает социальную проекцию отдельно от финансовой.
`tag` и `mark` сохранены как внутренние compatibility/fallback поля, но не предлагаются
пользователю. Цветной JPG/PNG/WebP до 5 МБ нормализуется сервером в квадратный JPEG 512×512;
публичный URL версионируется hash и поддерживает ETag.

### BANK bounded context

| Таблица             | Назначение                               |
| ------------------- | ---------------------------------------- |
| `bank_positions`    | intent + проверенная очередь/прогресс/tx |
| `bank_payouts`      | одна подтверждённая выплата на position  |
| `bank_chain_events` | идемпотентные декодированные события     |

Один wallet может иметь только одну position в активных состояниях. `(network, contract,
position_id)`, `(network, contract, query_id)` и event identity уникальны.

### DUEL bounded context

| Таблица             | Назначение                                                 |
| ------------------- | ---------------------------------------------------------- |
| `duel_offers`       | intent, ставка, commitment, mode, reservation и funding tx |
| `duels`             | matched pair и terminal state                              |
| `duel_players`      | связь duel ↔ offer/user/wallet                             |
| `duel_commits`      | подтверждённый commitment tx                               |
| `duel_boosts`       | подтверждённые дополнительные взносы и resulting chance    |
| `duel_reveals`      | подтверждённый reveal tx                                   |
| `duel_settlements`  | одна terminal settlement на duel                           |
| `duel_chain_events` | идемпотентные события                                      |
| `duel_invitations`  | Telegram code, invite ID и bound accepted wallet           |

Один wallet может иметь только один активный offer. Matchmaking использует row lock и
`SKIP LOCKED`; reservation deadline повторно проверяется при funding. Общий helper
`modules/duel/reservations.py` под `FOR UPDATE` атомарно истекает unfunded quote, освобождает
зарезервированный AFK-counter и возвращает direct invitation из `funding` в `accepted`, если
живого quote больше нет.

Миграция `20260721_0004_split_bank_duel.py` архивирует старые универсальные cycle-таблицы как
`legacy_*`; эти строки нельзя интерпретировать как текущую финансовую историю.

## Рейтинг как read model

`rating.py` на каждый запрос:

1. строит UTC-окно текущего календарного месяца;
2. считает `BankPayout`, `DuelSettlement`, своевременные `DuelReveal`, misses и qualified
   referrals;
3. вычисляет score с нулевым floor и reliability;
4. загружает только затронутых users;
5. сортирует leaderboard и строит referral circle;
6. отдельно вычисляет live pulse.

Нет таблицы `scores`, фонового начисления или клиентских points.

## Конкурентность и идемпотентность

- Partial unique indexes заранее ограничивают активную BANK position и DUEL offer.
- Quote path блокирует invitation/counter rows и освобождает истёкшие reservations.
- Неоднозначный ответ TON Connect не вызывает `/discard`: клиент хранит pending funding 330
  секунд, опрашивает проекцию каждые 2 секунды и восстанавливает проверку после перезапуска.
- Только явный `UserRejectsError` безопасно удаляет quote сразу. Worker очищает quote после
  `expires_at` или шестиминутного stale cutoff; подтверждённое TON-событие всё равно старше БД.
- Chain event identity: `(network, account, lt, tx_hash, event_index)`.
- Worker начинает с `checkpoint.last_lt - 1`, поэтому безопасно перечитывает границу.
- Каждый event применяется под nested savepoint; исключение не продвигает checkpoint.
- Неполные authoritative данные дают `RETRY` и блокируют продвижение данного контракта.
- Неуспешные или посторонние транзакции дают `IGNORED`.
- Permissionless on-chain entity без app user должна индексироваться безопасно.
- Терминальные события закрывают и проекцию верхнего уровня: no-reveal `ExpireDuel` переводит
  `Duel.state` в `refunded`, иначе дуэль навсегда остаётся overdue в мониторинге. Settlement-строка
  при возврате не создаётся: возврат не является завершённым дуэлем и не даёт очков рейтинга.

## Failure model

| Сбой                              | Поведение                                                |
| --------------------------------- | -------------------------------------------------------- |
| Telegram SDK медленный            | bridge загружается асинхронно, есть URL fallback         |
| Toncenter недоступен              | intent остаётся pending, worker retry с backoff          |
| wallet callback без блока         | pending сохраняется и сверяется с проекцией              |
| явный отказ пользователя          | quote discard + атомарное освобождение reservation       |
| неоднозначная SDK/transport error | не discard; poll до подтверждения или безопасного expiry |
| malformed/failed tx               | событие не применяется                                   |
| masterchain finality отсутствует  | checkpoint останавливается до повторной проверки         |
| projection exception              | savepoint rollback, повтор безопасен                     |
| worker restart                    | продолжение с durable checkpoint                         |
| stale BANK intent                 | через 15 минут → `failed`                                |
| stale DUEL funding                | expiry/6 минут → `expired`, counter освобождается        |
| stale AFK reservation             | возвращается в `open`                                    |
| abandoned direct quote            | invitation `funding → accepted`, можно повторить         |
| Redis недоступен при rate limit   | production mutation fail-closed с `503`                  |
| contract code hash mismatch       | API/worker production startup fail                       |

## Configuration

Все ключи описаны без значений в `.env.example`.

| Категория      | Примеры                                           |
| -------------- | ------------------------------------------------- |
| runtime        | app env, log level, database, Redis               |
| Telegram       | bot identity, webhook secret, auth age            |
| sessions       | user/control TTL, owner wallet, public origin     |
| TON            | network, provider URL/key, addresses/code hashes  |
| BANK           | fee fallback, gas и зеркало maturity limit        |
| DUEL           | fee fallback, signer pair, TTL, gas, boost limits |
| monitoring     | metrics token, canary age/balance thresholds      |
| infrastructure | PostgreSQL, Redis, domain, ACME                   |
| web build      | API base, manifest URL, compile-time mock flag    |

Production validator требует HTTPS, один exact CORS origin, сильные secrets, два адреса/хеша
контрактов, owner wallet и совпадающую Ed25519 key pair. Testnet `-3` поддерживается для
разработки и canary; пользовательский production работает в mainnet `-239` и дополнительно
требует mainnet flag, совпадающее release evidence, canary и ограниченные launch caps. Текущий
release использует опубликованный `self_reviewed` path, а не независимый внешний аудит.

## Security boundaries

- CORS allowlist и exact Origin для API mutations.
- Production rate limit: auth `20/min`, остальные mutations `120/min`; nginx имеет дополнительный
  внешний rate limit.
- User sessions подписаны и ограничены TTL.
- Control cookie недоступна JavaScript и не отправляется вне control API path.
- TON Connect telemetry выключена; CSP содержит release-pinned allowlist wallet bridges.
- Контейнеры API/worker read-only, без capabilities и с `no-new-privileges`.
- API docs отключены в production.
- Логи не должны содержать secrets, initData, proofs или персональные платёжные данные.
