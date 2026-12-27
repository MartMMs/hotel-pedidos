import { useState } from 'react';
import { Check, ChevronDown, CircleAlert, CloudOff, CloudUpload, Copy, Shirt } from 'lucide-react';
import { api } from './api';
import { Cancelado, Card, Toast, type Feito } from './Card';
import { COLETA, descrever, haQuanto, nomeAndar, rouparia, useLista, useStore, type Estoque, type Pedido, type Qtds } from './store';
import { Aviso, botao, CampoNumero, type Msg } from './ui';

// Mesmos andares do servidor (regras.ts ANDARES): 2 prédios × 6 andares; "13" = Prédio 1, 3º andar.
const PREDIOS = ['1', '2'].map((p) => ['1', '2', '3', '4', '5', '6'].map((a) => p + a));
// Sem contagem ainda conta como 0: melhor sobrar do que faltar.
const falta = (e?: Estoque) => (e ? Math.max(0, e.minimo - (e.contado ?? 0)) : 0);

export function Lavanderia() {
  const { estoque, catalogo, usuario, agora, contar, fila, online } = useStore();
  const guardadas = fila.filter((g) => !g.erro && g.caminho === '/estoque').length;
  const itens = rouparia(catalogo);
  const faltas = useLista<{ andar: string; item: string; uh: string; em: string }>('/faltas').lista ?? [];
  const [aberto, setAberto] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg & { item?: string } | null>(null); // com item: aparece na linha dele
  const de = (andar: string, item: string) => estoque.find((e) => e.andar === andar && e.item === item);
  const faltaNoAndar = (andar: string): Qtds =>
    Object.fromEntries(itens.map((i) => [i, falta(de(andar, i))]).filter(([, n]) => n));
  // Sem mínimo não dá para dizer que o andar está completo.
  const temMinimo = (andar: string) => itens.some((i) => (de(andar, i)?.minimo ?? 0) > 0);
  const andares = PREDIOS.flat();
  const semMinimo = andares.filter((a) => !temMinimo(a)).length;
  const total: Qtds = {};
  for (const a of andares) for (const [i, n] of Object.entries(faltaNoAndar(a))) total[i] = (total[i] ?? 0) + n;

  async function salvar(andar: string, item: string, qual: 'contado' | 'minimo', texto: string) {
    if (texto === '') return true; // apagou para digitar outro: ainda não há o que salvar
    try {
      const foi = await contar(andar, item, qual, Number(texto));
      setMsg({ item, texto: foi === 'guardado' ? 'Guardado no celular' : qual === 'contado' ? 'Salvo' : 'Mínimo salvo' });
      return true;
    }
    catch (e) { setMsg({ item, texto: `Não salvo. ${(e as Error).message}`, erro: true }); return false; }
  }

  async function copiar(andar: string) {
    if (!confirm(`Copiar os mínimos de ${nomeAndar(andar)} para todos os outros 11 andares? Os mínimos deles serão substituídos.`)) return;
    try { await api('/estoque/copiar', { andar }); setMsg({ texto: `Mínimos de ${nomeAndar(andar)} copiados para todos os andares` }); }
    catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
  }

  const admin = usuario.papel === 'ADMIN';

  return (
    // @container: a mesma tela abre estreita dentro do Operador e larga na Lavanderia.
    <div className="@container mx-auto w-full max-w-5xl px-3 pb-10 pt-3">
      {usuario.papel !== 'OPERADOR' && <Coletas />}
      <div className="mb-3 flex items-start gap-2 rounded-lg bg-tinta px-4 py-3 text-fundo">
        <Shirt size={20} className="mt-0.5 shrink-0" />
        <p className="font-semibold">
          {Object.keys(total).length ? `Levar no total: ${descrever(total)}`
            : semMinimo === andares.length ? 'Nenhum mínimo definido ainda' : semMinimo ? 'Nada faltando nos andares com mínimo definido' : 'Todos os andares completos'}
        </p>
      </div>
      {/* Sempre no mesmo lugar: se aparecesse só na queda, empurraria os campos na hora de digitar. */}
      <p role="status" className={`mb-3 flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${online && !guardadas ? 'border-zinc-200 text-zinc-600' : 'border-ambar text-ambar'}`}>
        {!online ? <><CloudOff size={18} className="shrink-0" />{guardadas ? `Sem conexão. ${guardadas} ${guardadas === 1 ? 'contagem guardada' : 'contagens guardadas'} neste celular` : 'Sem conexão. Pode contar: fica guardado neste celular'}</>
          : guardadas ? <><CloudUpload size={18} className="shrink-0" />Enviando {guardadas} {guardadas === 1 ? 'contagem' : 'contagens'}…</>
          : <><Check size={18} className="shrink-0" />Conectado, tudo salvo</>}
      </p>
      <p className="mb-4 text-sm text-zinc-600">
        Toque no andar, conte a rouparia e digite quanto tem. Salva sozinho: espere aparecer “Salvo”.
        {admin ? ' Como admin, você também define o mínimo de cada andar.' : semMinimo > 0 && ' O mínimo de cada andar é definido pelo administrador.'}
      </p>

      <div className="grid gap-x-4 gap-y-6 @3xl:grid-cols-2">
        {PREDIOS.map((lista, n) => (
          <section key={n}>
            <h2 className="mb-2 font-bold">Prédio {n + 1}</h2>
            <ul className="flex flex-col gap-2">
              {lista.map((a) => {
                const f = faltaNoAndar(a), faltou = faltas.filter((x) => x.andar === a), faltando = Object.keys(f).length > 0;
                const contagens = estoque.filter((e) => e.andar === a && e.contadoEm).map((e) => Date.parse(e.contadoEm!));
                const ultima = contagens.length ? new Date(Math.max(...contagens)) : null;
                return (
                  <li key={a} className={`rounded-lg border border-zinc-200 bg-fundo ${faltou.length ? 'border-2 !border-sangue' : faltando ? 'border-l-4 border-l-sangue' : 'pl-[3px]'}`}>
                    <button onClick={() => { setAberto(aberto === a ? null : a); setMsg(null); }} aria-expanded={aberto === a}
                      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left hover:bg-zinc-50 active:bg-zinc-100">
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{a[1]}º andar</span>
                        {faltou.length > 0 && <span className="flex items-start gap-1.5 text-sm font-bold text-sangue"><CircleAlert size={16} className="mt-0.5 shrink-0" />Faltou na entrega: {faltou.map((x) => x.item).join(' • ')}</span>}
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
                            {itens.map((i) => {
                              const e = de(a, i), x = faltou.find((x) => x.item === i);
                              return (
                                <tr key={i} className="border-t border-zinc-200">
                                  <td className="py-1 pr-2 font-medium">{i}<Aviso msg={msg?.item === i ? msg : null} junto />
                                    {x && <span className="block text-xs font-semibold text-sangue">Faltou na UH {x.uh}, {haQuanto(Date.parse(x.em), agora)}. Conte de novo.</span>}
                                    {/* Repôs e deu o mesmo número: sem isto não haveria o que digitar. */}
                                    {x && e?.contado != null && <button onClick={() => salvar(a, i, 'contado', String(e.contado))} className={`${botao} my-1`}>Contei: são {e.contado}</button>}</td>
                                  <td className="py-1"><CampoNumero min={0} max={500} aria-label={`${i}: quanto tem`}
                                    valor={e?.contado ?? null} salvar={(t) => salvar(a, i, 'contado', t)} /></td>
                                  <td className="py-1">{admin
                                    ? <CampoNumero min={0} max={500} aria-label={`${i}: mínimo`}
                                        valor={e?.minimo ?? 0} salvar={(t) => salvar(a, i, 'minimo', t)} />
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

// Pedidos de coleta: a governança também vê, e quem assumir primeiro faz.
function Coletas() {
  const { pedidos, usuario } = useStore();
  const [feito, setFeito] = useState<Feito | null>(null);
  const coletas = pedidos.filter((p) => COLETA in p.itens);
  const meu = (p: Pedido) => p.operadorId === usuario.id;
  const fila = coletas.filter((p) => p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && meu(p)));
  return (
    <section className="mb-6 max-w-md">
      <h2 className="mb-2 font-bold">Coleta de roupa <span className="font-normal tabular-nums text-zinc-500">({fila.length})</span></h2>
      {coletas.filter((p) => p.status === 'CANCELADO' && meu(p)).map((p) => <Cancelado key={p.id} p={p} />)}
      <ul className="flex flex-col gap-2">{fila.map((p) => <Card key={p.id} p={p} aoEntregar={setFeito} />)}</ul>
      {!fila.length && <p className="text-sm text-zinc-600">Nenhuma coleta pedida agora.</p>}
      {feito && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 mx-auto h-40 max-w-md *:pointer-events-auto"><Toast feito={feito} fechar={() => setFeito(null)} /></div>
      )}
    </section>
  );
}
