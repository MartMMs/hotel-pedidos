# Pedidos do Hotel

Sistema de pedidos internos de um hotel. Substitui o grupo de WhatsApp entre recepção, governança, room service e lavanderia: cada pedido tem dono, horário e situação, e nada se perde no meio da conversa.

A recepção lança o pedido, a equipe recebe o alerta no celular, toca **ASSUMIR** e depois **ENTREGUE**. Todas as telas se atualizam na hora.

![Recepção: lançamento à esquerda e fila ao vivo à direita](docs/recepcao.png)

| Governança | Room Service | Lavanderia | Sem conexão |
|---|---|---|---|
| ![Fila do operador, com prioridade no topo](docs/operador.png) | ![Fila do room service, com preparo e agendados](docs/room-service.png) | ![Contagem da rouparia por andar](docs/lavanderia.png) | ![Operador trabalhando sem Wi-Fi](docs/sem-conexao.png) |

*Prints com pessoas e pedidos fictícios.*

## O que faz

- **Fila ao vivo por setor**, com prioridade, atraso a partir de 15 minutos e alerta sonoro que repete até alguém cuidar.
- **Limite por item, quarto e dia**, conferido no servidor.
- **Funciona sem conexão:** o que se faz no corredor fica guardado no celular e é enviado sozinho, com a hora certa e sem duplicar.
- **Avisos com a tela apagada** (Web Push) e instalação como aplicativo, com HTTPS.
- **Room service** com cardápio, hora marcada e itens em falta.
- **Rouparia por andar**, frigobar, inspeção de quarto, empréstimos e coleta de roupa.
- **Histórico** de quem fez o quê e quando.

## Tecnologias

| Parte | Usa |
|---|---|
| Tela | React 19, TypeScript, Vite, Tailwind CSS 4, service worker e IndexedDB |
| Servidor | Node.js 24 rodando TypeScript direto, Express 5, SSE para o tempo real |
| Banco | PostgreSQL 16, SQL direto, migrações aplicadas ao ligar |
| Produção | Docker Compose, `/health`, backup diário |

Só `express` e `pg` no servidor. Senhas com scrypt e Web Push (VAPID e criptografia RFC 8291) usam o `crypto` do próprio Node.

## Rodar

Precisa de Docker e Node.js 24.

```bash
docker compose up -d                       # Postgres na porta 5434
cd web && npm install && npm run build     # compila a tela
cd ../server && npm install && npm start   # tudo em http://localhost:4000
```

Entre com `admin` e a senha inicial `@Mudar123`; o sistema obriga a trocar.

