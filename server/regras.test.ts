import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicar, cardapio, catalogo, momento, excedeLimite, validarEstoque, separar, setorDe, validarBusca, validarItemCardapio, validarNovo, validarNovaSenha, validarRS, COLETA, CONFERENCIA, INSPECAO, SERVICOS, type Pedido } from './regras.ts';

const rec = { id: 1, papel: 'RECEPCAO' as const };
const ana = { id: 2, papel: 'OPERADOR' as const };
const bia = { id: 3, papel: 'OPERADOR' as const };
const teo = { id: 4, papel: 'ROOM_SERVICE' as const }, eva = { id: 5, papel: 'ROOM_SERVICE' as const };
const pedido = (x: Partial<Pedido> = {}): Pedido => ({
  id: 1, setor: 'GOVERNANCA', uh: '2612', itens: { Edredom: 3 }, novos: [], obs: '', status: 'AGUARDANDO', operadorId: null, motivo: null,
  entregues: null, consumo: null, porOperador: false, cobrado: false, arquivado: false, finalizadoEm: null,
  extras: null, entreguePor: null, baixadoPor: null,
  balcao: false, emLimpeza: false, recolhidos: {}, ...x,
});

test('ciclo assumir → entregar → desfazer', () => {
  const p1 = { ...pedido(), ...aplicar(pedido(), { tipo: 'assumir' }, ana) };
  assert.equal(p1.status, 'EM_ROTA');
  assert.throws(() => aplicar(p1, { tipo: 'assumir' }, bia), /já assumiu/);
  assert.throws(() => aplicar(p1, { tipo: 'entregar' }, bia), /não está com você/);
  const agora = new Date();
  const p2 = { ...p1, ...aplicar(p1, { tipo: 'entregar' }, ana, agora) };
  assert.equal(p2.status, 'ENTREGUE');
  assert.equal(aplicar(p2, { tipo: 'desfazer' }, ana, new Date(agora.getTime() + 5000)).status, 'EM_ROTA');
  assert.throws(() => aplicar(p2, { tipo: 'desfazer' }, ana, new Date(agora.getTime() + 60_000)), /acabou/);
});

test('desfazer traz de volta pedido em que a recepção já deu Ciente', () => {
  const agora = new Date();
  const visto = pedido({ status: 'INDISPONIVEL', operadorId: ana.id, finalizadoEm: agora, arquivado: true });
  assert.equal(aplicar(visto, { tipo: 'desfazer' }, ana, agora).arquivado, false);
});

test('UH precisa existir; área comum continua livre; coleta é da Lavanderia', () => {
  const itens = { Edredom: 1 };
  for (const uh of ['9999', '3101', '1701', '2001']) {
    assert.throws(() => validarNovo({ uh, itens }, rec), /não existe/);
    assert.throws(() => validarNovo({ uh, itens, porOperador: true }, ana), /não existe/);
  }
  assert.equal(validarNovo({ uh: '2612', itens }, rec).uh, '2612');
  assert.equal(validarNovo({ uh: 'Copa Baby', itens, porOperador: true }, ana).uh, 'Copa Baby');
  assert.deepEqual(separar({ Edredom: 1, [COLETA]: 1 }).map(setorDe), ['GOVERNANCA', 'LAVANDERIA']);
});

