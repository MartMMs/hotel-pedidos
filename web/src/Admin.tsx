import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, type Papel } from './api';
import { useStore, type Catalogo, type Qtds } from './store';
import { Aviso, botao, botaoForte, campo, type Msg } from './ui';

type Linha = { id: number; nome: string; login: string; papel: Papel; ativo: boolean; trocarSenha: boolean };
const PAPEL: Record<Papel, string> = { ADMIN: 'Administrador', RECEPCAO: 'Recepção', OPERADOR: 'Operador', LAVANDERIA: 'Lavanderia' };

export function Admin({ meuId }: { meuId: number }) {
  const [lista, setLista] = useState<Linha[]>([]);
  const [nome, setNome] = useState('');
  const [login, setLogin] = useState('');
  const [papel, setPapel] = useState<Papel>('OPERADOR');
  const [msg, setMsg] = useState<Msg>(null);

  const carregar = () => api<Linha[]>('/usuarios').then(setLista).catch((e) => setMsg({ texto: e.message, erro: true }));
  useEffect(() => { carregar(); }, []);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/usuarios', { nome, login, papel });
      setMsg({ texto: `Usuário "${login}" criado. Senha inicial: @Mudar123 (troca obrigatória no primeiro acesso).` });
      setNome(''); setLogin('');
      carregar();
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
  }

  async function acao(u: Linha, a: 'resetar' | 'desativar' | 'ativar') {
    if (a === 'resetar' && !confirm(`Voltar a senha de ${u.nome} para a inicial? A pessoa sai do sistema na hora.`)) return;
    if (a === 'desativar' && !confirm(`Desativar ${u.nome}? A pessoa sai do sistema na hora.`)) return;
    try {
      await api(`/usuarios/${u.id}/${a}`, {});
      setMsg({ texto: a === 'resetar' ? `Senha de ${u.nome} voltou para @Mudar123.` : `${u.nome} ${a === 'ativar' ? 'reativado' : 'desativado'}` });
      carregar();
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
  }

  const rotulo = 'flex min-w-0 flex-1 basis-44 flex-col gap-1 text-sm font-medium';
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 p-4 sm:p-6">
      <section>
        <h2 className="mb-2 font-bold">Novo usuário</h2>
        <form onSubmit={criar} className="flex flex-wrap items-end gap-3 rounded-lg bg-superficie p-4">
          <label className={rotulo}>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} className={`${campo} text-base`} autoComplete="off" required /></label>
          <label className={rotulo}>Usuário (login)
            <input value={login} onChange={(e) => setLogin(e.target.value.toLowerCase())} className={`${campo} text-base`} autoCapitalize="none" autoComplete="off" placeholder="ex.: kayc" required />
          </label>
          <label className={rotulo}>Papel
            <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)} className={`${campo} text-base`}>
              {Object.entries(PAPEL).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <button className={`${botaoForte} flex-1 sm:flex-none`}>Criar</button>
        </form>
        <Aviso msg={msg} />
      </section>

      <section>
        <h2 className="mb-2 font-bold">Usuários <span className="font-normal tabular-nums text-zinc-500">({lista.length})</span></h2>
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
          {lista.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
              <div className="min-w-0 flex-1 basis-48">
                <div className={`break-words font-semibold ${u.ativo ? '' : 'text-zinc-500'}`}>{u.nome}</div>
                <div className="break-words text-sm text-zinc-600">{u.login} · {PAPEL[u.papel]}{u.id === meuId && ' · Você'}{!u.ativo && ' · Desativado'}</div>
                {u.ativo && u.trocarSenha && <div className="text-sm font-semibold text-ambar">Ainda com a senha inicial</div>}
              </div>
              {u.id !== meuId && (
                <div className="flex gap-2">
                  {u.ativo && <button onClick={() => acao(u, 'resetar')} className={botao}>Resetar senha</button>}
                  <button onClick={() => acao(u, u.ativo ? 'desativar' : 'ativar')} className={`${botao} ${u.ativo ? 'text-sangue' : ''}`}>{u.ativo ? 'Desativar' : 'Reativar'}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <Itens />
      <Limites />
    </div>
  );
}

// Limite por item, por UH, por dia. Vazio = sem limite. Salva ao sair do campo.
function Limites() {
  const { catalogo } = useStore();
  const [limites, setLimites] = useState<Qtds>({});
  const [msg, setMsg] = useState<Msg>(null);
  const carregar = () => api<Qtds>('/limites').then(setLimites).catch((e) => setMsg({ texto: e.message, erro: true }));
  useEffect(() => { carregar(); }, []);

  async function salvar(item: string, texto: string) {
    const limite = texto.trim() === '' ? null : Number(texto);
    if (limite === (limites[item] ?? null)) return;
    try {
      await api('/limites', { item, limite });
      setMsg({ texto: limite === null ? `Salvo. ${item}: sem limite` : `Salvo. ${item}: máximo ${limite} por dia` });
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
    carregar();
  }

  return (
    <section>
      <h2 className="font-bold">Limite por UH por dia</h2>
      <p className="text-sm text-zinc-600">Deixe vazio para não ter limite. Salva sozinho ao sair do campo.</p>
      <Aviso msg={msg} />
      <div className="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {[...catalogo.ENXOVAL, ...catalogo.COPA].map((i) => (
          <label key={`${i}-${limites[i] ?? ''}`} className="flex items-center justify-between gap-2 rounded-lg bg-superficie py-1.5 pl-3 pr-1.5 text-sm font-medium">
            <span className="min-w-0 break-words">{i}</span>
            <input type="number" inputMode="numeric" min={1} max={50} defaultValue={limites[i] ?? ''} onBlur={(e) => salvar(i, e.target.value)}
              className={`${campo} w-16 shrink-0 text-right text-base tabular-nums`} />
          </label>
        ))}
      </div>
    </section>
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
  const [msg, setMsg] = useState<Msg>(null);

  async function salvar(item: string, g: keyof Catalogo, ativo: boolean) {
    try {
      await api('/itens', { nome: item, grupo: g, ativo });
      setMsg({ texto: ativo ? `${item} adicionado` : `${item} removido das telas` });
      return true;
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }); return false; }
  }

  return (
    <section>
      <h2 className="mb-2 font-bold">Itens</h2>
      <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); if (await salvar(nome.trim(), grupo, true)) setNome(''); }}>
        <label className="flex min-w-0 flex-1 basis-44 flex-col gap-1 text-sm font-medium">Nome do item
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} placeholder="Ex.: Roupão" autoComplete="off" required className={`${campo} text-base`} />
        </label>
        <label className="flex min-w-0 flex-1 basis-44 flex-col gap-1 text-sm font-medium">Onde aparece
          <select value={grupo} onChange={(e) => setGrupo(e.target.value as keyof Catalogo)} className={`${campo} w-full text-base`}>
            {GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </select>
        </label>
        <button className={`${botaoForte} flex-1 sm:flex-none`}>Adicionar</button>
      </form>
      <Aviso msg={msg} />
      {GRUPOS.map((g) => (
        <div key={g.id} className="mt-4">
          <h3 className="mb-1 text-sm text-zinc-600">{g.nome}</h3>
          <ul className="flex flex-wrap gap-2">
            {catalogo[g.id].map((i) => (
              <li key={i} className="flex items-center rounded-lg bg-superficie pl-3 text-sm font-medium">
                {i}
                <button type="button" aria-label={`Remover ${i}`} onClick={() => confirm(`Remover "${i}" das telas?`) && salvar(i, g.id, false)}
                  className="grid h-11 w-11 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 hover:text-sangue"><X size={16} /></button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
