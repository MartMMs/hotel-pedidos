// Peças repetidas nas telas. Todo alvo de toque tem pelo menos 44px (min-h-11).
export const botao = 'flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-fundo px-3 text-sm font-semibold hover:border-tinta hover:bg-zinc-100 active:bg-zinc-200';
export const botaoForte = 'min-h-11 rounded-lg bg-tinta px-4 font-bold text-fundo hover:bg-zinc-800 active:bg-zinc-700 disabled:cursor-wait disabled:bg-zinc-600';
export const campo = 'min-h-11 rounded-lg border border-zinc-300 bg-fundo px-3 outline-none placeholder:text-zinc-500 focus:border-tinta focus:ring-1 focus:ring-tinta';

export type Msg = { texto: string; erro?: boolean } | null;
// Fica sempre montado: o leitor de tela só anuncia mudança em região que já existia.
export function Aviso({ msg, junto }: { msg: Msg; junto?: boolean }) {
  return <p role="status" className={`font-semibold ${junto ? 'text-xs' : 'my-2 text-sm empty:my-0'} ${msg?.erro ? 'text-sangue' : ''}`}>{msg?.texto}</p>;
}