test('Room Service: novo → em preparo → saiu → entregue, por qualquer pessoa da equipe', () => {
  let p = pedido({ setor: 'ROOM_SERVICE', itens: { Chá: 1 } });
  for (const tipo of ['assumir', 'np'] as const) assert.throws(() => aplicar(p, { tipo }, teo), /permissão/);
  assert.throws(() => aplicar(p, { tipo: 'preparar' }, ana), /permissão/); // governança não mexe
  assert.throws(() => aplicar(pedido(), { tipo: 'assumir' }, teo), /permissão/); // nem o contrário
  assert.throws(() => aplicar(p, { tipo: 'sair' }, teo), /preparo/);
  p = { ...p, ...aplicar(p, { tipo: 'preparar' }, teo) };
  assert.throws(() => aplicar(p, { tipo: 'preparar' }, eva), /já começou/);
  assert.throws(() => aplicar(p, { tipo: 'entregar' }, eva), /não saiu/);
  assert.throws(() => aplicar(p, { tipo: 'addItem', item: 'Edredom' }, rec), /outro pedido/);
  assert.equal(aplicar(p, { tipo: 'devolver' }, rec).status, 'AGUARDANDO');
  const agora = new Date(), semItem = { ...p, ...aplicar(p, { tipo: 'indisponivel', motivo: 'Sem estoque' }, eva, agora) };
  assert.equal(aplicar(semItem, { tipo: 'desfazer' }, eva, agora).status, 'EM_PREPARO');
  p = { ...p, ...aplicar(p, { tipo: 'sair' }, eva) };
  assert.equal(p.operadorId, eva.id);
  assert.equal(aplicar(p, { tipo: 'parcial', entregues: {}, motivo: 'caiu' }, teo).status, 'PARCIAL');
  assert.equal(aplicar(p, { tipo: 'entregar' }, teo).entreguePor, teo.id);
  const c = { ...p, ...aplicar(p, { tipo: 'cancelar', motivo: 'Hóspede desistiu' }, rec) };
  assert.equal(aplicar(c, { tipo: 'arquivar' }, teo).arquivado, true); // qualquer um da equipe dá ciente
});

test('Room Service: variações, falta, destino e hora', () => {
  cardapio.splice(0, Infinity, { nome: 'Chá', escolhas: ['Quente', 'Gelado'], opcionais: ['Limão', 'Para viagem'], emFalta: false }, { nome: 'Bolo', escolhas: [], opcionais: [], emFalta: true });
  const cha = (opcoes: unknown, qtd: unknown = 1) => ({ item: 'Chá', opcoes, qtd });
  const novo = (x: object) => validarRS({ uh: '1412', ...x }, rec);
  assert.deepEqual(novo({ pedido: [cha(['Para viagem', 'Quente']), cha(['Gelado'], 2), cha(['Quente', 'Para viagem'])] }).itens, { 'Chá (Quente, Para viagem)': 2, 'Chá (Gelado)': 2 });
  for (const o of [[], ['Limão'], ['Quente', 'Gelado'], undefined]) assert.throws(() => novo({ pedido: [cha(o)] }), /escolha Quente ou Gelado/);
  assert.throws(() => novo({ pedido: [cha(['Quente', 'Rum'])] }), /Opção/);
  for (const q of [0, -1, 1.5, '2', 51]) assert.throws(() => novo({ pedido: [cha(['Quente'], q)] }), /Quantidade/);
  assert.throws(() => novo({ pedido: [{ item: 'Bolo', qtd: 1 }] }), /em falta/);
  assert.throws(() => novo({ pedido: [{ item: 'Pizza', qtd: 1 }] }), /cardápio/);
  assert.throws(() => novo({}), /Escolha um item/);
  assert.equal(novo({ uh: 'Recepção', obs: 'misto quente', hora: '07:30' }).hora, '07:30');
  for (const hora of ['24:00', '7:30', 'agora']) assert.throws(() => novo({ obs: 'x', hora }), /Hora/);
  assert.throws(() => novo({ uh: '9999', obs: 'x' }), /não existe/);
  assert.throws(() => validarRS({ uh: '1412', obs: 'x' }, teo), /permissão/);
  assert.deepEqual(validarItemCardapio({ nome: ' Suco  de uva ', escolhas: ['Com gelo', ' ', 'Sem gelo'] }), { nome: 'Suco de uva', escolhas: ['Com gelo', 'Sem gelo'], opcionais: [], ativo: true });
  for (const x of [{ escolhas: ['Quente'] }, { escolhas: ['A', 'B'], opcionais: ['A'] }, { opcionais: ['a,b'] }, { nome: CONFERENCIA }]) assert.throws(() => validarItemCardapio({ nome: 'X', ...x }));
});

