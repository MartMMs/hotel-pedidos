import { useState } from 'react';
import { api, type Usuario } from './api';

const campo = 'w-full rounded-lg border-2 border-zinc-300 px-4 py-3 text-lg outline-none focus:border-tinta';

export function Login({ entrar }: { entrar: (u: Usuario) => void }) {
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ token: string; usuario: Usuario }>('/login', { login, senha });
      localStorage.setItem('token', r.token);
      entrar(r.usuario);
    } catch (e) { setErro((e as Error).message); }
  }
  return (
    <form onSubmit={enviar} className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Entregas do Hotel</h1>
      <div>
        <label htmlFor="login" className="mb-1 block text-sm font-medium">Usuário</label>
        <input id="login" autoFocus autoCapitalize="none" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} className={campo} />
      </div>
      <div>
        <label htmlFor="senha" className="mb-1 block text-sm font-medium">Senha</label>
        <input id="senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className={campo} />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-sangue">{erro}</p>}
      <button className="rounded-lg bg-tinta py-4 text-lg font-bold text-fundo">Entrar</button>
    </form>
  );
}

export function TrocarSenha({ usuario, pronto, cancelar }: { usuario: Usuario; pronto: (u: Usuario) => void; cancelar?: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repete, setRepete] = useState('');
  const [erro, setErro] = useState('');
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (nova !== repete) return setErro('As duas senhas novas não são iguais');
    try { pronto(await api<Usuario>('/senha', { atual, nova })); } catch (e) { setErro((e as Error).message); }
  }
  return (
    <form onSubmit={enviar} className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Olá, {usuario.nome}</h1>
      {usuario.trocarSenha && <p className="text-zinc-600">No primeiro acesso, troque a senha padrão por uma só sua.</p>}
      <div>
        <label htmlFor="atual" className="mb-1 block text-sm font-medium">Senha atual</label>
        <input id="atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} className={campo} autoFocus />
      </div>
      <div>
        <label htmlFor="nova" className="mb-1 block text-sm font-medium">Nova senha (mín. 8 caracteres)</label>
        <input id="nova" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} className={campo} />
      </div>
      <div>
        <label htmlFor="repete" className="mb-1 block text-sm font-medium">Repita a nova senha</label>
        <input id="repete" type="password" autoComplete="new-password" value={repete} onChange={(e) => setRepete(e.target.value)} className={campo} />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-sangue">{erro}</p>}
      <button className="rounded-lg bg-tinta py-4 text-lg font-bold text-fundo">Salvar senha</button>
      {cancelar && <button type="button" onClick={cancelar} className="py-2 text-zinc-600">Cancelar</button>}
    </form>
  );
}
