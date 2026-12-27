import { useEffect, useRef, useState } from 'react';
import { BellRing, VolumeX } from 'lucide-react';
import { avisosNovos, type Aviso, type Tela } from './avisos';
import { descrever, useStore } from './store';

const REPETE_MS = 30_000;
const VISIVEIS = 3;

// O navegador só libera som depois de um toque na página; por isso o aviso "Som desligado".
const audio = new AudioContext();
// iPhone: sem isto, a chave de silencioso ao lado do aparelho cala o alerta.
try { (navigator as { audioSession?: { type: string } }).audioSession!.type = 'playback'; } catch { /* só o Safari tem */ }
export const ligarSom = () => audio.resume().catch(() => {});
// O Safari só aceita o fim do toque (click); ao voltar de uma ligação ou da tela bloqueada, precisa religar.
for (const e of ['pointerdown', 'click', 'keydown']) window.addEventListener(e, ligarSom);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ligarSom(); });

export function tocar() {
  navigator.vibrate?.([300, 150, 300]); // o iPhone não tem vibração no navegador
  if (audio.state !== 'running') return;
  [880, 1175, 880, 1175].forEach((nota, i) => {
    const inicio = audio.currentTime + i * 0.18;
    const som = new OscillatorNode(audio, { type: 'triangle', frequency: nota });
    const volume = new GainNode(audio, { gain: 0.6 });
    volume.gain.setValueAtTime(0.6, inicio);
    volume.gain.exponentialRampToValueAtTime(0.01, inicio + 0.17);
    som.connect(volume).connect(audio.destination);
    som.start(inicio);
    som.stop(inicio + 0.18);
  });
}

// Fica na tela e repete o som até alguém tocar em "Entendi" ou cuidar do pedido.
export function Alertas({ tela }: { tela: Tela }) {
  const { pedidos, agora, usuario } = useStore();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [som, setSom] = useState(audio.state === 'running');
  const antes = useRef({ pedidos, agora });

  useEffect(() => {
    const mudou = () => setSom(audio.state === 'running');
    audio.addEventListener('statechange', mudou);
    ligarSom();
    return () => audio.removeEventListener('statechange', mudou);
  }, []);

  useEffect(() => {
    const novos = avisosNovos(antes.current, { pedidos, agora }, tela, usuario.id);
    antes.current = { pedidos, agora };
    if (novos.length) setAvisos((as) => [...novos, ...as.filter((a) => !novos.some((n) => n.id === a.id))]);
  }, [pedidos, agora, tela, usuario.id]);

  const ativos = avisos.flatMap((a) => {
    const p = pedidos.find((p) => p.id === a.id && p.status === a.status);
    return p ? [{ ...a, p }] : [];
  });
  const n = ativos.length;
  const ultimo = ativos.map((a) => a.id + a.texto).join();

  useEffect(() => {
    document.title = n ? `(${n}) Pedidos do Hotel` : 'Pedidos do Hotel';
    if (!n) return;
    const i = setInterval(tocar, REPETE_MS);
    return () => clearInterval(i);
  }, [n]);

  // Toca na chegada, não quando um aviso sai da lista.
  const tocados = useRef(new Set<string>());
  useEffect(() => {
    const chaves = ativos.map((a) => a.id + a.texto);
    if (chaves.some((c) => !tocados.current.has(c))) tocar();
    tocados.current = new Set(chaves);
  }, [ultimo]);

  return (
    <>
      {n > 0 && (
        <div role="alert" className={`flex min-h-13 items-center gap-3 rounded-lg py-1 pl-4 pr-1 text-fundo shadow-lg ${ativos.some((a) => a.grave) ? 'bg-sangue' : 'bg-tinta'}`}>
          <BellRing size={20} className="shrink-0" />
          <ul className="min-w-0 flex-1 py-1 text-sm">
            {ativos.slice(0, VISIVEIS).map(({ p, texto }) => (
              <li key={p.id} className={n === 1 ? 'line-clamp-2' : 'truncate'}><b className="tabular-nums">{p.uh}</b> {texto} · {descrever(p.itens) || p.obs}</li>
            ))}
            {n > VISIVEIS && <li>e mais {n - VISIVEIS}</li>}
          </ul>
          <button onClick={() => setAvisos([])} className="min-h-11 shrink-0 rounded-lg px-3 font-bold underline underline-offset-4 hover:bg-black/20 focus-visible:-outline-offset-4 focus-visible:outline-fundo">Entendi</button>
        </div>
      )}
      {!som && (
        <button onClick={ligarSom} className="flex min-h-11 items-center gap-2 self-start rounded-lg border border-sangue bg-fundo px-4 text-sm font-semibold text-sangue shadow-lg"><VolumeX size={18} />Som desligado. Toque para ligar</button>
      )}
    </>
  );
}
