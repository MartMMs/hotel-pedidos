import { useEffect, useRef, useState, type ComponentProps, type Dispatch, type Ref, type SetStateAction } from 'react';
import { CircleAlert } from 'lucide-react';
import { nomeAndar } from './store';

// Peças repetidas nas telas. Todo alvo de toque tem pelo menos 44px (min-h-11).
export const botao = 'flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-fundo px-3 text-sm font-semibold hover:border-tinta hover:bg-zinc-100 active:bg-zinc-200';
export const botaoForte = 'min-h-11 rounded-lg bg-tinta px-4 font-bold text-fundo hover:bg-zinc-800 active:bg-zinc-700 disabled:cursor-wait disabled:bg-zinc-600';
export const campo = 'min-h-11 rounded-lg border border-zinc-300 bg-fundo px-3 outline-none placeholder:text-zinc-500 focus:border-tinta focus:ring-1 focus:ring-tinta';

export type Msg = { texto: string; erro?: boolean } | null;
// Fica sempre montado: o leitor de tela só anuncia mudança em região que já existia.
export function Aviso({ msg, junto }: { msg: Msg; junto?: boolean }) {
  return <p role="status" className={`font-semibold ${junto ? 'text-xs' : 'my-2 text-sm empty:my-0'} ${msg?.erro ? 'text-sangue' : ''}`}>{msg?.texto}</p>;
}

export const uhExiste = (uh: string) => /^[12][1-6]\d\d$/.test(uh); // igual ao servidor (regras.ts)
// cobrar: a pessoa já tentou enviar. UH de 4 números que não existe avisa na hora.
export function CampoUh({ uh, mudar, cobrar, ref }: { uh: string; mudar: (uh: string) => void; cobrar: boolean; ref?: Ref<HTMLInputElement> }) {
  const naoExiste = uh.length === 4 && !uhExiste(uh), errada = naoExiste || (cobrar && !uhExiste(uh));
  return (
    <div>
      <label htmlFor="uh" className="mb-1 block text-sm font-medium">UH</label>
      <input id="uh" ref={ref} autoFocus={window.matchMedia('(pointer: fine)').matches} autoComplete="off" inputMode="numeric" pattern="[0-9]*" maxLength={4} value={uh} placeholder="0000"
        onChange={(e) => mudar(e.target.value.replace(/\D/g, ''))}
        aria-invalid={errada} aria-describedby="uh-ajuda"
        className={`${campo} w-full py-2 text-4xl font-bold tabular-nums tracking-wider placeholder:font-normal ${errada ? 'border-sangue ring-1 ring-sangue' : ''}`} />
      {/* Prédio e andar por extenso: dá para notar um número trocado antes de lançar. */}
      <p id="uh-ajuda" className={`mt-1 flex min-h-5 items-center gap-1.5 text-sm ${errada ? 'font-semibold text-sangue' : 'text-zinc-600'}`}>
        {naoExiste ? <><CircleAlert size={16} className="shrink-0" />Não existe: prédio 1 ou 2, andar 1 a 6</>
          : errada ? <><CircleAlert size={16} className="shrink-0" />Digite os 4 números da UH</> : uh.length === 4 ? nomeAndar(uh) : '4 números'}
      </p>
    </div>
  );
}

// Botão Voltar do celular: fecha a tela de cima em vez de sair do sistema.
// Uma única entrada no histórico do navegador enquanto houver tela aberta; cada Voltar fecha uma.
const abertas: (() => void)[] = [];
const guardar = () => { if (abertas.length && !history.state?.guarda) history.pushState({ guarda: true }, ''); };
window.addEventListener('popstate', () => { abertas.pop()?.(); setTimeout(guardar); });
export function useVoltar(aberta: boolean, fechar: () => void) {
  const atual = useRef(fechar);
  atual.current = fechar;
  useEffect(() => {
    if (!aberta) return;
    const f = () => atual.current();
    abertas.push(f);
    guardar();
    return () => {
      const i = abertas.indexOf(f);
      if (i < 0) return; // quem fechou foi o próprio Voltar
      abertas.splice(i, 1);
      // Depois dos outros efeitos: trocar uma tela por outra não pode desfazer a entrada da nova.
      setTimeout(() => { if (!abertas.length && history.state?.guarda) history.back(); });
    };
  }, [aberta]);
}

// useState que sobrevive a recarregar a página; some ao fechar a aba.
export function useRascunho<T>(chave: string, inicial: T): [T, Dispatch<SetStateAction<T>>] {
  const [valor, setValor] = useState<T>(() => { try { return JSON.parse(sessionStorage.getItem(chave) ?? ''); } catch { return inicial; } });
  useEffect(() => { sessionStorage.setItem(chave, JSON.stringify(valor)); }, [chave, valor]);
  return [valor, setValor];
}

// Número que salva sozinho: logo depois de digitar, no Enter ou ao sair do campo.
// Só ao sair não basta: no iPhone, tocar num botão troca a tela sem tirar o foco e a mudança se perdia.
type CampoNumeroProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'onBlur'> & { valor: number | null; salvar: (texto: string) => Promise<boolean> };
export function CampoNumero({ valor, salvar, className = '', ...resto }: CampoNumeroProps) {
  const [digitado, setDigitado] = useState<string | null>(null);
  const [recusado, setRecusado] = useState(false); // fica vermelho até corrigir: número recusado não pode parecer salvo
  const campoRef = useRef<HTMLInputElement>(null);
  const espera = useRef(0);
  const salvo = useRef<string | null>(null); // o que o servidor já tem ou está recebendo

  useEffect(() => {
    salvo.current = String(valor ?? '');
    // Mudou em outro aparelho: mostra o novo, menos para quem está digitando.
    if (document.activeElement !== campoRef.current) { setDigitado(null); setRecusado(false); }
  }, [valor]);

  async function enviar(texto: string) {
    clearTimeout(espera.current);
    if (texto === salvo.current) return;
    salvo.current = texto;
    const ok = await salvar(texto);
    if (!ok) salvo.current = null; // tenta de novo ao sair do campo
    setRecusado(!ok);
  }

  return (
    <input {...resto} ref={campoRef} type="number" inputMode="numeric" aria-invalid={recusado} value={digitado ?? valor ?? ''} className={`${campo} w-16 text-right text-base tabular-nums aria-invalid:border-sangue aria-invalid:text-sangue ${className}`}
      onChange={(e) => {
        const texto = e.target.value;
        setDigitado(texto);
        setRecusado(false);
        clearTimeout(espera.current);
        // badInput: texto que não é número chega como vazio e apagaria o valor.
        if (!e.target.validity.badInput) espera.current = window.setTimeout(() => enviar(texto), 800);
      }}
      onBlur={(e) => { if (digitado !== null && !e.target.validity.badInput) enviar(digitado); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
  );
}
