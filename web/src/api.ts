export type Papel = 'ADMIN' | 'RECEPCAO' | 'OPERADOR' | 'LAVANDERIA';
export type Usuario = { id: number; nome: string; login: string; papel: Papel; trocarSenha: boolean };

export const token = () => localStorage.getItem('token') ?? '';

export async function api<T = unknown>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    // Só leitura tem prazo: gravação cortada no meio poderia ser lançada duas vezes.
    signal: corpo === undefined ? AbortSignal.timeout(10_000) : undefined,
  }).catch(() => { throw new Error('Sem conexão com o servidor. Confira o Wi-Fi e tente de novo.'); });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/login') {
    localStorage.removeItem('token');
    location.reload();
  }
  if (!r.ok) throw new Error(dados.erro ?? 'Sem conexão com o servidor');
  return dados;
}
