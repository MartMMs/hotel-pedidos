import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisosNovos, type Tela } from '../web/src/avisos.ts';
import type { Pedido } from '../web/src/store.tsx';

const EU = 2, OUTRO = 3, MIN = 60_000;
const p = (x: Partial<Pedido> = {}): Pedido => ({
  id: 1, uh: '1412', itens: { Edredom: 1 }, novos: [], obs: '', status: 'AGUARDANDO', operadorId: null, operador: null, motivo: null,
  entregues: null, consumo: null, porOperador: false, cobrado: false, arquivado: false, criadoEm: 0, finalizadoEm: null, ...x,
});
const textos = (tela: Tela, antes: Pedido | null, depois: Pedido, t0 = 0, t1 = t0) =>
  avisosNovos({ pedidos: antes ? [antes] : [], agora: t0 }, { pedidos: [depois], agora: t1 }, tela, EU).map((a) => a.texto);

test('operador: avisa o que é dele ou está livre', () => {
  const meu = p({ status: 'EM_ROTA', operadorId: EU }), alheio = p({ status: 'EM_ROTA', operadorId: OUTRO });
  assert.deepEqual(textos('operador', null, p()), ['pedido novo']);
  assert.deepEqual(textos('operador', p(), p()), []);
  assert.deepEqual(textos('operador', p(), meu), []); // eu mesmo assumi
  assert.deepEqual(textos('operador', meu, { ...meu, cobrado: true }), ['o hóspede cobrou']);
  assert.deepEqual(textos('operador', alheio, { ...alheio, cobrado: true }), []);
  assert.deepEqual(textos('operador', meu, { ...meu, itens: { Edredom: 2 } }), ['a recepção pediu mais um item']);
  assert.deepEqual(textos('operador', p({ status: 'BLOQUEADO_NP', operadorId: EU }), meu), ['entrada liberada']);
  assert.deepEqual(textos('operador', alheio, p()), ['voltou para a fila']);
});

test('atraso avisa uma vez, ao passar de 15 minutos', () => {
  for (const tela of ['operador', 'recepcao'] as const) {
    assert.deepEqual(textos(tela, p(), p(), 15 * MIN - 1, 15 * MIN), ['passou de 15 minutos']);
    assert.deepEqual(textos(tela, p(), p(), 15 * MIN, 16 * MIN), []);
  }
});

test('recepção: avisa retorno da governança, não o próprio lançamento', () => {
  assert.deepEqual(textos('recepcao', null, p()), []);
  assert.deepEqual(textos('recepcao', p(), p({ cobrado: true })), []);
  assert.deepEqual(textos('recepcao', p(), p({ status: 'BLOQUEADO_NP' })), ['está NP, libere a entrada']);
  assert.deepEqual(textos('recepcao', p(), p({ status: 'INDISPONIVEL' })), ['não foi entregue']);
  assert.deepEqual(textos('recepcao', p({ status: 'EM_ROTA' }), p({ status: 'ENTREGUE' })), []);
});
