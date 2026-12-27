import { Minus } from 'lucide-react';
import type { Qtds } from './store';

// Chips com contador (tela do operador): toque soma 1; o botão ao lado tira 1.
export function Chips({ itens, valor, mudar, grande }: { itens: string[]; valor: Qtds; mudar: (v: Qtds) => void; grande?: boolean }) {
  const somar = (i: string, n: number) => {
    const { [i]: atual = 0, ...resto } = valor;
    mudar(atual + n > 0 ? { ...resto, [i]: atual + n } : resto);
  };
  const tam = grande ? 'min-h-12 px-4 text-base' : 'min-h-11 px-3 text-sm';
  return (
    <div className="flex flex-wrap gap-2">
      {itens.map((i) => {
        const q = valor[i];
        return (
          <span key={i} className="inline-flex">
            <button type="button" onClick={() => somar(i, 1)}
              className={`${tam} font-semibold ${q ? 'rounded-l-lg bg-tinta text-fundo' : 'rounded-lg border border-zinc-300 bg-fundo hover:border-tinta active:bg-zinc-200'}`}>
              {i}{q ? <span className="ml-2 rounded bg-fundo px-1.5 text-tinta tabular-nums">{q}</span> : null}
            </button>
            {q ? (
              <button type="button" onClick={() => somar(i, -1)} aria-label={`Tirar 1 ${i}`}
                className="grid w-11 place-items-center rounded-r-lg border-l border-zinc-600 bg-tinta text-fundo active:bg-zinc-700">
                <Minus size={16} />
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
