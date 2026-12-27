import { useEffect, useState } from 'react';
import { BellRing, CloudUpload, ConciergeBell, LogOut, Monitor, Settings, Shirt, Smartphone, Users, WifiOff, X } from 'lucide-react';
import { api, esquecer, SemConexao, token, type Usuario } from './api';
import { Ajustes } from './Ajustes';
import { guardadas } from './fila';
import { FEZ } from './Passos';
import { estadoPush, renovarPush, type EstadoPush } from './push';
import { Alertas } from './Alertas';
import { Provider, useStore } from './store';
import { Login, TrocarSenha } from './Login';
import { Recepcao } from './Recepcao';
import { Operador } from './Operador';
import { Admin } from './Admin';
import { Lavanderia } from './Lavanderia';
import { RoomService } from './RoomService';
import { useVoltar } from './ui';

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(!!token());
  const [trocando, setTrocando] = useState(false);
  useVoltar(trocando, () => setTrocando(false));

  useEffect(() => {
    if (!token()) return;
    api<Usuario>('/eu').then((u) => { localStorage.setItem('usuario', JSON.stringify(u)); setUsuario(u); })
      // Sem conexão, abre com quem já estava neste aparelho. O servidor confere de novo a cada envio.
      .catch((e) => { if (e instanceof SemConexao && token()) setUsuario(JSON.parse(localStorage.getItem('usuario') ?? 'null')); })
      .finally(() => setCarregando(false));
  }, []);

  async function sair() {
    const n = usuario ? (await guardadas(usuario.id).catch(() => [])).filter((g) => !g.erro).length : 0;
    if (n && !confirm(`${n} ${n === 1 ? 'ação feita' : 'ações feitas'} sem conexão ainda não ${n === 1 ? 'foi enviada' : 'foram enviadas'}. Só ${n === 1 ? 'vai' : 'vão'} quando você entrar de novo neste celular. Sair mesmo assim?`)) return;
    // Apaga também o registro de avisos deste aparelho. Sem conexão não dá: a pessoa continuaria recebendo.
    try { await api('/sair', {}); } catch (e) {
      if (localStorage.getItem('push') && !confirm(`${(e as Error).message} Se sair agora, este celular continua recebendo avisos. Sair mesmo assim?`)) return;
    }
    esquecer();
    setUsuario(null);
  }

  if (carregando) return null;
  if (!usuario) return <Login entrar={setUsuario} />;
  if (usuario.trocarSenha || trocando)
    return <TrocarSenha usuario={usuario} pronto={(u) => { setUsuario(u); setTrocando(false); }} cancelar={usuario.trocarSenha ? sair : () => setTrocando(false)} />;
  return <Provider usuario={usuario}><Telas sair={sair} trocarSenha={() => setTrocando(true)} /></Provider>;
}

type Visao = 'recepcao' | 'operador' | 'admin' | 'lavanderia' | 'roomservice';

