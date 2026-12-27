# Entregas do Hotel

Substitui os pedidos do grupo de WhatsApp. A recepção lança a entrega; o operador toca **ASSUMIR** e depois **ENTREGUE** (ou Parcial, NP, Sem estoque, Não atendeu). Conferência de frigobar volta para a recepção com o consumo.

**Devolver:** se quem assumiu não puder entregar, a recepção toca **Devolver** e o pedido volta para a fila, tocando para todos os operadores.

**Alertas:** pedido novo, cobrança do hóspede, item a mais, entrada liberada, retorno para a recepção e atraso de 15 minutos tocam som (e vibram no Android) e repetem a cada 30 s até alguém tocar em "Entendi" ou cuidar do pedido. Só com o sistema aberto e a tela acesa.

## Rodar

```bash
docker compose up -d                       # Postgres na porta 5434
cd web && npm install && npm run build     # compila a tela
cd ../server && npm install && npm start   # tudo em http://localhost:4000
```

Desenvolvimento: `npm run dev` em `server/` e em `web/` (tela em http://localhost:5173).

## Usuários
- No primeiro start é criado o usuário **admin** com a senha **@Mudar123**.
- Todo usuário novo (e todo reset de senha) começa com **@Mudar123** e é obrigado a trocar no primeiro acesso.
- Papéis: **Administrador** (tudo + tela Usuários), **Recepção** (lança e acompanha), **Operador** (modo corredor).
- Limite por item, por UH, por dia: editável na tela Usuários (vazio = sem limite). Conta o que foi pedido no dia (fuso de São Paulo), menos os marcados como indisponível.
- Itens: o admin adiciona ou remove na tela Usuários → Itens (Enxoval, Copa, ou consumo da conferência de frigobar). Remover só tira das telas; pedidos antigos mantêm o nome. Readicionar com o mesmo nome reativa.
- Lavanderia: perfil próprio, abre direto na rouparia dos andares (Prédio 1 e 2, 1º ao 6º, pelo começo da UH). Operador e lavanderia digitam a contagem; o admin define o mínimo de cada item por andar; a tela mostra o que falta levar.
- 5 senhas erradas seguidas bloqueiam aquele usuário por 15 minutos.

## Onde fica cada coisa
- `db/01_schema.sql`: tabelas
- `server/regras.ts`: quem pode fazer o quê em cada pedido (testes: `npm test`)
- `server/server.ts`: login, usuários, pedidos e tempo real (SSE)
- `web/src/`: telas (Recepcao, Operador, Admin, Login)
