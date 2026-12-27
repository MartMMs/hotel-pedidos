import { useState } from 'react';
import { Check, ChevronDown, CircleAlert, Copy, Shirt } from 'lucide-react';
import { api } from './api';
import { descrever, nomeAndar, useStore, type Estoque, type Qtds } from './store';
import { Aviso, botao, campo, type Msg } from './ui';

// Mesmos andares do servidor (regras.ts ANDARES): 2 prédios × 6 andares; "13" = Prédio 1, 3º andar.
const PREDIOS = ['1', '2'].map((p) => ['1', '2', '3', '4', '5', '6'].map((a) => p + a));
// Sem contagem ainda conta como 0: melhor sobrar do que faltar.
const falta = (e?: Estoque) => (e ? Math.max(0, e.minimo - (e.contado ?? 0)) : 0);

export function Lavanderia() {
  const { estoque, catalogo, usuario } = useStore();
  const [aberto, setAberto] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg & { item?: string } | null>(null); // com item: aparece na linha dele
  const de = (andar: string, item: string) => estoque.find((e) => e.andar === andar && e.item === item);
  const faltaNoAndar = (andar: string): Qtds =>
    Object.fromEntries(catalogo.ENXOVAL.map((i) => [i, falta(de(andar, i))]).filter(([, n]) => n));
  // Sem mínimo não dá para dizer que o andar está completo.
  const temMinimo = (andar: string) => catalogo.ENXOVAL.some((i) => (de(andar, i)?.minimo ?? 0) > 0);
  const andares = PREDIOS.flat();
  const semMinimo = andares.filter((a) => !temMinimo(a)).length;
  const total: Qtds = {};
  for (const a of andares) for (const [i, n] of Object.entries(faltaNoAndar(a))) total[i] = (total[i] ?? 0) + n;

  async function salvar(andar: string, item: string, qual: 'contado' | 'minimo', texto: string, atual: number | null) {
    if (texto.trim() === '') return;
    const valor = Number(texto);
    if (valor === atual) return;
    try { await api('/estoque', { andar, item, [qual]: valor }); setMsg({ item, texto: qual === 'contado' ? 'Salvo' : 'Mínimo salvo' }); }
    catch (e) { setMsg({ item, texto: `Não salvo. ${(e as Error).message}`, erro: true }); }
  }

  async function copiar(andar: string) {
    if (!confirm(`Copiar os mínimos de ${nomeAndar(andar)} para todos os outros 11 andares? Os mínimos deles serão substituídos.`)) return;
    try { await api('/estoque/copiar', { andar }); setMsg({ texto: `Mínimos de ${nomeAndar(andar)} copiados para todos os andares` }); }
    catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
  }

  const admin = usuario.papel === 'ADMIN';
  const numero = `${campo} w-16 text-right text-base tabular-nums`;

  return (
    // @container: a mesma tela abre estreita dentro do Operador e larga na Lavanderia.
    <div className="@container mx-auto w-full max-w-5xl px-3 pb-10 pt-3">
      <div className="mb-3 flex items-start gap-2 rounded-lg bg-tinta px-4 py-3 text-fundo">
        <Shirt size={20} className="mt-0.5 shrink-0" />
        <p className="font-semibold">
          {Object.keys(total).length ? `Levar no total: ${descrever(total)}`
            : semMinimo === andares.length ? 'Nenhum mínimo definido ainda' : semMinimo ? 'Nada faltando nos andares com mínimo definido' : 'Todos os andares completos'}
        </p>
      </div>
      <p className="mb-4 text-sm text-zinc-600">
        Toque no andar, conte a rouparia e digite quanto tem. Salva sozinho ao sair do campo.
        {admin ? ' Como admin, você também define o mínimo de cada andar.' : semMinimo > 0 && ' O mínimo de cada andar é definido pelo administrador.'}
      </p>

      <div className="grid gap-x-4 gap-y-6 @3xl:grid-cols-2">
        {PREDIOS.map((lista, n) => (
          <section key={n}>
            <h2 className="mb-2 font-bold">Prédio {n + 1}</h2>
            <ul className="flex flex-col gap-2">
              {lista.map((a) => {
                const f = faltaNoAndar(a), faltando = Object.keys(f).length > 0;
                const contagens = estoque.filter((e) => e.andar === a && e.contadoEm).map((e) => Date.parse(e.contadoEm!));
                const ultima = contagens.length ? new Date(Math.max(...contagens)) : null;
                return (
                  <li key={a} className={`rounded-lg border border-zinc-200 bg-fundo ${faltando ? 'border-l-4 border-l-sangue' : 'pl-[3px]'}`}>
                    <button onClick={() => { setAberto(aberto === a ? null : a); setMsg(null); }} aria-expanded={aberto === a}
                      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left hover:bg-zinc-50 active:bg-zinc-100">
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{a[1]}º andar</span>
                        <span className={`flex items-start gap-1.5 text-sm ${faltando ? 'font-semibold text-sangue' : 'text-zinc-600'}`}>
                          {faltando ? <><CircleAlert size={16} className="mt-0.5 shrink-0" />Falta: {descrever(f)}</>
                            : temMinimo(a) ? <><Check size={16} className="mt-0.5 shrink-0" />Completo</> : 'Mínimo não definido'}
                        </span>
                        <span className="block text-xs text-zinc-600">
                          {ultima ? `Contado ${ultima.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Ainda não contado'}
                        </span>
                      </span>
                      <ChevronDown size={20} className={`shrink-0 ${aberto === a ? 'rotate-180' : ''}`} />
                    </button>
                    {aberto === a && (
                      <div className="px-4 pb-3">
                        <table className="w-full table-fixed text-sm">
                          <thead><tr className="text-left text-xs text-zinc-600"><th className="font-normal">Item</th><th className="w-18 font-normal">Tem</th><th className="w-18 font-normal">Mínimo</th><th className="w-10 text-right font-normal">Falta</th></tr></thead>
                          <tbody>
                            {catalogo.ENXOVAL.map((i) => {
                              const e = de(a, i);
                              // key muda só quando o valor muda: recriar o campo à toa apaga o que está sendo digitado.
                              return (
                                <tr key={i} className="border-t border-zinc-200">
                                  <td className="py-1 pr-2 font-medium">{i}<Aviso msg={msg?.item === i ? msg : null} junto /></td>
                                  <td className="py-1"><input key={`c${e?.contado ?? ''}`} type="number" inputMode="numeric" min={0} max={500} aria-label={`${i}: quanto tem`}
                                    defaultValue={e?.contado ?? ''} onBlur={(ev) => salvar(a, i, 'contado', ev.target.value, e?.contado ?? null)} className={numero} /></td>
                                  <td className="py-1">{admin
                                    ? <input key={`m${e?.minimo ?? 0}`} type="number" inputMode="numeric" min={0} max={500} aria-label={`${i}: mínimo`}
                                        defaultValue={e?.minimo ?? 0} onBlur={(ev) => salvar(a, i, 'minimo', ev.target.value, e?.minimo ?? 0)} className={numero} />
                                    : <span className="tabular-nums">{e?.minimo ?? 0}</span>}</td>
                                  <td className={`text-right font-bold tabular-nums ${falta(e) ? 'text-sangue' : 'text-zinc-500'}`}>{falta(e) || '—'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        <Aviso msg={msg?.item ? null : msg} />
                        {admin && <button onClick={() => copiar(a)} className={`${botao} mt-2 w-full`}><Copy size={16} />Copiar mínimos para os 12 andares</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
