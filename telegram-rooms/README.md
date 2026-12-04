# Свободные аудитории РГГУ

Telegram-бот и мини-приложение для поиска свободных аудиторий по расписанию РГГУ. Можно выбрать дату, пару, корпус и вместимость, отсортировать аудитории по номеру или посмотреть все свободные пары за день. Результаты загружаются группами по 12 аудиторий. При ошибке загрузки расписания аудитория учитывается в числе записей без данных.

## Запуск своей копии

Понадобятся Node.js LTS с npm, аккаунт Cloudflare и собственный бот, созданный через @BotFather.

1. В терминале открой папку с этим README. В wrangler.jsonc укажи имя своего Worker в поле name.
2. Выполни команды для входа в Cloudflare и публикации.

   ~~~powershell
   npx.cmd wrangler@4 login
   npx.cmd wrangler@4 deploy
   ~~~

3. Добавь секреты. Для BOT_TOKEN введи токен от BotFather. Для WEBHOOK_SECRET используй случайную строку длиной 32–256 символов из латинских букв, цифр, дефисов и подчёркиваний. Сохрани значение для следующего шага.

   ~~~powershell
   npx.cmd wrangler@4 secret put BOT_TOKEN
   npx.cmd wrangler@4 secret put WEBHOOK_SECRET
   ~~~

4. В Windows запусти скрипт подключения. По запросу введи HTTPS-адрес Worker с окончанием workers.dev, токен и тот же WEBHOOK_SECRET.

   ~~~powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\connect.ps1
   ~~~

5. Отправь боту /start в личном чате и нажми «Найти аудиторию». Мини-приложение доступно по пути /app. Worker получает сообщения Telegram по пути /telegram.
