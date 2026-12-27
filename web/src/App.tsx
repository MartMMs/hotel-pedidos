import { useEffect, useState } from 'react';
import { KeyRound, LogOut, Monitor, Shirt, Smartphone, Users, WifiOff, X } from 'lucide-react';
import { api, token, type Usuario } from './api';
import { Alertas } from './Alertas';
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
  const { usuario, erro, fecharErro, online } = useStore();
  const [visao, setVisao] = useState<Visao>({ OPERADOR: 'operador', LAVANDERIA: 'lavanderia', RECEPCAO: 'recepcao', ADMIN: 'recepcao' }[usuario.papel] as Visao);
  const admin = usuario.papel === 'ADMIN';
  const ABAS = [['recepcao', 'Recepção', Monitor], ['operador', 'Operador', Smartphone], ['lavanderia', 'Lavanderia', Shirt], ['admin', 'Usuários', Users]] as const;
  const icone = 'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300';
  return (
    <>
      {/* Altura fixa (h-14): as telas descontam 3.5rem para caber na janela. */}
      <nav className="flex h-14 items-center gap-1 border-b border-zinc-200 bg-superficie px-3 text-sm">
        <span className={`mr-auto min-w-0 truncate pl-1 font-semibold ${admin ? 'hidden sm:inline' : ''}`}>{usuario.nome}</span>
        {!online && <span role="status" className="flex items-center gap-1 whitespace-nowrap px-2 font-semibold text-sangue"><WifiOff size={16} /><span className={admin ? 'sr-only sm:not-sr-only' : ''}>Sem conexão</span></span>}
        {admin && ABAS.map(([v, nome, Icone]) => (
          <button key={v} onClick={() => setVisao(v)} aria-label={nome} aria-current={visao === v ? 'page' : undefined}
            className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg font-medium md:px-3 ${visao === v ? 'bg-tinta text-fundo' : 'text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300'}`}>
            <Icone size={18} /><span className="hidden md:inline">{nome}</span>
          </button>
        ))}
        <button onClick={trocarSenha} aria-label="Trocar senha" title="Trocar senha" className={`${icone} ${admin ? 'max-sm:ml-auto' : ''}`}><KeyRound size={18} /></button>
        <button onClick={sair} aria-label="Sair" title="Sair" className={icone}><LogOut size={18} /></button>
      </nav>
      {/* Fica por cima do menu: não esconde pedido nem empurra os botões na hora do toque. */}
      <div className="pointer-events-none fixed inset-x-1 top-0.5 z-50 flex flex-col gap-2 *:pointer-events-auto sm:right-auto sm:w-lg">
        {erro && (
          <div role="alert" className="flex items-center gap-1 self-start rounded-lg bg-sangue pl-4 font-semibold text-fundo">
            <span className="py-2">{erro}</span>
            <button onClick={fecharErro} aria-label="Fechar aviso" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-black/20 focus-visible:-outline-offset-4 focus-visible:outline-fundo"><X size={18} /></button>
          </div>
        )}
        {/* O admin que está em Usuários ou Lavanderia continua recebendo os avisos da recepção. */}
        {usuario.papel !== 'LAVANDERIA' && <Alertas key={visao === 'operador' ? 'operador' : 'recepcao'} tela={visao === 'operador' ? 'operador' : 'recepcao'} />}
      </div>
      {visao === 'recepcao' && <Recepcao />}
      {visao === 'operador' && <Operador />}
      {visao === 'admin' && <Admin meuId={usuario.id} />}
      {visao === 'lavanderia' && <Lavanderia />}
    </>
  );
}
