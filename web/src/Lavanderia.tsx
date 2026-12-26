import { useState } from 'react';
import { ChevronDown, Copy, Shirt } from 'lucide-react';
import { api } from './api';
import { descrever, useStore, type Estoque, type Qtds } from './store';

// Mesmos andares do servidor (regras.ts ANDARES): 2 prédios × 6 andares; "13" = Prédio 1, 3º andar.
const ANDARES = ['1', '2'].flatMap((p) => ['1', '2', '3', '4', '5', '6'].map((a) => p + a));
const nomeAndar = (a: string) => `Prédio ${a[0]} · ${a[1]}º andar`;
// Sem contagem ainda conta como 0: melhor sobrar do que faltar.
const falta = (e?: Estoque) => (e ? Math.max(0, e.minimo - (e.contado ?? 0)) : 0);

export function Lavanderia() {
  const { estoque, catalogo, usuario } = useStore();
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const de = (andar: string, item: string) => estoque.find((e) => e.andar === andar && e.item === item);
  const faltaNoAndar = (andar: string): Qtds =>
    Object.fromEntries(catalogo.ENXOVAL.map((i) => [i, falta(de(andar, i))]).filter(([, n]) => n));
  const total: Qtds = {};
  for (const a of ANDARES) for (const [i, n] of Object.entries(faltaNoAndar(a))) total[i] = (total[i] ?? 0) + n;

  async function salvar(andar: string, item: string, campo: 'contado' | 'minimo', texto: string, atual: number | null) {
    if (texto.trim() === '') return;
    const valor = Number(texto);
    if (valor === atual) return;
    try { await api('/estoque', { andar, item, [campo]: valor }); setErro(''); }
    catch (e) { setErro((e as Error).message); }
  }

  async function copiar(andar: string) {
    if (!confirm(`Copiar os mínimos de ${nomeAndar(andar)} para todos os outros 11 andares? Os mínimos deles serão substituídos.`)) return;
    try { await api('/estoque/copiar', { andar }); setErro(''); setAviso(`Mínimos de ${nomeAndar(andar)} copiados para todos os andares`); }
    catch (e) { setErro((e as Error).message); }
  }

  const admin = usuario.papel === 'ADMIN';
  const campo = 'w-16 rounded border-2 border-zinc-300 px-2 py-1 text-right tabular-nums outline-none focus:border-tinta';

  return (
    <div className="mx-auto w-full max-w-2xl px-3 pb-10 pt-3">
      <div className="mb-4 flex items-start gap-2 rounded-lg bg-tinta px-4 py-3 text-fundo">
        <Shirt size={20} className="mt-0.5 shrink-0" />
        <p className="font-semibold">{Object.keys(total).length ? `Levar no total: ${descrever(total)}` : 'Todos os andares completos ✓'}</p>
      </div>
      {aviso && <p role="status" className="mb-3 font-semibold">{aviso}</p>}
      {erro && <p role="alert" className="mb-3 font-semibold text-sangue">{erro}</p>}
      <p className="mb-3 text-sm text-zinc-500">Toque no andar, conte a rouparia e digite quanto tem.{admin && ' Como admin, você também define o mínimo de cada andar.'}</p>

      <ul className="flex flex-col gap-2">
        {ANDARES.map((a) => {
          const f = faltaNoAndar(a);
          const contagens = estoque.filter((e) => e.andar === a && e.contadoEm).map((e) => Date.parse(e.contadoEm!));
          const ultima = contagens.length ? new Date(Math.max(...contagens)) : null;
          return (
            <li key={a} className={`rounded-lg ${Object.keys(f).length ? 'bg-red-50 ring-2 ring-sangue' : 'bg-superficie'}`}>
              <button onClick={() => setAberto(aberto === a ? null : a)} aria-expanded={aberto === a}
                className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className="flex-1">
                  <span className="block font-bold">{nomeAndar(a)}</span>
                  <span className={`block text-sm ${Object.keys(f).length ? 'font-semibold text-sangue' : 'text-zinc-500'}`}>
                    {Object.keys(f).length ? `Falta: ${descrever(f)}` : 'Completo'}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {ultima ? `Contado ${ultima.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Ainda não contado'}
                  </span>
                </span>
                <ChevronDown size={20} className={aberto === a ? 'rotate-180' : ''} />
              </button>
              {aberto === a && (
                <table className="mb-2 w-full text-sm">
                  <thead><tr className="text-left text-xs text-zinc-500"><th className="px-4 font-normal">Item</th><th className="font-normal">Tem</th><th className="font-normal">Mínimo</th><th className="pr-4 text-right font-normal">Falta</th></tr></thead>
                  <tbody>
                    {catalogo.ENXOVAL.map((i) => {
                      const e = de(a, i);
                      return (
                        <tr key={i} className="border-t border-zinc-200">
                          <td className="px-4 py-1.5 font-medium">{i}</td>
                          <td><input key={`c${e?.contado}`} type="number" inputMode="numeric" min={0} max={500} aria-label={`${i}: quanto tem`}
                            defaultValue={e?.contado ?? ''} onBlur={(ev) => salvar(a, i, 'contado', ev.target.value, e?.contado ?? null)} className={campo} /></td>
                          <td>{admin
                            ? <input key={`m${e?.minimo}`} type="number" inputMode="numeric" min={0} max={500} aria-label={`${i}: mínimo`}
                                defaultValue={e?.minimo ?? 0} onBlur={(ev) => salvar(a, i, 'minimo', ev.target.value, e?.minimo ?? 0)} className={campo} />
                            : <span className="tabular-nums">{e?.minimo ?? 0}</span>}</td>
                          <td className={`pr-4 text-right font-bold tabular-nums ${falta(e) ? 'text-sangue' : 'text-zinc-400'}`}>{falta(e) || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {aberto === a && admin && (
                <button onClick={() => copiar(a)} className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-tinta px-3 py-2 text-sm font-semibold text-fundo">
                  <Copy size={16} /> Copiar mínimos para todos os andares
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
