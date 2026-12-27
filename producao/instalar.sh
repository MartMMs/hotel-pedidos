#!/usr/bin/env bash
# Instala ou atualiza. Pode rodar de novo quantas vezes quiser: não apaga pedidos.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1 || {
  echo "Não consegui usar o Docker. Confira se ele está instalado e ligado, ou rode com sudo."; exit 1; }

mkdir -p backups certificado
chown "$(stat -c %u:%g .)" backups certificado
if [ ! -f .env ]; then
  echo "SENHA_BANCO=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
DONO=$(stat -c %u:%g .)
PORTA=${PORTA:-3000}" > .env
fi
sed -i '/^COMPOSE_FILE=/d' .env
if [ -f certificado/fullchain.pem ]; then
  # Certificado errado não pode derrubar o sistema: o app avisa no registro e segue só com HTTP.
  [ -f certificado/privkey.pem ] || { echo "Falta certificado/privkey.pem. Nada foi mudado."; exit 1; }
  echo "COMPOSE_FILE=docker-compose.yml:https.yml" >> .env
fi

if [ -n "$(docker compose ps -q --status running db)" ]; then
  echo "Já instalado: guardando uma cópia antes de atualizar..."
  arq=backups/antes-$(date +%F-%H%M%S).dump
  docker compose exec -T db pg_dump -U hotel -Fc hotel > "$arq" || { rm -f "$arq"; echo "A cópia falhou. Nada foi atualizado."; exit 1; }
fi

echo "Ligando (na primeira vez baixa cerca de 200 MB)..."
docker compose up -d --wait --wait-timeout 60 db
# Os arquivos entram por pasta: sem recriar, o app continuaria na versão antiga.
if ! docker compose up -d --wait --wait-timeout 120 --force-recreate app backup; then
  docker compose logs --tail 30 app; echo "O sistema não ligou. Mande as linhas acima para quem cuida dele."; exit 1
fi
echo "Pronto: http://$(hostname -I | cut -d' ' -f1):$(docker compose port app 3000 | sed 's/.*://')"
docker compose logs app 2>&1 | grep -E 'HTTPS|certificado' | tail -1 || true
systemctl is-enabled docker >/dev/null 2>&1 || echo "ATENÇÃO: o Docker não liga junto com o computador. Rode: sudo systemctl enable docker"