Testes: `cd server && npm test`. Desenvolvimento: `npm run dev` em `server/` e em `web/` (tela em http://localhost:5173).

## Como usar

**Devolver:** se quem assumiu não puder entregar, a recepção toca **Devolver** e o pedido volta para a fila, tocando para todos os operadores.

**Kit Bebê / Empréstimo:** berço, banheira e grade ficam em "Emprestados agora" (recepção, abaixo da fila; operador, botão **Empréstimos**) até alguém tocar em **Recolhido**.

**Inspeção de UH:** marque **Hóspede no balcão** para ir ao topo da fila. O operador assume e responde **EM LIMPEZA** (avisa a recepção e continua com ele) ou **PODE LIBERAR**.

**Serviços:** porta conjugada, mensageiro e coleta de roupa. Lançados junto com itens, viram pedidos separados da mesma UH. A coleta aparece para a governança e para a Lavanderia: quem assumir primeiro faz.

**Topo da fila do operador:** hóspede no balcão, conferência de frigobar, depois os atrasados ou cobrados.

**Sem estoque:** o andar fica destacado na Lavanderia até o item ser contado de novo.

**Turno:** no topo da fila da recepção, quatro contadores: **Sem dono**, **Com dono**, **Agendados** e **Atrasados** (15 min ou mais). Tocar filtra; tocar de novo mostra tudo.

**Room Service:** fila e perfil próprios. Na recepção, toque em **Room Service** no topo do lançamento, escolha **Entregar na UH** ou **Na Recepção**, os itens e as opções. A equipe segue **Começar preparo → Saiu para entrega → Entregue**; qualquer pessoa dela pode continuar o pedido da outra. Não tem limite por UH. Água e cápsula de café continuam com a governança.

**Hora marcada:** preencha **Para que horas?**. O pedido fica em **Agendados** e toca para o Room Service 15 min antes. Hora que já passou vale para amanhã. Na hora combinada, se não foi entregue, conta como atrasado.

**Em falta:** no Room Service (botão **Em falta**) ou na recepção (**Marcar item em falta**). O item trava na hora para todos até alguém tocar em **Voltou**.

**Trocar a UH:** lápis no pedido aberto, na fila da recepção. Quem está com o pedido recebe o alerta. Na governança, o limite do dia da UH nova é conferido.

**Quem fez o quê:** o botão de relógio, na fila da recepção e em Entregues, mostra cada passo do pedido, com nome e hora.

**Faltou parte do item:** em **Parcial**, o motivo **Sem estoque** também avisa a Lavanderia.

**Entregues:** aba na recepção e botão no operador. Mostra tudo que terminou (inclusive cancelados e não entregues), de qualquer dia, com filtro por setor, situação ou tipo. A busca aceita várias palavras, com ou sem acento: UH, item, observação, motivo, quem pediu ou quem entregou.

**Cancelar:** a recepção toca **Cancelar** e escolhe o motivo. Quem tinha assumido recebe o alerta e vê "Cancelado, não leve" até tocar em **Ciente**. Cancelado não conta no limite do dia.

**No celular do operador:**
- Filtro **Todos | Prédio 1 | Prédio 2** no topo. O alerta toca para os dois prédios, mesmo com filtro.
- **Problema → Soltar pedido** devolve para a fila.
- **ENTREGUE** continua com um toque. Para acrescentar item extra ou dizer quem levou, use **Item extra ou entregue por outra pessoa**.
- **Com colegas**, no fim da lista, permite dar baixa no pedido de outro operador. O banco guarda quem levou e quem tocou no botão.

**Avisos com a tela apagada:** engrenagem no topo → **Ligar avisos**. Vale por aparelho. Os urgentes chegam escritos URGENTE, vibram mais e ficam na tela até tocar. Mostram UH e itens, nunca a observação, que pode ter nome de hóspede. No fim do turno, **Desligar** ou **Sair**, para não receber em casa. Exige HTTPS; no iPhone, exige também instalar na Tela de Início (iOS 16.4 ou mais novo).

**Sem conexão:** o que se faz no corredor (assumir, entregar, parcial, problema, frigobar, inspeção, registro, etapas do Room Service e contagem da rouparia) fica guardado no celular e é enviado sozinho quando a conexão volta, com a hora em que foi feito. No topo aparece quantas estão guardadas. Se outra pessoa resolveu o pedido antes, aparece um aviso vermelho de que não valeu. Lançar, cobrar e cancelar pela recepção **não** ficam guardados: dão erro na hora, porque precisam chegar a alguém.

**Alertas:** pedido novo, cobrança do hóspede, item a mais, entrada liberada, retorno para a recepção e atraso de 15 minutos tocam som (e vibram no Android) e repetem a cada 30 s até alguém tocar em "Entendi" ou cuidar do pedido. O som é só com o sistema aberto e a tela acesa.

## Levar para o computador do hotel

```bash
./producao/empacotar.sh                    # gera pedidos-hotel.tar.gz (sem dados e sem senhas)
```

O passo a passo de instalar, atualizar e restaurar backup está em [producao/LEIA-ME.md](producao/LEIA-ME.md). Lá só precisa do Docker.

## Usuários
- No primeiro start é criado o usuário **admin** com a senha **@Mudar123**.
- Todo usuário novo (e todo reset de senha) começa com **@Mudar123** e é obrigado a trocar no primeiro acesso.
- Papéis: **Administrador** (tudo + tela Usuários), **Recepção** (lança e acompanha), **Operador** (modo corredor), **Lavanderia** (rouparia e coletas), **Room Service** (só a fila dele).
- Limite por item, por UH, por dia: editável na tela Usuários (vazio = sem limite). Conta o que foi pedido no dia (fuso de São Paulo), menos os marcados como indisponível.
- Itens: o admin adiciona ou remove na tela Usuários → Itens (Enxoval, Kit Bebê, Copa, ou consumo da conferência de frigobar). Remover só tira das telas; pedidos antigos mantêm o nome. Readicionar com o mesmo nome reativa.
- Cardápio do Room Service: tela Usuários → Cardápio. Cada item tem nome, escolha obrigatória (ex.: Água quente, Água gelada) e opcionais (ex.: Para viagem), separados por vírgula. Começa vazio; até lá, o pedido vai pela observação.
- Lavanderia: perfil próprio, abre direto na rouparia dos andares (Prédio 1 e 2, 1º ao 6º, pelo começo da UH). Operador e lavanderia digitam a contagem; o admin define o mínimo de cada item por andar; a tela mostra o que falta levar.
- 5 senhas erradas seguidas bloqueiam aquele usuário por 15 minutos.

## Onde fica cada coisa
- `db/`: tabelas e dados iniciais, em ordem numérica
- `server/regras.ts`: quem pode fazer o quê em cada pedido (testes: `npm test`)
- `server/server.ts`: login, usuários, pedidos e tempo real (SSE)
- `server/push.ts`: avisos com a tela apagada
- `web/src/`: uma tela por papel; `fila.ts` guarda o que foi feito sem conexão
- `producao/`: instalação, backup e restauração
