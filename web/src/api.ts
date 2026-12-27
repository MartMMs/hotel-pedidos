export type Papel = 'ADMIN' | 'RECEPCAO' | 'OPERADOR' | 'LAVANDERIA' | 'ROOM_SERVICE';
export type Usuario = { id: number; nome: string; login: string; papel: Papel; trocarSenha: boolean };

export const token = () => localStorage.getItem('token') ?? '';

// Não chegou resposta do servidor: dá para tentar de novo. Diferente de uma recusa, que traz o motivo.
export class SemConexao extends Error {
  constructor() { super('Sem conexão com o servidor. Confira o Wi-Fi e tente de novo.'); }
}
export function esquecer() { for (const k of ['token', 'usuario', 'foto']) localStorage.removeItem(k); }

export async function api<T = unknown>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    // Gravação só tem prazo se levar chave: sem ela, cortada no meio, poderia ser lançada duas vezes.
    signal: corpo === undefined || (corpo as { chave?: string }).chave ? AbortSignal.timeout(10_000) : undefined,
  }).catch(() => { throw new SemConexao(); });
  if ([502, 503, 504].includes(r.status)) throw new SemConexao();
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/login') {
    esquecer();
    location.reload();
    throw new SemConexao(); // o que está guardado no celular espera a pessoa entrar de novo
  }
  if (!r.ok) throw new Error(dados.erro ?? 'Sem conexão com o servidor');
  return dados;
}