test('ação guardada sem conexão vale pela hora em que foi feita', () => {
  const H = 3_600_000, em = (i: unknown, desde = 0) => momento(i, desde, 100 * H).getTime() / H;
  assert.equal(em(2 * H), 98);
  assert.equal(em(2 * H, 99 * H), 99); // nunca antes de o pedido existir
  assert.equal(em(50 * H), 88); // no máximo 12 h
  for (const i of [undefined, null, '5', -H, NaN, 0]) assert.equal(em(i), 100);
});

test('trocar a UH: só recepção, só pedido aberto', () => {
  assert.equal(aplicar(pedido(), { tipo: 'trocarUh', uh: '1412' }, rec).uh, '1412');
  assert.throws(() => aplicar(pedido(), { tipo: 'trocarUh', uh: '1412' }, ana), /permissão/);
  assert.throws(() => aplicar(pedido({ status: 'ENTREGUE' }), { tipo: 'trocarUh', uh: '1412' }, rec), /finalizado/);
  assert.throws(() => aplicar(pedido(), { tipo: 'trocarUh', uh: '2612' }, rec), /já é/);
  for (const uh of ['Recepção', '9999', '']) assert.throws(() => aplicar(pedido(), { tipo: 'trocarUh', uh }, rec), /UH/);
  assert.equal(aplicar(pedido({ setor: 'ROOM_SERVICE' }), { tipo: 'trocarUh', uh: 'Recepção' }, rec).uh, 'Recepção');
});

test('recepção devolve à fila e outro operador assume', () => {
  const daAna = pedido({ status: 'EM_ROTA', operadorId: ana.id, cobrado: true });
  assert.throws(() => aplicar(daAna, { tipo: 'devolver' }, bia), /Sem permissão/);
  assert.equal(aplicar(daAna, { tipo: 'devolver' }, ana).operadorId, null); // quem assumiu pode soltar
  assert.throws(() => aplicar(pedido(), { tipo: 'devolver' }, rec), /não está com nenhum/);
  const livre = { ...daAna, ...aplicar(daAna, { tipo: 'devolver' }, rec) };
  assert.equal(livre.cobrado, true);
  assert.throws(() => aplicar(livre, { tipo: 'entregar' }, ana), /não está com você/);
  assert.equal(aplicar(livre, { tipo: 'assumir' }, bia).operadorId, bia.id);
});

test('cancelar: só a recepção, com motivo; quem assumiu precisa ver', () => {
  const daAna = pedido({ status: 'EM_ROTA', operadorId: ana.id });
  const motivo = 'Hóspede desistiu';
  assert.throws(() => aplicar(daAna, { tipo: 'cancelar', motivo }, ana), /permissão/);
  assert.throws(() => aplicar(daAna, { tipo: 'cancelar', motivo: '' }, rec), /Motivo/);
  assert.throws(() => aplicar(pedido({ status: 'ENTREGUE' }), { tipo: 'cancelar', motivo }, rec), /finalizado/);
  assert.equal(aplicar(pedido(), { tipo: 'cancelar', motivo }, rec).arquivado, true);
  const c = { ...daAna, ...aplicar(daAna, { tipo: 'cancelar', motivo }, rec) };
  assert.equal(c.arquivado, false);
  assert.throws(() => aplicar(c, { tipo: 'entregar' }, ana), /cancelou/);
  assert.throws(() => aplicar(c, { tipo: 'arquivar' }, bia), /permissão/);
  assert.equal(aplicar(c, { tipo: 'arquivar' }, ana).arquivado, true);
});

