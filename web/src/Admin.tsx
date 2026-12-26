import { useEffect, useState } from 'react';
import { api, type Papel } from './api';
import { useStore, type Catalogo, type Qtds } from './store';

type Linha = { id: number; nome: string; login: string; papel: Papel; ativo: boolean; trocarSenha: boolean };
const PAPEL: Record<Papel, string> = { ADMIN: 'Administrador', RECEPCAO: 'Recepção', OPERADOR: 'Operador', LAVANDERIA: 'Lavanderia' };

export function Admin({ meuId }: { meuId: number }) {
  const [lista, setLista] = useState<Linha[]>([]);
  const [nome, setNome] = useState('');
  const [login, setLogin] = useState('');
  const [papel, setPapel] = useState<Papel>('OPERADOR');
  const [msg, setMsg] = useState('');

  const carregar = () => api<Linha[]>('/usuarios').then(setLista).catch((e) => setMsg(e.message));
  useEffect(() => { carregar(); }, []);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/usuarios', { nome, login, papel });
      setMsg(`Usuário "${login}" criado. Senha inicial: @Mudar123 (troca obrigatória no primeiro acesso).`);
      setNome(''); setLogin('');
      carregar();
    } catch (e) { setMsg((e as Error).message); }
  }

  async function acao(u: Linha, a: 'resetar' | 'desativar' | 'ativar') {
    if (a === 'desativar' && !confirm(`Desativar ${u.nome}? A pessoa sai do sistema na hora.`)) return;
    try {
      await api(`/usuarios/${u.id}/${a}`, {});
      setMsg(a === 'resetar' ? `Senha de ${u.nome} voltou para @Mudar123.` : '');
      carregar();
    } catch (e) { setMsg((e as Error).message); }
  }

  const campo = 'rounded-lg border-2 border-zinc-300 px-3 py-2.5 outline-none focus:border-tinta';
  return (
    <div className="mx-auto max-w-4xl p-6">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">Novo usuário</h2>
      <form onSubmit={criar} className="flex flex-wrap items-end gap-3 rounded-lg bg-superficie p-4">
        <label className="flex flex-col text-sm font-medium">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} className={campo} required /></label>
        <label className="flex flex-col text-sm font-medium">Usuário (login)
          <input value={login} onChange={(e) => setLogin(e.target.value.toLowerCase())} className={campo} autoCapitalize="none" placeholder="ex.: kayc" required />
        </label>
        <label className="flex flex-col text-sm font-medium">Papel
          <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)} className={campo}>
            {Object.entries(PAPEL).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <button className="rounded-lg bg-tinta px-5 py-3 font-bold text-fundo">Criar</button>
      </form>
      {msg && <p role="status" className="mt-3 font-medium">{msg}</p>}

      <Itens />
      <Limites />

      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-500">Usuários ({lista.length})</h2>
      <table className="w-full text-left">
        <thead className="text-sm text-zinc-500"><tr><th className="py-2">Nome</th><th>Login</th><th>Papel</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} className={`border-t border-zinc-200 ${u.ativo ? '' : 'text-zinc-400'}`}>
              <td className="py-3 font-semibold">{u.nome}</td>
              <td>{u.login}</td>
              <td>{PAPEL[u.papel]}</td>
              <td className="text-sm">{!u.ativo ? 'Desativado' : u.trocarSenha ? <span className="text-ambar">Senha padrão</span> : 'Ativo'}</td>
              <td className="space-x-2 text-right text-sm">
                {u.id !== meuId && <>
                  {u.ativo && <button onClick={() => acao(u, 'resetar')} className="rounded px-2 py-1 font-semibold hover:bg-superficie">Resetar senha</button>}
                  <button onClick={() => acao(u, u.ativo ? 'desativar' : 'ativar')} className={`rounded px-2 py-1 font-semibold hover:bg-superficie ${u.ativo ? 'text-sangue' : ''}`}>
                    {u.ativo ? 'Desativar' : 'Reativar'}
                  </button>
                </>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Limite por item, por UH, por dia. Vazio = sem limite. Salva ao sair do campo.
function Limites() {
  const { catalogo } = useStore();
  const [limites, setLimites] = useState<Qtds>({});
  const [msg, setMsg] = useState('');
  const carregar = () => api<Qtds>('/limites').then(setLimites).catch((e) => setMsg(e.message));
  useEffect(() => { carregar(); }, []);

  async function salvar(item: string, texto: string) {
    const limite = texto.trim() === '' ? null : Number(texto);
    if (limite === (limites[item] ?? null)) return;
    try {
      await api('/limites', { item, limite });
      setMsg(limite === null ? `${item}: sem limite` : `${item}: máximo ${limite} por dia`);
    } catch (e) { setMsg((e as Error).message); }
    carregar();
  }

  return (
    <>
      <h2 className="mb-1 mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-500">Limite por UH por dia</h2>
      <p className="mb-3 text-sm text-zinc-500">Deixe vazio para não ter limite.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[...catalogo.ENXOVAL, ...catalogo.COPA].map((i) => (
          <label key={`${i}-${limites[i] ?? ''}`} className="flex items-center justify-between gap-2 rounded-lg bg-superficie px-3 py-2 text-sm font-medium">
            {i}
            <input type="number" min={1} max={50} defaultValue={limites[i] ?? ''} onBlur={(e) => salvar(i, e.target.value)}
              className="w-16 rounded border-2 border-zinc-300 px-2 py-1 text-right tabular-nums outline-none focus:border-tinta" />
          </label>
        ))}
      </div>
      {msg && <p role="status" className="mt-2 text-sm font-medium">{msg}</p>}
    </>
  );
}

