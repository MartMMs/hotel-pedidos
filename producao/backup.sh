#!/bin/sh
# Uma cópia do banco ao ligar e outra a cada 24 h; guarda 30 dias.
umask 077
while :; do
  arq=/backups/hotel-$(date +%F-%H%M%S).dump
  # Só vira .dump depois de completa, e só apaga as antigas se a nova deu certo.
  if pg_dump -Fc hotel > "$arq.tmp" && mv "$arq.tmp" "$arq"; then
    echo "Backup feito: $arq"
    find /backups -name '*.dump' -mtime +30 -delete
    sleep 86400
  else
    echo "BACKUP FALHOU, nova tentativa em 10 minutos" >&2
    rm -f "$arq.tmp"
    sleep 600
  fi
done
