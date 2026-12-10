# Развёртывание на AlmaLinux 8

Проект запускается в Linux-контейнерах Node.js 24 и PostgreSQL 17. Системный Node.js на AlmaLinux устанавливать не требуется. Нужны Docker Engine, Compose plugin, домен и доступ к портам 80/443. На VPS желательно не менее 2 ГБ RAM; сборка может потребовать больше памяти.

Местоположение вашего VPS пока не подтверждено. До запуска реальных продаж подтвердите, что сервер, БД, резервные копии и логи размещены в РФ.

## 1. Подготовка ОС

Ниже — команды для выделенного VPS. Если Docker, nginx, Apache или другие сайты уже используются, сначала проверьте существующую конфигурацию и занятость 80/443. Не удаляйте действующие контейнеры, данные или пакеты ради этой инструкции.

```bash
cat /etc/almalinux-release
sudo ss -ltnp
sudo dnf install -y dnf-plugins-core
sudo dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo dnf install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

Если установщик сообщает конфликт с podman-docker или устаревшими пакетами, разрешите его с учётом уже работающих сервисов. Не отключайте SELinux. Для Caddyfile в compose задана метка :Z, остальные данные хранятся в Docker volumes.

Откройте HTTP/HTTPS, сохранив доступ SSH:

```bash
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --permanent --add-port=443/udp
sudo firewall-cmd --reload
```

Если firewalld не установлен или не используется, настройте эквивалентные правила действующего firewall и панели провайдера. PostgreSQL и приложение не публикуют порты наружу.

Ориентиры: [установка Docker через RPM-репозиторий](https://docs.docker.com/engine/install/centos/), [Compose plugin](https://docs.docker.com/compose/install/linux/). Проверьте доступность поддерживаемых пакетов именно для вашей версии AlmaLinux; инструкция не предполагает отключения проверок подписей или безопасности.

## 2. Загрузка проекта

Перенесите исходники в /opt/winter-magic через Git или SFTP. Не загружайте node_modules, .next, локальные .env, тестовые артефакты и резервные копии.

```bash
cd /opt/winter-magic
cp .env.example .env
chmod 600 .env
```

Откройте .env в редакторе и задайте:

```dotenv
APP_MODE=demo
DOMAIN=your-domain.ru
APP_URL=https://your-domain.ru
POSTGRES_USER=winter
POSTGRES_DB=winter
POSTGRES_PASSWORD=YOUR_RANDOM_HEX_PASSWORD
DATABASE_URL=postgresql://winter:YOUR_RANDOM_HEX_PASSWORD@db:5432/winter?schema=public
TRUST_PROXY=true
```

your-domain.ru — пример, замените своим доменом. Для пароля БД и каждого из TOKEN_SECRET, RATE_LIMIT_SECRET, CRON_SECRET используйте отдельное значение openssl rand -hex 32. Hex-пароль не требует URL-кодирования в DATABASE_URL.

Не публикуйте .env и не отправляйте его содержимое в чат. Секреты задаются на VPS. Docker compose подставляет строку БД из POSTGRES_*; DATABASE_URL нужен также для ручного запуска скриптов.

Создайте A-запись домена на IPv4 VPS. Если публикуете AAAA, убедитесь в рабочем IPv6. Не направляйте домен через иностранный proxy/CDN без оценки передачи данных.

## 3. Сборка, миграции, запуск демоверсии

Все команды ниже запускаются из /opt/winter-magic. Если пользователь не имеет доступа к Docker, добавьте sudo перед docker; доступ к Docker фактически даёт административные права.

```bash
docker compose build app worker ops
docker compose up -d db
docker compose run --rm ops npm run db:migrate
docker compose run --rm ops npm run db:seed
docker compose up -d app worker caddy
docker compose ps
```

Caddy автоматически получит и продлит TLS-сертификат для указанного домена при доступных DNS и портах. [Требования автоматического HTTPS](https://caddyserver.com/docs/automatic-https).

Откройте https://ВАШ-ДОМЕН/ и https://ВАШ-ДОМЕН/admin. В деморежиме кабинет показывает только тестовые заказы. Проверьте https://ВАШ-ДОМЕН/api/health.

Если перед сайтом уже работает другой reverse proxy, используйте его для TLS и передачи запросов в приложение, не запускайте второй сервер на занятых портах. Обязательно перезаписывайте X-Real-IP и сохраняйте Origin. Не включайте журналирование URL защищённых заказов.

## 4. Подготовка продаж

Заполните src/config/event.ts и src/config/legal.ts. Утвердите правовые документы, условия оплаты и возврата, реквизиты, дату и адрес. Сохраните утверждённую версию документов отдельно. Повторите сборку ops после изменения исходников.

```bash
docker compose build app worker ops
docker compose run --rm ops npm run db:seed
docker compose run --rm ops npm run admin:create
docker compose run --rm ops npm run admin:create
```

Каждая команда admin:create интерактивно запрашивает отдельный логин и скрытый пароль. Не используйте флаг -T: для ввода нужен терминал.

В .env подтвердите только реально выполненные проверки:

```dotenv
LEGAL_REVIEWED=true
PAYMENTS_REVIEWED=true
RU_HOSTING_CONFIRMED=true
DATA_PROTECTION_READY=true
```

```bash
docker compose run --rm ops npm run check:launch
```

После успешной проверки установите APP_MODE=live и примените:

```bash
docker compose up -d --force-recreate app worker
```

Проверьте авторизацию обоих организаторов, небольшое реальное бронирование с согласия участника, поступление перевода, ручное подтверждение, билет и отметку на входе. Не используйте вымышленные платежи в рабочей БД.

## 5. Telegram для обработки заявок

До утверждения обработки данных оставляйте интеграцию выключенной. Организатор открывает личный чат с ботом и нажимает «Запустить». В TELEGRAM_CHAT_ID укажите его числовой ID и добавьте этот же ID в TELEGRAM_ALLOWED_IDS. Используйте секрет webhook длиной не менее 32 символов. Настройте и зарегистрируйте бота до запуска реальных заявок:

```bash
docker compose run --rm ops npm run bot:webhook
docker compose up -d --force-recreate app worker
```

Скрипт регистрирует /api/telegram на адресе APP_URL с секретным заголовком. Бот показывает имя, телефон, профиль Telegram и состав заявки только в настроенном личном чате. Организатор сверяет перевод в банке и нажимает «Одобрить». Билет отправляется гостю вручную по ссылке из кабинета.

## 6. Резервные копии и обслуживание

```bash
bash scripts/backup.sh
```

Скрипт создаёт pg_dump custom-format с правами доступа согласно umask 077. Архив содержит персональные данные. Храните его на защищённом носителе в РФ, ограничьте доступ, при необходимости применяйте шифрование. Срок и расписание резервирования определяет организатор; автоматического бессрочного хранения не задано.

Проверяйте восстановление сначала в отдельной БД:

```bash
docker compose exec db sh -c 'createdb -U "$POSTGRES_USER" winter_restore_check'
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d winter_restore_check --no-owner' < backups/CHOSEN_BACKUP.dump
```

Замените CHOSEN_BACKUP.dump конкретным проверенным архивом. Это не команда восстановления поверх рабочей базы. После проверки организуйте удаление тестовой копии по принятому порядку.

Следите за свободным диском, healthcheck, сертификатом, неотправленными Notification (attempts >= 8), обращениями DataRequest и версиями зависимостей. Worker запускает обслуживание раз в минуту. Не включайте логи тела HTTP-запросов, SQL-параметров и секретных URL.

## 7. Обновление

1. Создать и проверить резервную копию.
2. Получить проверенную версию исходников.
3. Собрать образы.
4. Применить совместимые миграции.
5. Перезапустить приложение и worker.
6. Проверить healthcheck и сценарии.

```bash
docker compose build app worker ops
docker compose run --rm ops npm run db:migrate
docker compose up -d app worker caddy
```

Не запускайте docker compose down -v на рабочем проекте: это уничтожит том PostgreSQL. Для остановки достаточно docker compose stop. План отката кода согласуйте с совместимостью миграций и заранее проверенной резервной копией.
