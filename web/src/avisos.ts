// Quem precisa ser chamado, e por quê. Sem React nem banco, para poder testar (server/avisos.test.ts).
import type { Pedido, Qtds } from './store';

// Iguais aos do servidor (regras.ts); avisos.test.ts confere.
export const CONFERENCIA = 'Conferência Frigobar';
export const INSPECAO = 'Inspeção de UH';
export const COLETA = 'Coleta de roupa para lavar';
export const SERVICOS = ['Trancar/destrancar porta conjugada', 'Solicitar mensageiro', COLETA];
export const ESPECIAIS = [CONFERENCIA, INSPECAO, ...SERVICOS];
export const especial = (p: Pedido) => ESPECIAIS.some((i) => i in p.itens);

const MIN = 60_000;
// Pedido com hora marcada só entra na fila 15 min antes; o atraso conta a partir daí, então na hora combinada ele já está atrasado.
export const inicio = (p: Pedido) => (p.agendadoPara ? p.agendadoPara - 15 * MIN : p.criadoEm);
// O relógio da tela pode estar segundos atrás da criação: sem hora marcada, nunca é cedo.
export const cedo = (p: Pedido, agora: number) => !!p.agendadoPara && agora < inicio(p);
export const minutos = (p: Pedido, agora: number) => Math.floor((agora - inicio(p)) / MIN);
export const urgente = (p: Pedido, agora: number) => p.cobrado || minutos(p, agora) >= 15;
export const atencao = (p: Pedido, agora: number) => !urgente(p, agora) && minutos(p, agora) >= 10;

// Menor vem primeiro na fila do operador; 3 = na ordem dos andares.
export const prioridade = (p: Pedido, agora: number) => (p.balcao ? 0 : CONFERENCIA in p.itens ? 1 : urgente(p, agora) ? 2 : 3);

export type Tela = 'recepcao' | 'operador' | 'lavanderia' | 'roomservice';
// Guarda o status da hora do aviso: quando ele muda, alguém já cuidou e o aviso some.
export type Aviso = { id: number; status: Pedido['status']; texto: string; grave: boolean };
type Foto = { pedidos: Pedido[]; agora: number };

const soma = (q: Qtds) => Object.values(q).reduce((s, n) => s + n, 0);
const RETORNO: Partial<Record<Pedido['status'], string>> = {
  BLOQUEADO_NP: 'está NP, libere a entrada', PARCIAL: 'entrega parcial', INDISPONIVEL: 'não foi entregue', CONFERIDO: 'frigobar conferido', LIBERADA: 'pode liberar',
};

// Pedidos que esta pessoa acabou de soltar: o próprio celular não precisa tocar.
export const soltos = new Set<number>();

export function avisosNovos(antes: Foto, depois: Foto, tela: Tela, meuId: number): Aviso[] {
  const hora = (p: Pedido) => new Date(p.agendadoPara!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const velhos = new Map(antes.pedidos.map((p) => [p.id, p]));
  return depois.pedidos.flatMap((p) => {
    const a = velhos.get(p.id), rs = p.setor === 'ROOM_SERVICE';
    // No Room Service o pedido é da equipe toda.
    const livre = p.status === 'AGUARDANDO', andando = p.status === 'EM_ROTA' || p.status === 'EM_PREPARO', meu = andando && (rs || p.operadorId === meuId);
    const aviso = (texto: string, grave = false) => [{ id: p.id, status: p.status, texto, grave }];
    const atrasou = !!a && !urgente(a, antes.agora) && urgente(p, depois.agora), atraso = p.agendadoPara ? `era às ${hora(p)}` : 'passou de 15 minutos';

    if (tela === 'recepcao') {
      const retorno = RETORNO[p.status];
      if (retorno && a?.status !== p.status) return aviso(retorno, p.status === 'BLOQUEADO_NP');
      if (p.emLimpeza && !a?.emLimpeza && p.status === 'EM_ROTA') return aviso('está em limpeza');
      // Se a própria recepção marcou "Cobrar", ela já sabe.
      return (livre || andando) && atrasou && !p.cobrado ? aviso(atraso, true) : [];
    }
    if (rs !== (tela === 'roomservice')) return [];
    if (tela === 'lavanderia' && !(COLETA in p.itens)) return [];
    if (p.status === 'CANCELADO') return a?.status !== p.status && (rs || p.operadorId === meuId) ? aviso(especial(p) ? 'foi cancelado' : 'foi cancelado, não leve', true) : [];
    if (!livre && !meu) return [];
    if (!a) return livre ? (p.balcao ? aviso('hóspede no balcão', true) : aviso(p.agendadoPara ? `agendado ${hora(p)}` : 'pedido novo')) : [];
    if (livre && a.status !== 'AGUARDANDO') return soltos.delete(p.id) ? [] : aviso('voltou para a fila', true);
    if (p.uh !== a.uh) return aviso(`trocou de UH, era ${a.uh}`, true);
    if (livre && cedo(a, antes.agora) && !cedo(p, depois.agora)) return aviso(`prepare: é às ${hora(p)}`, true);
    if (p.cobrado && !a.cobrado) return aviso('o hóspede cobrou', true);
    if (meu && a.status === 'BLOQUEADO_NP') return aviso('entrada liberada');
    if (soma(p.itens) > soma(a.itens)) return aviso('a recepção pediu mais um item');
    return atrasou ? aviso(atraso, true) : [];
  });
}
