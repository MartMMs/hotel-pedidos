# Pedidos do Hotel: instalação no computador do hotel

## Antes
1. **Docker** instalado, com o Compose. Confira: `docker compose version`. Guia oficial: https://docs.docker.com/engine/install/
2. **Docker ligando junto com o computador:** `sudo systemctl enable --now docker`
3. **Computador sem suspender:** `sudo systemctl mask sleep.target suspend.target hibernate.target`
4. **Endereço fixo na rede:** no roteador, reserve o IP deste computador. Se o IP mudar, os celulares perdem o sistema.
5. Na BIOS, se houver, ligue a opção de **voltar sozinho depois de queda de energia**.

## Instalar
```bash
tar xzf pedidos-hotel.tar.gz
cd pedidos-hotel
./instalar.sh
```
No fim aparece o endereço para abrir nos celulares. Se pedir permissão, use `sudo ./instalar.sh`.

**Logo depois:** entre com `admin` e `@Mudar123` e troque a senha. Até lá, qualquer pessoa na rede consegue entrar.

Se o celular não abrir e o computador usar o firewall `ufw`: `sudo ufw allow 3000/tcp`.

## Trazer usuários, limites e pedidos do computador antigo
Lá, na pasta do projeto, com o sistema parado:
```bash
docker compose exec -T db pg_dump -U hotel -Fc hotel > levar.dump
```
Copie o `levar.dump` para cá (pendrive), rode `./restaurar.sh levar.dump` e depois apague o arquivo do pendrive: ele tem os dados do hotel. As senhas continuam as mesmas. Não use mais o sistema antigo.

## Atualizar
Copie o pacote novo para a pasta que contém `pedidos-hotel` e repita os três comandos de **Instalar**. Antes de trocar, ele guarda uma cópia do banco. O sistema fica fora do ar por menos de um minuto.

## Backup
- Todo dia, e sempre que o sistema liga, uma cópia vai para `backups/`. Ficam 30 dias.
- **Copie essa pasta para fora deste computador** (pendrive ou pasta de rede) toda semana. Se o disco queimar, os backups daqui vão junto.
- Conferir: `docker compose logs --tail 5 backup`
- Voltar um backup: `./restaurar.sh backups/ARQUIVO.dump`

## Problemas
| O que fazer | Comando |
|---|---|
| Ver se está de pé | `docker compose ps` |
| Ver erros | `docker compose logs --tail 50 app` |
| Reiniciar | `docker compose restart app` |
| Desligar / ligar | `docker compose stop` / `docker compose start` |

**Nunca rode `docker compose down -v`:** apaga todos os pedidos. Guarde também o arquivo `.env`: ele tem a senha do banco.

## HTTPS (falta só o certificado)
Sem HTTPS o sistema funciona na rede do hotel, mas não avisa com a tela apagada, não abre sem conexão, e as senhas passam abertas no Wi-Fi. Use só na rede interna, nunca na dos hóspedes nem aberto para a internet.

**1. Mande para quem cuida do domínio** (troque o IP):

> Preciso de um endereço para um sistema interno do hotel. Ele não vai ficar aberto para a internet.
> 1. Criar o registro DNS tipo A `pedidos` apontando para `192.168.X.X` (IP interno).
> 2. Um certificado para esse endereço, em dois arquivos: `fullchain.pem` e `privkey.pem`. Se já existir um certificado curinga do domínio, serve.
> 3. Se não houver, em que empresa fica o DNS? O Let's Encrypt é grátis e valida por um registro TXT em `_acme-challenge.pedidos`, renovado a cada 2 a 3 meses. O ideal é uma chave de API que altere só esse registro.
> 4. Liberar a saída deste computador, porta 443, para `fcm.googleapis.com`, `web.push.apple.com`, `updates.push.services.mozilla.com` e `*.notify.windows.com` (avisos nos celulares).

**2. Ligar:** ponha os dois arquivos na pasta `certificado/` e rode `./instalar.sh`. Deve aparecer `HTTPS na porta 3443`: é a porta interna, nos celulares é só `https://pedidos.SEUDOMINIO`. Com o firewall `ufw`: `sudo ufw allow 443/tcp`.

**3. Em cada celular:** abra o endereço novo, entre, toque na engrenagem e em **Ligar avisos**. No iPhone (iOS 16.4 ou mais novo), antes: Compartilhar → **Adicionar à Tela de Início**, e abra pelo ícone.

**4. Quando todos estiverem no endereço novo,** feche o antigo: no `.env`, troque para `PORTA=127.0.0.1:3000` e rode `./instalar.sh`.

**Renovar:** troque os dois arquivos na mesma pasta. O sistema relê sozinho em até 12 horas, ou na hora com `docker compose restart app`.