const GRUPOS: { id: keyof Catalogo; nome: string }[] = [
  { id: 'ENXOVAL', nome: 'Enxoval / Quarto' },
  { id: 'COPA', nome: 'Frigobar / Copa (pedido)' },
  { id: 'FRIGOBAR', nome: 'Conferência de frigobar (consumo)' },
];

// Adicionar ou remover itens. Remover só tira das telas: pedidos antigos continuam com o nome.
function Itens() {
  const { catalogo } = useStore();
  const [nome, setNome] = useState('');
  const [grupo, setGrupo] = useState<keyof Catalogo>('ENXOVAL');
  const [msg, setMsg] = useState('');

  async function salvar(item: string, g: keyof Catalogo, ativo: boolean) {
    try {
      await api('/itens', { nome: item, grupo: g, ativo });
      setMsg(ativo ? `${item} adicionado` : `${item} removido`);
      return true;
    } catch (e) { setMsg((e as Error).message); return false; }
  }

  return (
    <>
      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-500">Itens</h2>
      <form className="flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (await salvar(nome.trim(), grupo, true)) setNome(''); }}>
        <label className="sr-only" htmlFor="item-nome">Nome do item</label>
        <input id="item-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} placeholder="Ex.: Roupão" required
          className="min-w-0 flex-1 rounded-lg border-2 border-zinc-300 px-3 py-2 outline-none focus:border-tinta" />
        <label className="sr-only" htmlFor="item-grupo">Grupo</label>
        <select id="item-grupo" value={grupo} onChange={(e) => setGrupo(e.target.value as keyof Catalogo)}
          className="rounded-lg border-2 border-zinc-300 px-3 py-2 outline-none focus:border-tinta">
          {GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
        </select>
        <button className="rounded-lg bg-tinta px-4 py-2 font-semibold text-fundo">Adicionar</button>
      </form>
      {msg && <p role="status" className="mt-2 text-sm font-medium">{msg}</p>}
      {GRUPOS.map((g) => (
        <div key={g.id} className="mt-4">
          <p className="mb-1 text-sm text-zinc-500">{g.nome}</p>
          <div className="flex flex-wrap gap-2">
            {catalogo[g.id].map((i) => (
              <span key={i} className="flex items-center gap-1 rounded-lg bg-superficie py-1 pl-3 pr-1 text-sm font-medium">
                {i}
                <button type="button" aria-label={`Remover ${i}`} title="Remover"
                  onClick={() => confirm(`Remover "${i}" das telas?`) && salvar(i, g.id, false)}
                  className="rounded px-2 py-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-sangue">×</button>
              </span>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
