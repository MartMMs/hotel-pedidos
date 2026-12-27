import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as regras from './regras.ts';
import { avisosNovos, prioridade, soltos, COLETA, CONFERENCIA, ESPECIAIS, INSPECAO, type Tela } from '../web/src/avisos.ts';
import type { Pedido } from '../web/src/store.tsx';

const EU = 2, OUTRO = 3, MIN = 60_000;
const p = (x: Partial<Pedido> = {}): Pedido => ({
  id: 1, setor: 'GOVERNANCA', agendadoPara: null, uh: '1412', itens: { Edredom: 1 }, novos: [], obs: '', status: 'AGUARDANDO', operadorId: null, operador: null, motivo: null,
  entregues: null, consumo: null, porOperador: false, cobrado: false, arquivado: false, criadoEm: 0, finalizadoEm: null, extras: null, balcao: false, emLimpeza: false, solicitante: 'Isa', ...x,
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

test('operador: cancelado toca só para quem assumiu; soltar não toca para quem soltou', () => {
  const meu = p({ status: 'EM_ROTA', operadorId: EU }), alheio = p({ status: 'EM_ROTA', operadorId: OUTRO });
  assert.deepEqual(textos('operador', meu, { ...meu, status: 'CANCELADO' }), ['foi cancelado, não leve']);
  assert.deepEqual(textos('operador', alheio, { ...alheio, status: 'CANCELADO' }), []);
  assert.deepEqual(textos('recepcao', meu, { ...meu, status: 'CANCELADO' }), []);
  soltos.add(1);
  assert.deepEqual(textos('operador', meu, p()), []);
  assert.deepEqual(textos('operador', alheio, p()), ['voltou para a fila']); // vale uma vez só
});

test('nomes dos serviços iguais no servidor e na tela', () => assert.deepEqual(ESPECIAIS, regras.ESPECIAIS));

test('topo da fila: balcão, frigobar, atrasado', () => {
  const f = [p({ id: 1 }), p({ id: 2, cobrado: true }), p({ id: 3, itens: { [CONFERENCIA]: 1 } }), p({ id: 4, itens: { [INSPECAO]: 1 }, balcao: true })];
  assert.deepEqual(f.sort((a, b) => prioridade(a, 0) - prioridade(b, 0)).map((x) => x.id), [4, 3, 2, 1]);
});

test('inspeção: balcão avisa o operador; limpeza e liberação avisam a recepção uma vez', () => {
  const i = p({ itens: { [INSPECAO]: 1 }, balcao: true }), meu = { ...i, status: 'EM_ROTA' as const, operadorId: EU };
  assert.deepEqual(textos('operador', null, i), ['hóspede no balcão']);
  assert.deepEqual(textos('recepcao', meu, { ...meu, emLimpeza: true }), ['está em limpeza']);
  assert.deepEqual(textos('recepcao', { ...meu, emLimpeza: true }, { ...meu, emLimpeza: true }), []);
  assert.deepEqual(textos('recepcao', { ...meu, emLimpeza: true }, { ...meu, emLimpeza: true, status: 'LIBERADA' }), ['pode liberar']);
});

test('lavanderia só é chamada para a coleta', () => {
  assert.deepEqual(textos('lavanderia', null, p()), []);
  assert.deepEqual(textos('lavanderia', null, p({ itens: { [COLETA]: 1 } })), ['pedido novo']);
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

test('Room Service: só a equipe dele é chamada; hora marcada avisa 15 min antes', () => {
  const rs = p({ setor: 'ROOM_SERVICE' }), marcado = p({ setor: 'ROOM_SERVICE', agendadoPara: 60 * MIN });
  assert.deepEqual(textos('operador', null, rs), []);
  assert.deepEqual(textos('roomservice', null, p()), []);
  assert.deepEqual(textos('roomservice', null, rs), ['pedido novo']);
  assert.match(textos('roomservice', null, marcado)[0], /^agendado \d\d:/);
  assert.deepEqual(textos('roomservice', marcado, marcado, 30 * MIN, 44 * MIN), []); // antes disso não conta atraso
  assert.match(textos('roomservice', marcado, marcado, 44 * MIN, 45 * MIN)[0], /^prepare/);
  assert.match(textos('recepcao', marcado, marcado, 59 * MIN, 60 * MIN)[0], /^era às/);
  assert.deepEqual(textos('roomservice', { ...rs, criadoEm: 5000 }, { ...rs, criadoEm: 5000 }, 0, 9000), []); // relógio da tela atrasado
  const preparo = { ...rs, status: 'EM_PREPARO' as const, operadorId: OUTRO };
  assert.deepEqual(textos('roomservice', preparo, { ...preparo, cobrado: true }), ['o hóspede cobrou']); // vale para a equipe toda
  assert.deepEqual(textos('roomservice', preparo, { ...preparo, uh: '2203' }), ['trocou de UH, era 1412']);
  assert.deepEqual(textos('roomservice', preparo, { ...preparo, status: 'CANCELADO' }), ['foi cancelado, não leve']);
  assert.deepEqual(textos('roomservice', rs, preparo), []);
});
