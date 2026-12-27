import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicar, catalogo, excedeLimite, validarEstoque, validarNovo, validarNovaSenha, CONFERENCIA, type Pedido } from './regras.ts';

const rec = { id: 1, papel: 'RECEPCAO' as const };
const ana = { id: 2, papel: 'OPERADOR' as const };
const bia = { id: 3, papel: 'OPERADOR' as const };
const pedido = (x: Partial<Pedido> = {}): Pedido => ({
  id: 1, uh: '2612', itens: { Edredom: 3 }, novos: [], obs: '', status: 'AGUARDANDO', operadorId: null, motivo: null,
  entregues: null, consumo: null, porOperador: false, cobrado: false, arquivado: false, finalizadoEm: null, ...x,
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

test('recepção devolve à fila e outro operador assume', () => {
  const daAna = pedido({ status: 'EM_ROTA', operadorId: ana.id, cobrado: true });
  assert.throws(() => aplicar(daAna, { tipo: 'devolver' }, bia), /Sem permissão/);
  assert.throws(() => aplicar(pedido(), { tipo: 'devolver' }, rec), /não está com nenhum/);
  const livre = { ...daAna, ...aplicar(daAna, { tipo: 'devolver' }, rec) };
  assert.equal(livre.cobrado, true);
  assert.throws(() => aplicar(livre, { tipo: 'entregar' }, ana), /não está com você/);
  assert.equal(aplicar(livre, { tipo: 'assumir' }, bia).operadorId, bia.id);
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
