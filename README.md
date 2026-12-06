# 🎮 School Games MCP Server

Сборник из **10 игр** для игры с **ChatGPT** через MCP (Streamable HTTP). Работает даже с телефона в школе: все секреты (корабли бота, слова, мины, колода карт) хранятся на сервере, чтобы ChatGPT не путал ходы и не подсматривал.

## Что внутри (10 игр)

### Настолки и дуэли
1. **Морской бой 10×10** (`battleship_start`, `battleship_move`) — авторасстановка флота, умный бот или выстрелы от ChatGPT.
2. **Крестики-нолики 3×3 и Гомоку 5-в-ряд** (`board_start`, `board_move`) — 3×3 / 10×10 / 15×15 против бота или ChatGPT.
3. **Шахматы** (`chess_start`, `chess_move`, `chess_legal_moves`) — полная проверка правил (`chess.js`), рокировка/взятие на проходе/превращения, игра против бота или ChatGPT.
4. **Блэкджек / 21 очко** (`blackjack_start`, `blackjack_action`) — банк 1000 🪙, ставки, `hit` / `stand` / `double`, скрытая карта дилера.
5. **Сапёр** (`minesweeper_start`, `minesweeper_action`) — `easy` / `medium` / `hard`, первый клик всегда безопасный, флажки и `chord`.

### Словесные и на смекалку
6. **5 букв / Wordle** (`wordle_start`, `wordle_guess`) — 2 500+ русских и 3 700+ английских слов с антиповтором + режим `custom_secret`, где ChatGPT сам загадывает слово.
7. **Виселица** (`hangman_start`, `hangman_guess`) — 6 категорий + общий словарь (3 000+ существительных) + `custom_secret` от ChatGPT.
8. **Быки и коровы** (`bulls_start`, `bulls_guess`) — угадай число из 4 или 5 уникальных цифр (+ `custom_secret`).
9. **Викторина** (`quiz_start`, `quiz_answer`) — встроенный банк вопросов + режим `custom_questions`, где ChatGPT придумывает бесконечные квизы на любую тему!

### Карманная D&D RPG
10. **Текстовая RPG** (`rpg_new_character`, `rpg_roll`, `rpg_combat_start`, `rpg_combat_action`, `rpg_update`) — ChatGPT ведёт сюжет как Мастер, а сервер хранит HP/MP/золото/инвентарь/квесты, считает честные броски кубиков `d20` и проводит пошаговые бои.

> На случай перезапуска контейнера каждая игра выдаёт `save_code` (`SG1_...`) — ChatGPT сможет восстановить партию командой `games_restore_save`.

---

## Быстрый деплой на бесплатный Render

1. Зайди на [render.com](https://render.com) → **New +** → **Blueprint** (или **Web Service**).
2. Выбери этот GitHub-репозиторий (`school-games-mcp-server`).
3. Если через **Blueprint** (`render.yaml` подтянется сам) — просто нажми **Apply**.
   Если вручную через **Web Service**:
   - **Runtime:** `Node`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
   - **Health Check Path:** `/health`
4. После деплоя получишь URL вида `https://school-games-mcp.onrender.com`.

### Настройка аптайм-бота (чтобы не засыпал)
В UptimeRobot / BetterStack / cron-job.org добавь HTTP-монитор раз в **5–10 минут** на:
```
https://<твой-сервис>.onrender.com/health
```
Поддерживаются и `GET`, и `HEAD` запросы.

---

## Подключение к ChatGPT

1. В ChatGPT открой **Settings → Connectors / Apps → Developer Mode → Create / Add custom MCP server** (название в интерфейсе зависит от версии ChatGPT).
2. Укажи:
   - **Name:** `School Games`
   - **MCP Server URL:** `https://<твой-сервис>.onrender.com/mcp`
   - **Authentication:** `No Authentication` (если нужен пароль — добавь переменную окружения `MCP_AUTH_TOKEN` на Render и передавай Bearer-токен).
3. В новом чате включи этот коннектор и напиши:
   > «Запусти список игр и давай сыграем в Морской бой / D&D RPG / 5 букв!»

---

## Локальный запуск и тесты

```bash
npm install
npm test
npm run build
npm start
```
