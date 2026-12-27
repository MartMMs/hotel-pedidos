import { useState } from 'react';
import { Baby, PackageCheck } from 'lucide-react';
import { haQuanto, useLista, useStore } from './store';
import { botao } from './ui';

type Emprestimo = { id: number; uh: string; item: string; qtd: number; em: string; operador: string | null };

// Berço, banheira e grade que ainda estão nas UHs. Na recepção some quando não há nenhum.
export function Emprestimos({ completo }: { completo?: boolean }) {
  const { agora, d } = useStore();
  const { lista } = useLista<Emprestimo>('/emprestimos');
  const [enviando, setEnviando] = useState('');
  if (!lista?.length) return completo ? <p className="mt-16 flex flex-col items-center gap-2 text-center text-zinc-600"><Baby size={32} />{lista ? 'Nenhum equipamento emprestado agora.' : 'Carregando…'}</p> : null;

  async function recolher(e: Emprestimo) {
    if (!confirm(`${e.qtd} ${e.item} da UH ${e.uh} voltou para a governança?`)) return;
    setEnviando(e.id + e.item);
    await d({ tipo: 'recolher', id: e.id, item: e.item });
    setEnviando('');
  }

  return (
    <section>
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-zinc-500">Emprestados agora ({lista.length})</h2>
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg bg-superficie text-sm">
        {lista.map((e) => (
          <li key={e.id + e.item} className="flex items-center gap-3 py-1.5 pl-3 pr-1.5">
            <span className="w-14 shrink-0 break-words font-bold tabular-nums">{e.uh}</span>
            <span className="min-w-0 flex-1"><b>{e.qtd} {e.item}</b><span className="block text-zinc-600">{haQuanto(Date.parse(e.em), agora)}{e.operador && ` · ${e.operador}`}</span></span>
            <button disabled={enviando === e.id + e.item} onClick={() => recolher(e)} aria-label={`Recolhido: ${e.item} da UH ${e.uh}`} className={`${botao} shrink-0 disabled:opacity-50`}><PackageCheck size={16} />Recolhido</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
