import { useState } from 'react';
import { api, type Usuario } from './api';
import { botaoForte, campo as base } from './ui';

const campo = `${base} w-full py-3 text-lg`;
const enviarCls = `${botaoForte} min-h-14 text-lg`;

export function Login({ entrar }: { entrar: (u: Usuario) => void }) {
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>('/login', { login, senha });
      localStorage.setItem('token', r.token);
      localStorage.setItem('usuario', JSON.stringify(r.usuario));
      entrar(r.usuario);
    } catch (e) { setErro((e as Error).message); setEnviando(false); }
  }
  return (
    <form onSubmit={enviar} className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Pedidos do Hotel</h1>
      <div>
        <label htmlFor="login" className="mb-1 block text-sm font-medium">Usuário</label>
        <input id="login" autoFocus autoCapitalize="none" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required className={campo} />
      </div>
      <div>
        <label htmlFor="senha" className="mb-1 block text-sm font-medium">Senha</label>
        <input id="senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required className={campo} />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-sangue">{erro}</p>}
      <button disabled={enviando} className={enviarCls}>{enviando ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}

export function TrocarSenha({ usuario, pronto, cancelar }: { usuario: Usuario; pronto: (u: Usuario) => void; cancelar?: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repete, setRepete] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (nova !== repete) return setErro('As duas senhas novas não são iguais');
    setErro('');
    setEnviando(true);
    try { pronto(await api<Usuario>('/senha', { atual, nova })); } catch (e) { setErro((e as Error).message); setEnviando(false); }
  }
  return (
    <form onSubmit={enviar} className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Olá, {usuario.nome}</h1>
      {usuario.trocarSenha && <p className="text-zinc-600">No primeiro acesso, troque a senha padrão por uma só sua.</p>}
      <div>
        <label htmlFor="atual" className="mb-1 block text-sm font-medium">Senha atual</label>
        <input id="atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} required className={campo} autoFocus />
      </div>
      <div>
        <label htmlFor="nova" className="mb-1 block text-sm font-medium">Nova senha (pelo menos 8 caracteres)</label>
        <input id="nova" type="password" minLength={8} autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} required className={campo} />
      </div>
      <div>
        <label htmlFor="repete" className="mb-1 block text-sm font-medium">Repita a nova senha</label>
        <input id="repete" type="password" autoComplete="new-password" value={repete} onChange={(e) => setRepete(e.target.value)} required className={campo} />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-sangue">{erro}</p>}
      <button disabled={enviando} className={enviarCls}>{enviando ? 'Salvando…' : 'Salvar senha'}</button>
      {cancelar && <button type="button" onClick={cancelar} className="min-h-11 rounded-lg text-zinc-600 hover:bg-zinc-100">Cancelar</button>}
    </form>
  );
}
