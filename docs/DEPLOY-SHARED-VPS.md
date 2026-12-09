# Демо на общем VPS

Каталог: /var/www/wintermagicpotter/Winter-magic. Домен: wintermagicpotter.ru. Версия исходников: 531d734.

Используйте только docker compose -f compose.vps.yml. Обычный compose.yml запускает Caddy на уже занятых портах 80/443.
APP_MODE=demo и TELEGRAM_ENABLED=false закреплены непосредственно в compose. Приложение: 127.0.0.1:3100; PostgreSQL не публикует порт. Том: wintermagic-demo_postgres_data. Секреты созданы на VPS в .env с правами 0600.

## Проверки и обслуживание

Из каталога проекта:

    docker compose -f compose.vps.yml ps
    docker compose -f compose.vps.yml logs --tail=50 app worker
    docker compose -f compose.vps.yml run --rm -T ops npm run db:migrate
    docker compose -f compose.vps.yml run --rm -T ops npm run db:seed
    curl http://127.0.0.1:3100/api/health
    docker compose -f compose.vps.yml exec -T db psql -U winter -d winter -c 'SELECT 1;'

В деморежиме health не проверяет БД. Демоинтерфейс использует вымышленные заказы, реальные бронирования не записываются. Транзакционные тесты запускаются в отдельной временной winter_test через сервис test-db.

## Бэкап

    umask 077
    mkdir -p /var/www/wintermagicpotter/deploy-state/backups
    docker compose -f compose.vps.yml exec -T db pg_dump -U winter -d winter -Fc > /var/www/wintermagicpotter/deploy-state/backups/winter-demo.dump

Общий scripts/backup.sh рассчитан на compose.yml; для этого VPS используйте команды выше. Не выполняйте down -v или глобальный prune.

## HTTPS после обновления DNS

Конфигурация: /etc/nginx/sites-available/wintermagicpotter. ACME webroot: /var/www/wintermagicpotter/acme.
Сначала убедитесь, что A-запись домена указывает на 64.188.98.42 и нет неправильной AAAA-записи. Получайте сертификат через certbot certonly --webroot только для wintermagicpotter.ru. Добавляйте TLS и перенаправление HTTP только в конфигурацию этого домена. Проверяйте nginx -t перед graceful reload.

Старые контейнеры, Docker volumes, конфигурации сайтов и VPN не изменять. Переход в live и реальная отправка сообщений — только по отдельной команде владельца.
## Автодеплой

При пуше в master GitHub Actions собирает образы, запускает тесты и передаёт
образы на VPS по SSH. Статус обновления виден во вкладке Actions. Ручной
повтор доступен через Run workflow.

На сервере /usr/local/sbin/wintermagic-demo-deploy применяет миграции и
обновляет demo app и worker. Перед миграцией он сохраняет копию базы. Если
приложение не запустилось, скрипт восстанавливает предыдущие образы. Схема
должна оставаться совместимой с предыдущей версией приложения.

Текущие теги находятся в deploy-state/autodeploy/active.yml. Для ручного
управления после первого деплоя добавляйте этот файл вторым аргументом -f.
