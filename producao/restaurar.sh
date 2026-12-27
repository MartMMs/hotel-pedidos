#!/usr/bin/env bash
# Troca os dados atuais pelos de um backup: ./restaurar.sh backups/hotel-AAAA-MM-DD-HHMMSS.dump
set -euo pipefail
cd "$(dirname "$0")"
umask 077
[ -f "${1:-}" ] || { echo "Uso: ./restaurar.sh ARQUIVO.dump"; ls -1t backups/*.dump 2>/dev/null | head; exit 1; }
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -qAt -U hotel "$@" </dev/null; } # sem isto engole o SIM digitado

# Primeiro num banco à parte: arquivo estragado não encosta nos dados atuais.
sql -d postgres -c 'DROP DATABASE IF EXISTS hotel_novo' -c 'CREATE DATABASE hotel_novo'
docker compose exec -T db pg_restore --exit-on-error --no-owner -U hotel -d hotel_novo < "$1" || { echo "Arquivo com problema. Nada foi mudado."; exit 1; }
[ "$(sql -d hotel_novo -c "SELECT to_regclass('migracoes') IS NOT NULL")" = t ] || { echo "Backup de uma versão antiga demais. Nada foi mudado."; exit 1; }

echo "No arquivo: $(sql -d hotel_novo -c "SELECT count(*) || ' pedidos, o último de ' || COALESCE(to_char(max(criado_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), '-') FROM pedidos")"
echo "Agora:      $(sql -d hotel -c "SELECT count(*) || ' pedidos, o último de ' || COALESCE(to_char(max(criado_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), '-') FROM pedidos")"
read -rp "Trocar os dados atuais pelos do arquivo? Digite SIM: " r
[ "$r" = SIM ] || { echo "Nada foi mudado."; exit 1; }

docker compose stop app backup
arq=backups/antes-de-restaurar-$(date +%F-%H%M%S).dump
docker compose exec -T db pg_dump -U hotel -Fc hotel > "$arq" || { rm -f "$arq"; docker compose start app backup; echo "Não consegui guardar os dados atuais. Nada foi mudado."; exit 1; }
sql -d postgres -c 'DROP DATABASE hotel WITH (FORCE)' -c 'ALTER DATABASE hotel_novo RENAME TO hotel'
docker compose up -d --wait --wait-timeout 120 app backup
echo "Restaurado. Os dados de antes ficaram em $arq"
