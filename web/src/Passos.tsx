import { History } from 'lucide-react';
import { useLista } from './store';

// Tipo da ação no servidor → frase depois do nome da pessoa.
export const FEZ: Record<string, string> = {
  lancar: 'lançou o pedido', registrar: 'registrou no corredor', assumir: 'assumiu', entregar: 'deu a baixa', desfazer: 'desfez',
  devolver: 'devolveu à fila', cobrar: 'marcou que o hóspede cobrou', np: 'avisou que está NP', autorizar: 'autorizou a entrada',
  arquivar: 'deu ciente', addItem: 'acrescentou', indisponivel: 'não conseguiu entregar', parcial: 'entregou em parte', conferir: 'conferiu o frigobar',
  cancelar: 'cancelou', limpeza: 'avisou que está em limpeza', liberar: 'liberou a UH', recolher: 'recolheu',
  preparar: 'começou o preparo', sair: 'saiu para entregar', trocarUh: 'trocou a UH',
};
const data = (t: string, opcoes: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', ...opcoes });

export function BotaoPassos({ uh, aberto, alternar }: { uh: string; aberto: boolean; alternar: () => void }) {
  return (
    <button onClick={alternar} aria-expanded={aberto} aria-label={`Quem fez o quê no pedido da UH ${uh}`} title="Quem fez o quê"
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300 ${aberto ? 'bg-zinc-200 !text-tinta' : ''}`}><History size={18} /></button>
  );
}

// Quem mexeu no pedido e quando.
export function Passos({ id }: { id: number }) {
  const { lista } = useLista<{ tipo: string; detalhe: string | null; em: string; quem: string }>(`/pedidos/${id}/acoes`);
  if (!lista) return <p role="status" className="py-2 text-sm text-zinc-600">Carregando…</p>;
  const antigo = !['lancar', 'registrar'].includes(lista[0]?.tipo);
  return (
    <div className="py-2 text-sm">
      {antigo && <p className="text-zinc-600">Pedido anterior ao registro de ações{lista.length ? '. Só aparece o que foi feito depois:' : '.'}</p>}
      <ol className="flex flex-col gap-1 border-l-2 border-zinc-300 pl-3">
        {lista.map((a, i) => {
          const dia = data(a.em, { day: '2-digit', month: '2-digit' });
          return (
            <li key={i} className="break-words">
              <span className="tabular-nums text-zinc-600">{(!i || dia !== data(lista[i - 1].em, { day: '2-digit', month: '2-digit' })) && `${dia} `}{data(a.em, { hour: '2-digit', minute: '2-digit' })}</span>{' '}
              <b>{a.quem}</b> {FEZ[a.tipo] ?? a.tipo}{a.detalhe && ` (${a.detalhe})`}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
