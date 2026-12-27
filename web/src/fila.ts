// O que foi feito sem conexão fica no celular (IndexedDB) até o servidor responder. Sem React, para o store cuidar só da tela.
import type { Usuario } from './api';
import type { Acao, Estoque, Pedido } from './store';

// erro: o servidor recusou; fica até a pessoa ler.
export type Guardada = { chave: string; usuario: number; em: number; caminho: string; corpo: Record<string, unknown>; nome: string; erro?: string };

// Só o que se faz andando pelo hotel. O que a recepção manda (lançar, cobrar, cancelar) precisa chegar a outra pessoa agora:
// guardado pareceria enviado, então continua dando erro na hora.
export const GUARDAVEIS: Partial<Record<Acao['tipo'], Partial<Pedido>>> = {
  registrar: {}, assumir: { status: 'EM_ROTA' }, preparar: { status: 'EM_PREPARO' }, sair: { status: 'EM_ROTA' }, entregar: { status: 'ENTREGUE' },
  parcial: { status: 'PARCIAL' }, indisponivel: { status: 'INDISPONIVEL' }, np: { status: 'BLOQUEADO_NP' }, conferir: { status: 'CONFERIDO' },
  limpeza: { emLimpeza: true }, liberar: { status: 'LIBERADA' }, desfazer: { status: 'EM_ROTA' }, arquivar: { arquivado: true },
};

let banco: Promise<IDBDatabase> | undefined;
async function loja<T>(modo: IDBTransactionMode, usar: (l: IDBObjectStore) => IDBRequest<T>) {
  banco ??= new Promise((ok, nao) => {
    const r = indexedDB.open('pedidos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fila', { keyPath: 'chave' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { banco = undefined; nao(r.error); };
  });
  const t = (await banco).transaction('fila', modo), r = usar(t.objectStore('fila'));
  // Só depois de gravado de verdade: a pessoa pode fechar o sistema logo em seguida.
  return new Promise<T>((ok, nao) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => nao(t.error); });
}
export const guardar = (g: Guardada) => loja('readwrite', (l) => l.put(g));
export const tirar = (chave: string) => loja('readwrite', (l) => l.delete(chave));
// Aparelho dividido: cada pessoa só vê e envia o que é dela.
export const guardadas = async (usuario: number) =>
  (await loja<Guardada[]>('readonly', (l) => l.getAll())).filter((g) => g.usuario === usuario).sort((a, b) => a.em - b.em);

const pedidoDe = (g: Guardada) => Number(g.caminho.match(/^\/pedidos\/(\d+)\/acao$/)?.[1]);

// Mostra o pedido como vai ficar, para a pessoa seguir trabalhando (assumir e depois entregar) sem conexão.
export function comFila(pedidos: Pedido[], fila: Guardada[], u: Usuario) {
  return fila.filter((g) => !g.erro).reduce((ps, g) => ps.map((p) => {
    if (p.id !== pedidoDe(g)) return p;
    const tipo = g.corpo.tipo as Acao['tipo'], dono = ['assumir', 'preparar', 'sair'].includes(tipo) && { operadorId: u.id, operador: u.nome };
    return { ...p, ...GUARDAVEIS[tipo], ...dono };
  }).filter((p) => !p.arquivado), pedidos);
}
export function estoqueComFila(estoque: Estoque[], fila: Guardada[], u: Usuario) {
  return fila.filter((g) => !g.erro && g.caminho === '/estoque').reduce((es, g) => {
    const c = g.corpo as Pick<Estoque, 'andar' | 'item'> & Partial<Estoque>, e = es.find((e) => e.andar === c.andar && e.item === c.item);
    const novo: Estoque = { minimo: 0, contado: null, contadoEm: null, contadoPor: null, ...e, ...c, ...(c.contado != null && { contadoEm: new Date(g.em).toISOString(), contadoPor: u.nome }) };
    return [...es.filter((x) => x !== e), novo];
  }, estoque);
}