test('baixa com item extra e em nome de outro operador', () => {
  const daAna = pedido({ status: 'EM_ROTA', operadorId: ana.id });
  assert.equal(aplicar(daAna, { tipo: 'entregar' }, ana).entreguePor, ana.id);
  assert.equal(aplicar(daAna, { tipo: 'entregar', extras: { Edredom: 0 } }, ana).extras, null);
  assert.throws(() => aplicar(daAna, { tipo: 'entregar', extras: { Cerveja: 1 } }, ana), /desconhecido/);
  // Bia dá a baixa pela Ana: só a Bia pode desfazer, e o pedido volta para a Ana.
  const b = { ...daAna, ...aplicar(daAna, { tipo: 'entregar', extras: { 'Grade de Cama': 2 }, por: ana.id }, bia) };
  assert.deepEqual([b.entreguePor, b.baixadoPor, b.operadorId, b.extras], [ana.id, bia.id, ana.id, { 'Grade de Cama': 2 }]);
  assert.throws(() => aplicar(b, { tipo: 'desfazer' }, ana), /Nada/);
  const d = { ...b, ...aplicar(b, { tipo: 'desfazer' }, bia) };
  assert.deepEqual([d.status, d.operadorId, d.extras, d.entreguePor], ['EM_ROTA', ana.id, null, null]);
});

test('inspeção: em limpeza segue com a pessoa, pode liberar conclui', () => {
  const p = pedido({ itens: { [INSPECAO]: 1 }, status: 'EM_ROTA', operadorId: ana.id, balcao: true });
  assert.throws(() => aplicar(p, { tipo: 'entregar' }, ana), /Pode liberar/);
  assert.throws(() => aplicar(p, { tipo: 'liberar' }, bia), /não está com você/);
  assert.throws(() => aplicar(p, { tipo: 'liberar' }, rec), /permissão/);
  assert.throws(() => aplicar(pedido({ status: 'EM_ROTA', operadorId: ana.id }), { tipo: 'liberar' }, ana), /não é inspeção/);
  const l = { ...p, ...aplicar(p, { tipo: 'limpeza' }, ana) };
  assert.deepEqual([l.status, l.emLimpeza], ['EM_ROTA', true]);
  assert.equal(aplicar(l, { tipo: 'devolver' }, rec).emLimpeza, false);
  const ok = { ...l, ...aplicar(l, { tipo: 'liberar' }, ana) };
  assert.equal(ok.status, 'LIBERADA');
  assert.equal(aplicar(ok, { tipo: 'desfazer' }, ana).status, 'EM_ROTA');
  assert.equal(aplicar(ok, { tipo: 'arquivar' }, rec).arquivado, true);
});

test('lavanderia só mexe na coleta de roupa', () => {
  const lav = { id: 7, papel: 'LAVANDERIA' as const };
  const coleta = pedido({ itens: { [COLETA]: 1 } });
  assert.throws(() => aplicar(pedido(), { tipo: 'assumir' }, lav), /permissão/);
  const dela = { ...coleta, ...aplicar(coleta, { tipo: 'assumir' }, lav) };
  assert.throws(() => aplicar(dela, { tipo: 'assumir' }, ana), /já assumiu/);
  assert.equal(aplicar(dela, { tipo: 'devolver' }, lav).status, 'AGUARDANDO');
  assert.equal(aplicar(dela, { tipo: 'entregar' }, lav).status, 'ENTREGUE');
  assert.throws(() => aplicar(coleta, { tipo: 'cancelar', motivo: 'Lançado errado' }, lav), /permissão/);
});

