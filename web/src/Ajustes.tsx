import { useEffect, useState } from 'react';
import { ArrowLeft, BellRing, KeyRound, Smartphone, Volume2 } from 'lucide-react';
import { api } from './api';
import { ligarSom, tocar } from './Alertas';
import { desligarPush, estadoPush, instalado, instalar, ligarPush, noIphone, type EstadoPush } from './push';
import { Aviso, botao, botaoForte, type Msg } from './ui';

const NO_IPHONE = 'No Safari, toque em Compartilhar e em “Adicionar à Tela de Início”. Depois abra o sistema pelo ícone novo.';
const EXPLICA: Record<EstadoPush, string> = {
  ligado: 'Ligado neste aparelho. Desligue ou saia do sistema no fim do turno para não receber em casa.',
  desligado: 'O celular avisa mesmo bloqueado ou com o sistema fechado.',
  bloqueado: 'Bloqueado neste navegador. Libere as notificações deste site nas configurações do celular e abra o sistema de novo.',
  instalar: `Para receber avisos no iPhone, instale o sistema. ${NO_IPHONE}`,
  semHttps: 'Ainda não funciona neste endereço: falta o HTTPS. Até lá, deixe o sistema aberto e a tela acesa.',
  semSuporte: 'Este navegador não recebe avisos. Use o Chrome atualizado.',
};

export function Ajustes({ fechar, trocarSenha }: { fechar: () => void; trocarSenha: () => void }) {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { estadoPush().then(setEstado); }, []);

  async function fazer(f: () => Promise<Msg>) {
    setOcupado(true);
    setMsg(null);
    try { setMsg(await f()); } catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
    setEstado(await estadoPush());
    setOcupado(false);
  }
  const testar = () => fazer(async () => {
    const { ok } = await api<{ ok: boolean }>('/push/teste', {});
    return ok ? { texto: 'Apague a tela agora. O aviso chega em 10 segundos.' } : { texto: 'Este aparelho não está registrado. Desligue e ligue de novo.', erro: true };
  });

  const secao = 'flex flex-col gap-2 border-t border-zinc-200 py-4', titulo = 'flex items-center gap-2 font-bold';
  return (
    <div className="mx-auto w-full max-w-md px-4 pb-8">
      <button onClick={fechar} className="-mx-4 flex min-h-12 items-center gap-2 px-4 py-3 font-semibold"><ArrowLeft size={20} />Voltar</button>
      <h1 className="pb-3 text-xl font-bold">Ajustes deste aparelho</h1>
      <section className={secao}>
        <h2 className={titulo}><BellRing size={18} />Avisos com a tela apagada</h2>
        <p className="text-sm text-zinc-600">{estado && EXPLICA[estado]}</p>
        {estado === 'desligado' && <button disabled={ocupado} onClick={() => fazer(async () => { await ligarPush(); return null; })} className={botaoForte}>{ocupado ? 'Ligando…' : 'Ligar avisos'}</button>}
        {estado === 'ligado' && <div className="grid grid-cols-2 gap-2">
          <button disabled={ocupado} onClick={testar} className={botao}>Testar</button>
          <button disabled={ocupado} onClick={() => fazer(async () => { await desligarPush(); return { texto: 'Desligado neste aparelho' }; })} className={botao}>Desligar</button>
        </div>}
        <Aviso msg={msg} />
      </section>
      <section className={secao}>
        <h2 className={titulo}><Volume2 size={18} />Som</h2>
        <p className="text-sm text-zinc-600">Toque para ouvir o alerta. Se não sair som, aumente o volume do celular.</p>
        <button onClick={() => { ligarSom().then(tocar); }} className={botao}>Testar o som</button>
      </section>
      {!instalado() && (instalar.convite || (noIphone && estado !== 'instalar')) && (
        <section className={secao}>
          <h2 className={titulo}><Smartphone size={18} />Ícone na tela inicial</h2>
          {instalar.convite ? <button onClick={() => { instalar.convite?.prompt(); instalar.convite = null; }} className={botao}>Instalar</button> : <p className="text-sm text-zinc-600">{NO_IPHONE}</p>}
        </section>
      )}
      <section className={secao}>
        <button onClick={trocarSenha} className={botao}><KeyRound size={18} />Trocar minha senha</button>
      </section>
    </div>
  );
}