function Telas({ sair, trocarSenha }: { sair: () => void; trocarSenha: () => void }) {
  const { usuario, erro, fecharErro, online, fila, descartar } = useStore();
  const [ajustes, setAjustes] = useState(false);
  useVoltar(ajustes, () => setAjustes(false));
  const [push, setPush] = useState<EstadoPush | null>(null);
  useEffect(() => { renovarPush().catch(() => {}); }, []);
  useEffect(() => { if (!ajustes) estadoPush().then(setPush); }, [ajustes]);
  const [convite, setConvite] = useState(!localStorage.getItem('semConvite'));
  const recusadas = fila.filter((g) => g.erro), espera = fila.length - recusadas.length;
  const inicial = { OPERADOR: 'operador', LAVANDERIA: 'lavanderia', ROOM_SERVICE: 'roomservice', RECEPCAO: 'recepcao', ADMIN: 'recepcao' }[usuario.papel] as Visao;
  const [visao, setVisao] = useState(inicial);
  useVoltar(visao !== inicial, () => setVisao(inicial));
  const admin = usuario.papel === 'ADMIN';
  const tela = usuario.papel === 'LAVANDERIA' ? 'lavanderia' : visao === 'operador' || visao === 'roomservice' ? visao : 'recepcao';
  const ABAS = [['recepcao', 'Recepção', Monitor], ['operador', 'Operador', Smartphone], ['roomservice', 'Room Service', ConciergeBell], ['lavanderia', 'Lavanderia', Shirt], ['admin', 'Usuários', Users]] as const;
  const icone = 'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300';
  return (
    <>
      {/* Altura fixa (h-14): as telas descontam 3.5rem para caber na janela. */}
      <nav className="flex h-14 items-center gap-1 max-sm:gap-0 max-sm:px-1.5 border-b border-zinc-200 bg-superficie px-3 text-sm">
        <span className={`mr-auto min-w-0 truncate pl-1 font-semibold ${admin ? 'hidden sm:inline' : ''}`}>{usuario.nome}</span>
        {(!online || espera > 0) && (
          <span role="status" className={`flex items-center gap-1 whitespace-nowrap px-1 font-semibold ${online ? 'text-ambar' : 'text-sangue'}`}>
            {online ? <CloudUpload size={16} className="shrink-0" /> : <WifiOff size={16} className="shrink-0" />}
            <span className={admin ? 'sr-only lg:not-sr-only' : ''}>{online ? `Enviando ${espera}` : espera ? `Sem conexão · ${espera} ${espera === 1 ? 'guardada' : 'guardadas'}` : 'Sem conexão'}</span>
          </span>
        )}
        {admin && ABAS.map(([v, nome, Icone]) => (
          <button key={v} onClick={() => { setAjustes(false); setVisao(v); }} aria-label={nome} aria-current={visao === v ? 'page' : undefined}
            className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg font-medium md:px-3 ${visao === v ? 'bg-tinta text-fundo' : 'text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300'}`}>
            <Icone size={18} /><span className="hidden md:inline">{nome}</span>
          </button>
        ))}
        <button onClick={() => setAjustes(true)} aria-label="Ajustes" title="Avisos, som e senha" className={`${icone} ${admin ? 'max-sm:ml-auto' : ''}`}><Settings size={18} /></button>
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
        <Alertas key={tela} tela={tela} />
        {/* Feita sem conexão e recusada na chegada (ex.: outra pessoa já entregou): fica até alguém ler. */}
        {recusadas.map((g) => (
          <div key={g.chave} role="alert" className="flex items-center gap-2 rounded-lg bg-sangue pl-4 text-sm text-fundo shadow-lg">
            <span className="min-w-0 flex-1 py-2"><b>{g.nome}</b>: “{FEZ[g.corpo.tipo as string] ?? (g.caminho === '/estoque' ? 'contagem' : 'registro no corredor')}” das {new Date(g.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} não valeu. {g.erro}</span>
            <button onClick={() => descartar(g.chave)} className="min-h-11 shrink-0 rounded-lg px-3 font-bold underline underline-offset-4 hover:bg-black/20">Entendi</button>
          </div>
        ))}
        {convite && !ajustes && (push === 'desligado' || push === 'instalar') && (
          <div className="flex items-center self-start rounded-lg border border-zinc-300 bg-fundo text-sm font-semibold shadow-lg">
            <button onClick={() => setAjustes(true)} className="flex min-h-11 items-center gap-2 pl-4 pr-2 text-left"><BellRing size={18} className="shrink-0" />Receber avisos com a tela apagada</button>
            <button onClick={() => { localStorage.setItem('semConvite', '1'); setConvite(false); }} aria-label="Agora não" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100"><X size={18} /></button>
          </div>
        )}
      </div>
      {ajustes ? <Ajustes fechar={() => setAjustes(false)} trocarSenha={trocarSenha} /> : <>
        {visao === 'recepcao' && <Recepcao />}
        {visao === 'operador' && <Operador />}
        {visao === 'roomservice' && <RoomService />}
        {visao === 'admin' && <Admin meuId={usuario.id} />}
        {visao === 'lavanderia' && <Lavanderia />}
      </>}
    </>
  );
}