test('um lançamento vira um pedido por serviço', () => {
  assert.deepEqual(separar({ Edredom: 2 }), [{ Edredom: 2 }]);
  assert.deepEqual(separar({}), [{}]); // só observação
  assert.deepEqual(separar({ [INSPECAO]: 1 }), [{ [INSPECAO]: 1 }]);
  assert.deepEqual(separar({ [COLETA]: 3, Edredom: 2, [CONFERENCIA]: 1 }), [{ Edredom: 2 }, { [CONFERENCIA]: 1 }, { [COLETA]: 1 }]);
  assert.equal(validarNovo({ uh: '2612', itens: { [INSPECAO]: 1 }, balcao: true }, rec).balcao, true);
  assert.equal(validarNovo({ uh: '2612', itens: { Edredom: 1 }, balcao: true }, rec).balcao, false);
  assert.throws(() => validarNovo({ uh: '2612', itens: { [COLETA]: 1 }, porOperador: true }, ana), /desconhecido/);
  assert.throws(() => aplicar(pedido({ itens: { [SERVICOS[1]]: 1 } }), { tipo: 'addItem', item: 'Edredom' }, rec), /outro pedido/);
});

test('recolher empréstimo: só o que foi entregue, uma vez', () => {
  const p = pedido({ status: 'PARCIAL', itens: { Berço: 1, Banheira: 1 }, entregues: { Berço: 1 }, extras: { 'Grade de Cama': 2 } });
  assert.throws(() => aplicar(p, { tipo: 'recolher', item: 'Banheira' }, ana), /não foi entregue/);
  assert.throws(() => aplicar(pedido({ itens: { Berço: 1 } }), { tipo: 'recolher', item: 'Berço' }, ana), /não foi entregue/);
  const r = { ...p, ...aplicar(p, { tipo: 'recolher', item: 'Berço' }, ana) };
  assert.equal(r.recolhidos.Berço.por, ana.id);
  assert.throws(() => aplicar(r, { tipo: 'recolher', item: 'Berço' }, rec), /já recolhido/);
  assert.deepEqual(Object.keys(aplicar(r, { tipo: 'recolher', item: 'Grade de Cama' }, rec).recolhidos!), ['Berço', 'Grade de Cama']);
});

test('papéis', () => {
  assert.throws(() => aplicar(pedido(), { tipo: 'assumir' }, rec), /permissão/);
  assert.throws(() => aplicar(pedido(), { tipo: 'cobrar' }, ana), /permissão/);
  assert.throws(() => validarNovo({ uh: '2612', itens: { Edredom: 1 } }, ana), /permissão/);
});

test('NP volta para quem assumiu', () => {
  const np = { ...pedido({ status: 'EM_ROTA', operadorId: 2 }), ...aplicar(pedido({ status: 'EM_ROTA', operadorId: 2 }), { tipo: 'np' }, ana) };
  assert.equal(np.status, 'BLOQUEADO_NP');
  assert.equal(aplicar(np, { tipo: 'autorizar' }, rec).status, 'EM_ROTA');
});

test('conferência só fecha com consumo', () => {
  const p = pedido({ itens: { [CONFERENCIA]: 1 }, status: 'EM_ROTA', operadorId: 2 });
  assert.throws(() => aplicar(p, { tipo: 'entregar' }, ana), /consumo/);
  assert.deepEqual(aplicar(p, { tipo: 'conferir', consumo: { 'Kit Kat': 2, Fini: 0 } }, ana).consumo, { 'Kit Kat': 2 });
  assert.throws(() => aplicar(p, { tipo: 'conferir', consumo: { Cerveja: 1 } }, ana), /desconhecido/);
});

test('validação de entrada', () => {
  assert.throws(() => validarNovo({ uh: '12', itens: { Edredom: 1 } }, rec), /4 dígitos/);
  assert.throws(() => validarNovo({ uh: '2612', itens: { Edredom: -1 } }, rec), /inválida/);
  assert.equal(validarNovo({ uh: 'Copa Baby', itens: { Cobertor: 1 }, porOperador: true }, ana).uh, 'Copa Baby');
  assert.throws(() => aplicar(pedido({ status: 'EM_ROTA', operadorId: 2 }), { tipo: 'parcial', entregues: { Edredom: 2 }, motivo: ' ' }, ana), /motivo/);
});

