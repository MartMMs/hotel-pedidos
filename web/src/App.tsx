import { useEffect, useState } from 'react';
import { KeyRound, LogOut, Monitor, Shirt, Smartphone, Users, WifiOff } from 'lucide-react';
import { api, token, type Usuario } from './api';
import { Provider, useStore } from './store';
import { Login, TrocarSenha } from './Login';
import { Recepcao } from './Recepcao';
import { Operador } from './Operador';
import { Admin } from './Admin';
import { Lavanderia } from './Lavanderia';

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(!!token());
  const [trocando, setTrocando] = useState(false);

  useEffect(() => {
    if (!token()) return;
    api<Usuario>('/eu').then(setUsuario).catch(() => {}).finally(() => setCarregando(false));
  }, []);

  async function sair() {
    await api('/sair', {}).catch(() => {});
    localStorage.removeItem('token');
    setUsuario(null);
  }

  if (carregando) return null;
  if (!usuario) return <Login entrar={setUsuario} />;
  if (usuario.trocarSenha || trocando)
    return <TrocarSenha usuario={usuario} pronto={(u) => { setUsuario(u); setTrocando(false); }} cancelar={usuario.trocarSenha ? sair : () => setTrocando(false)} />;
  return <Provider usuario={usuario}><Telas sair={sair} trocarSenha={() => setTrocando(true)} /></Provider>;
}

type Visao = 'recepcao' | 'operador' | 'admin' | 'lavanderia';

function Telas({ sair, trocarSenha }: { sair: () => void; trocarSenha: () => void }) {
  const { usuario, erro, online } = useStore();
  const [visao, setVisao] = useState<Visao>({ OPERADOR: 'operador', LAVANDERIA: 'lavanderia', RECEPCAO: 'recepcao', ADMIN: 'recepcao' }[usuario.papel] as Visao);
  const aba = (v: Visao) => `flex items-center gap-1.5 rounded-md px-3 py-1 ${visao === v ? 'bg-tinta text-fundo' : 'text-zinc-600 hover:bg-zinc-200'}`;
  return (
    <>
      <nav className="flex items-center gap-2 border-b border-zinc-200 bg-superficie px-4 py-2 text-sm">
        <span className="mr-auto min-w-0 truncate font-semibold">{usuario.nome}</span>
        {!online && <span className="flex items-center gap-1 font-semibold text-sangue"><WifiOff size={16} />Sem conexão</span>}
        {usuario.papel === 'ADMIN' && <>
          <button className={aba('recepcao')} onClick={() => setVisao('recepcao')} aria-label="Recepção"><Monitor size={16} /><span className="hidden sm:inline">Recepção</span></button>
          <button className={aba('operador')} onClick={() => setVisao('operador')} aria-label="Operador"><Smartphone size={16} /><span className="hidden sm:inline">Operador</span></button>
          <button className={aba('lavanderia')} onClick={() => setVisao('lavanderia')} aria-label="Lavanderia"><Shirt size={16} /><span className="hidden sm:inline">Lavanderia</span></button>
          <button className={aba('admin')} onClick={() => setVisao('admin')} aria-label="Usuários"><Users size={16} /><span className="hidden sm:inline">Usuários</span></button>
        </>}
        <button onClick={trocarSenha} aria-label="Trocar senha" title="Trocar senha" className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-200"><KeyRound size={16} /></button>
        <button onClick={sair} aria-label="Sair" title="Sair" className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-200"><LogOut size={16} /></button>
      </nav>
      {erro && <div role="alert" className="fixed inset-x-0 top-12 z-50 mx-auto w-fit rounded-lg bg-sangue px-4 py-2 font-semibold text-fundo">{erro}</div>}
      {visao === 'recepcao' && <Recepcao />}
      {visao === 'operador' && <Operador />}
      {visao === 'admin' && <Admin meuId={usuario.id} />}
      {visao === 'lavanderia' && <Lavanderia />}
    </>
  );
}
