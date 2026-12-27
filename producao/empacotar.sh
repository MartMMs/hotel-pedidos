#!/usr/bin/env bash
# Gera pedidos-hotel.tar.gz na raiz do projeto, para levar ao computador do hotel. Sem dados e sem senhas.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd server && npm test >/dev/null) || { echo "Os testes falharam: rode npm test em server/"; exit 1; }
(cd web && npm run build)
tar czf pedidos-hotel.tar.gz --owner=0 --group=0 --exclude='*.test.ts' --exclude=empacotar.sh \
  --transform='s,^producao/,,;s,^,pedidos-hotel/,' \
  producao/{docker-compose.yml,https.yml,instalar.sh,backup.sh,restaurar.sh,LEIA-ME.md} server/{*.ts,package.json,node_modules} db web/dist web/src/avisos.ts
ls -lh pedidos-hotel.tar.gz