test('busca nos entregues', () => {
  const lav = { id: 7, papel: 'LAVANDERIA' as const };
  assert.throws(() => validarBusca({}, lav), /permissão/);
  assert.deepEqual(validarBusca({}, ana), { dia: null, predio: '', palavras: [], setores: ['GOVERNANCA', 'LAVANDERIA'], status: null, itens: null });
  assert.deepEqual(validarBusca({ dia: '2026-12-27', predio: '2', q: ' berço  1412 ', situacao: 'cancelados' }, rec),
    { dia: '2026-12-27', predio: '2', palavras: ['%berço%', '%1412%'], setores: ['GOVERNANCA', 'ROOM_SERVICE', 'LAVANDERIA'], status: ['CANCELADO'], itens: null });
  assert.equal(validarBusca({ situacao: 'lavanderia' }, rec).setores.join(), 'LAVANDERIA');
  assert.deepEqual(validarBusca({ situacao: 'roomservice' }, ana).setores, []); // governança não vê Room Service
  assert.deepEqual(validarBusca({ situacao: 'governanca' }, teo).setores, []);
  assert.deepEqual(validarBusca({ q: '50%_\\' }, rec).palavras, ['%50\\%\\_\\\\%']);
  for (const dia of ['2026-02-31', '27/12/2026', '2026-13-01']) assert.throws(() => validarBusca({ dia }, rec), /Data/);
  assert.throws(() => validarBusca({ predio: '3' }, rec), /Prédio/);
  assert.throws(() => validarBusca({ situacao: 'toString' }, rec), /Situação/);
});

test('senha nova', () => {
  assert.ok(validarNovaSenha('curta'));
  assert.ok(validarNovaSenha('@Mudar123'));
  assert.equal(validarNovaSenha('hotel-2026!'), null);
});

test('limite por dia', () => {
  const limites = { Edredom: 2, Travesseiro: 4 };
  assert.equal(excedeLimite({}, { Edredom: 2 }, limites), null);
  assert.match(excedeLimite({ Edredom: 1 }, { Edredom: 2 }, limites)!, /Limite de Edredom: 2 .*já pedidos hoje: 1/);
  assert.equal(excedeLimite({ Travesseiro: 3 }, { Travesseiro: 1, 'Toalha Banho': 30 }, limites), null); // sem limite = livre
});

test('catálogo: item novo vale, item removido não', () => {
  const antes = [...catalogo.ENXOVAL];
  catalogo.ENXOVAL = [...antes.filter((i) => i !== 'Edredom'), 'Roupão'];
  try {
    assert.deepEqual(validarNovo({ uh: '2612', itens: { Roupão: 2 } }, rec).itens, { Roupão: 2 });
    assert.throws(() => validarNovo({ uh: '2612', itens: { Edredom: 1 } }, rec), /desconhecido/);
  } finally { catalogo.ENXOVAL = antes; }
});

test('estoque do andar: quem pode contar e definir mínimo', () => {
  const lav = { id: 7, papel: 'LAVANDERIA' as const };
  const adm = { id: 8, papel: 'ADMIN' as const };
  assert.deepEqual(validarEstoque({ andar: '13', item: 'Edredom', contado: 4 }, lav), { andar: '13', item: 'Edredom', campo: 'contado', valor: 4 });
  assert.equal(validarEstoque({ andar: '26', item: 'Edredom', minimo: 10 }, adm).campo, 'minimo');
  assert.throws(() => validarEstoque({ andar: '13', item: 'Edredom', minimo: 10 }, lav), /permissão/);
  assert.throws(() => validarEstoque({ andar: '13', item: 'Edredom', contado: 1 }, rec), /permissão/);
  assert.throws(() => validarEstoque({ andar: '17', item: 'Edredom', contado: 1 }, lav), /Andar/);
  assert.throws(() => validarEstoque({ andar: '13', item: 'Cápsula Café', contado: 1 }, lav), /Item/);
  assert.throws(() => validarEstoque({ andar: '13', item: 'Edredom', contado: -1 }, lav), /0 a 500/);
});
