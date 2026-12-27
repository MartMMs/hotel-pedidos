// Quem precisa ser chamado, e por quê. Sem React nem banco, para poder testar (server/avisos.test.ts).
import type { Pedido, Qtds } from './store';

const MIN = 60_000;
export const minutos = (p: Pedido, agora: number) => Math.floor((agora - p.criadoEm) / MIN);
export const urgente = (p: Pedido, agora: number) => p.cobrado || minutos(p, agora) >= 15;
export const atencao = (p: Pedido, agora: number) => !urgente(p, agora) && minutos(p, agora) >= 10;

export type Tela = 'recepcao' | 'operador';
// Guarda o status da hora do aviso: quando ele muda, alguém já cuidou e o aviso some.
export type Aviso = { id: number; status: Pedido['status']; texto: string; grave: boolean };
type Foto = { pedidos: Pedido[]; agora: number };

const soma = (q: Qtds) => Object.values(q).reduce((s, n) => s + n, 0);
const RETORNO: Partial<Record<Pedido['status'], string>> = {
  BLOQUEADO_NP: 'está NP, libere a entrada', PARCIAL: 'entrega parcial', INDISPONIVEL: 'não foi entregue', CONFERIDO: 'frigobar conferido',
};

export function avisosNovos(antes: Foto, depois: Foto, tela: Tela, meuId: number): Aviso[] {
  const velhos = new Map(antes.pedidos.map((p) => [p.id, p]));
  return depois.pedidos.flatMap((p) => {
    const a = velhos.get(p.id);
    const livre = p.status === 'AGUARDANDO', meu = p.status === 'EM_ROTA' && p.operadorId === meuId;
    const aviso = (texto: string, grave = false) => [{ id: p.id, status: p.status, texto, grave }];
    const atrasou = !!a && !urgente(a, antes.agora) && urgente(p, depois.agora);

    if (tela === 'recepcao') {
      const retorno = RETORNO[p.status];
      if (retorno && a?.status !== p.status) return aviso(retorno, p.status === 'BLOQUEADO_NP');
      // Se a própria recepção marcou "Cobrar", ela já sabe.
      return (livre || p.status === 'EM_ROTA') && atrasou && !p.cobrado ? aviso('passou de 15 minutos', true) : [];
    }
    if (!livre && !meu) return [];
    if (!a) return livre ? aviso('pedido novo') : [];
    if (livre && a.status !== 'AGUARDANDO') return aviso('voltou para a fila', true);
    if (p.cobrado && !a.cobrado) return aviso('o hóspede cobrou', true);
    if (meu && a.status === 'BLOQUEADO_NP') return aviso('entrada liberada');
    if (soma(p.itens) > soma(a.itens)) return aviso('a recepção pediu mais um item');
    return atrasou ? aviso('passou de 15 minutos', true) : [];
  });
}
