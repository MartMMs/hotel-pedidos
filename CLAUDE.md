# CLAUDE.md

PWA de pedidos internos do hotel entre recepção, governança (operador) e lavanderia. Substitui o grupo de WhatsApp. Código, nomes e mensagens em português; responder em pt-BR. Uso, papéis e senha inicial: ver `README.md`.

## Estrutura

- `server/server.ts`: Express 5 + `pg` (SQL direto, sem ORM). Login, usuários, pedidos, limites, itens, rouparia e tempo real (SSE em `/api/eventos`). Também serve `web/dist`.
- `server/regras.ts`: regras puras, sem banco: quem pode fazer o quê e transições de status. Regra nova entra aqui, com teste em `regras.test.ts`.
- `db/*.sql`: esquema e dados iniciais, em ordem numérica.
- `web/src/`: React 19 + Vite + Tailwind 4. Uma tela por papel (`Recepcao`, `Operador`, `Lavanderia`, `Admin`); estado e chamadas em `store.tsx` e `api.ts`; botão, campo e aviso comuns em `ui.tsx`; quem é chamado e por quê em `avisos.ts` (testado em `server/avisos.test.ts`), som e faixa em `Alertas.tsx`; cores em `index.css`.

O Node roda os `.ts` do servidor direto, sem compilar: usar só tipos apagáveis (nada de `enum` ou parâmetro-propriedade) e importar com a extensão `.ts`.

## Comandos

- Banco: `docker compose up -d` (Postgres na porta 5434)
- Servidor: `cd server && PORT=3000 npm start`
- Testes: `cd server && npm test`
- Tela: `cd web && npm run build` (checa os tipos e gera `web/dist`; sem isso a porta 3000 mostra a versão antiga)
- Desenvolvimento da tela: `npm run dev` em `web/` usa a API na porta 4000, então suba o servidor sem `PORT`.

**Porta 3000:** o firewall do PC só libera 3000 e 3333 para a rede local. Na 4000 (padrão) o celular não abre.

## Testar sem mexer nos dados reais

A porta 3000 e o banco `hotel` são a fila em uso. Teste sempre no banco `hotel_teste`, na porta 4100. Na raiz do projeto:

```bash
docker compose exec db createdb -U hotel hotel_teste
for f in db/*.sql; do docker compose exec -T db psql -v ON_ERROR_STOP=1 -U hotel -d hotel_teste < "$f"; done
cd server && DATABASE_URL=postgres://hotel:hotel@localhost:5434/hotel_teste PORT=4100 npm start
```

Mudança de esquema: criar um `db/NN_nome.sql` novo. O Docker só roda essa pasta quando o volume é criado, então no banco que já existe o arquivo precisa ser aplicado à mão. Nunca usar `docker compose down -v`: apaga os dados.

## Regras do domínio

- **UH:** 4 dígitos. 1º = prédio (1 ou 2), 2º = andar (1 a 6). Confirmado com o hotel.
- **Recepção** lança só UH e pode enviar só com observação, sem item. **Operador** pode registrar área comum (ex.: Copa Baby).
- **Conferência de frigobar** só fecha com o consumo informado, nunca com "entregar".
- **Limite por item, UH e dia:** conta pelo fuso de São Paulo e ignora os indisponíveis e os registros feitos pelo operador no corredor.
- **Rouparia:** a contagem é digitada por pessoa. Entregas não descontam do andar.
- **Itens** nunca são apagados, só desativados: pedidos antigos mantêm o nome.
- **Concorrência:** ação em pedido usa `FOR UPDATE`; limite usa trava por UH na transação. Manter ao mexer em pedidos.
- Gravação em pedidos, itens ou rouparia chama `avisar()`, para atualizar os outros aparelhos.

## Decisões do usuário (não reverter)

- Sem botão de mostrar senha.
- Entregas não descontam da rouparia.
- Recepção pode lançar só com observação.

## Limites conhecidos

- SSE e bloqueio de login ficam em memória: só funciona com 1 instância do servidor.
- Alerta sonoro só toca com o sistema aberto e a tela acesa. Avisar com o celular bloqueado exige HTTPS (notificação push).
- Sem HTTPS: senha e token passam abertos na rede local.

## Pendências

HTTPS, fila offline (depende do HTTPS), teste em celular e tablet de verdade, histórico de dias anteriores, liberação de limite por supervisor.
