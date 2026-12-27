# CLAUDE.md

PWA de pedidos internos do hotel entre recepção, governança (operador), room service e lavanderia. Substitui o grupo de WhatsApp. Código, nomes e mensagens em português; responder em pt-BR. Uso, papéis e senha inicial: ver `README.md`.

## Estrutura

- `server/server.ts`: Express 5 + `pg` (SQL direto, sem ORM). Login, usuários, pedidos, limites, itens, rouparia e tempo real (SSE em `/api/eventos`). Também serve `web/dist`.
- `server/regras.ts`: regras puras, sem banco: quem pode fazer o quê e transições de status. Regra nova entra aqui, com teste em `regras.test.ts`.
- `db/*.sql`: esquema e dados iniciais, em ordem numérica.
- `producao/`: instalação no computador do hotel (Linux, Docker, projeto Compose `pedidos-hotel`). `empacotar.sh` testa, compila e gera `pedidos-hotel.tar.gz`; `node_modules` vai junto, então dependência com código nativo quebraria no Alpine.
- `web/src/`: React 19 + Vite + Tailwind 4. Uma tela por papel (`Recepcao`, `Operador`, `RoomService`, `Lavanderia`, `Admin`); estado e chamadas em `store.tsx` e `api.ts`; botão, campo e aviso comuns em `ui.tsx`; cartão do pedido em `Card.tsx` (operador, room service e lavanderia); quem é chamado e por quê em `avisos.ts` (testado em `server/avisos.test.ts`), som e faixa em `Alertas.tsx`; cores em `index.css`.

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
cd server && DATABASE_URL=postgres://hotel:hotel@localhost:5434/hotel_teste PORT=4100 npm start
```

Mudança de esquema: criar um `db/NN_nome.sql` novo. O servidor aplica ao ligar o que falta e anota em `migracoes`; se der erro, desfaz tudo e não sobe. Nunca editar um arquivo já aplicado. Nunca usar `docker compose down -v`: apaga os dados.

## Regras do domínio

- **UH:** 4 dígitos. 1º = prédio (1 ou 2), 2º = andar (1 a 6). Confirmado com o hotel. O servidor recusa fora disso; não há lista dos quartos que existem.
- **Setor** (`setorDe` em `regras.ts`): coleta de roupa é LAVANDERIA, o resto GOVERNANCA; ROOM_SERVICE só pelo lançamento próprio (`validarRS`). `VISIVEIS` diz quais setores cada papel recebe: consulta nova que devolve pedidos filtra por ele.
- **Room Service:** AGUARDANDO → EM_PREPARO → EM_ROTA → ENTREGUE. O pedido é da equipe toda, não de quem assumiu. Sem limite por UH, fora da rouparia e dos empréstimos. As variações entram no nome do item (`Chá (Quente, Para viagem)`). `cardapio` é tabela à parte de `itens`; "em falta" não é o mesmo que desativado.
- **Hora marcada** (`agendado_para`): atraso e alerta contam de 15 min antes dela (`inicio` em `avisos.ts`), não da criação.
- **Trocar UH:** só recepção, só pedido aberto; fora do Room Service confere o limite da UH nova.
- **Quem fez o quê:** toda ação aceita grava uma linha em `pedido_acoes`, na mesma transação. Ação nova precisa de frase em `web/src/Passos.tsx`.
- **Envio repetido:** o celular manda uma `chave` por envio (tabela `envios`) e a repete se a tentativa anterior falhou; o servidor não grava duas vezes.
- **Recepção** lança só UH e pode enviar só com observação, sem item. **Operador** pode registrar área comum (ex.: Copa Baby).
- **Conferência de frigobar** só fecha com o consumo informado, nunca com "entregar".
- **Limite por item, UH e dia:** conta pelo fuso de São Paulo e ignora os indisponíveis e os registros feitos pelo operador no corredor.
- **Especiais** (`ESPECIAIS` em `regras.ts`, repetidos em `web/src/avisos.ts`; um teste confere): conferência, inspeção e serviços. Um por pedido, sem quantidade; `separar()` divide o lançamento em vários pedidos.
- **Inspeção:** só fecha com `liberar` (status LIBERADA). Em limpeza é a coluna `em_limpeza`; o status continua EM_ROTA.
- **Coleta de roupa:** único pedido em que o papel LAVANDERIA pode agir.
- **Empréstimo:** itens do grupo EMPRESTIMO. O que está na UH é calculado dos pedidos entregues menos `recolhidos`; não há tabela própria. Também entram na rouparia.
- **Entregues** (`/api/historico`, `Historico.tsx`): tudo com `finalizado_em`, por dia no fuso de São Paulo. A busca roda no banco, sem índice de texto: 0,4 s com 20 mil pedidos.
- **Baixa:** `operador_id` é quem assumiu, `entregue_por` quem levou (aparece nas telas) e `baixado_por` quem tocou em ENTREGUE (só essa pessoa desfaz). `extras` não conta no limite.
- **Cancelado:** com operador, só é arquivado quando ele toca em Ciente; sem operador, já nasce arquivado.
- **Rouparia:** a contagem é digitada por pessoa. Entregas não descontam do andar.
- **Itens** nunca são apagados, só desativados: pedidos antigos mantêm o nome.
- **Concorrência:** ação em pedido usa `FOR UPDATE`; limite usa trava por UH na transação. Manter ao mexer em pedidos.
- **Push** (`server/push.ts`, `web/public/sw.js`, `web/src/push.ts`): `vigiar()` no servidor compara a fila antes e depois com o mesmo `avisosNovos` da tela, a cada `avisar()` e a cada 30 s. Aviso novo entra só em `avisos.ts`, que por isso não pode importar nada além de tipos. A inscrição é presa à sessão. Nunca mandar a observação: aparece na tela bloqueada.
- **Fila sem conexão** (`web/src/fila.ts`): só as ações em `GUARDAVEIS`. Vão com `idade` (há quantos ms aconteceram) e o servidor usa `momento()` como hora da ação, no máximo 12 h.
- **Voltar do celular:** tela que abre por cima usa `useVoltar` (`ui.tsx`).
- Gravação em pedidos, itens, limites ou rouparia chama `avisar()`, para atualizar os outros aparelhos.

## Decisões do usuário (não reverter)

- Sem botão de mostrar senha.
- Entregas não descontam da rouparia.
- Recepção pode lançar só com observação.
- Água e cápsula de café são da governança, com limite; não entram no Room Service.

## Limites conhecidos

- SSE e bloqueio de login ficam em memória: só funciona com 1 instância do servidor.
- Alerta sonoro só toca com o sistema aberto e a tela acesa. Push e abrir sem conexão exigem HTTPS (ou localhost); sem ele o resto funciona igual.
- HTTPS: o servidor atende na 3443 se `CERTIFICADO` apontar para uma pasta com `fullchain.pem` e `privkey.pem`; o HTTP continua ligado.
- Sem HTTPS: senha e token passam abertos na rede local.

## Pendências

instalar no computador do hotel, certificado HTTPS, teste em celular e tablet de verdade, liberação de limite por supervisor.
