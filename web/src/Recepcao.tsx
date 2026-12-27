import { useEffect, useRef, useState } from 'react';
import { Ban, Bell, CalendarClock, Check, CookingPot, Pencil, CircleAlert, ClipboardCheck, ClipboardCopy, Clock, DoorOpen, Footprints, Lock, Minus, Plus, Sparkles, Undo2, UserRound, X, type LucideIcon } from 'lucide-react';
import { Emprestimos } from './Emprestimos';
import { Historico } from './Historico';
import { LancamentoRS } from './LancamentoRS';
import { CONFERENCIA, INSPECAO, MOTIVOS_CANCELAR, SERVICOS, atencao, cedo, descrever, entregaveis, especial, haQuanto, horaMarcada, inicio, minutos, nomeAndar, urgente, useStore, type Pedido, type Qtds } from './store';
import { ESPECIAIS } from './avisos';
import { BotaoPassos, Passos } from './Passos';
import { botao, botaoForte, campo, CampoUh, uhExiste, useRascunho, useVoltar } from './ui';

const DESFAZER_MS = 4000;
const ponteiroFino = () => window.matchMedia('(pointer: fine)').matches;

const emAberto = (p: Pedido) => p.status === 'AGUARDANDO' || p.status === 'EM_PREPARO' || p.status === 'EM_ROTA';
const roomService = (p: Pedido) => p.setor === 'ROOM_SERVICE';
const atrasado = (p: Pedido, agora: number) => emAberto(p) && urgente(p, agora);
// Só fica "com a governança" o que está andando no prazo; o resto espera algo da recepção.
const precisaDeVoce = (p: Pedido, agora: number) => !emAberto(p) || p.emLimpeza || atrasado(p, agora);

type Filtro = 'todos' | 'pendentes' | 'consumo' | 'semDono' | 'comAlguem' | 'agendados' | 'atrasados';
const FILTROS: Record<Filtro, { nome: string; vale: (p: Pedido, agora: number) => boolean }> = {
  todos: { nome: 'Todos', vale: () => true },
  // Pendente = ainda falta entregar algo (em aberto, bloqueado, parcial ou indisponível).
  pendentes: { nome: 'Pendentes', vale: (p) => !['ENTREGUE', 'CONFERIDO', 'LIBERADA'].includes(p.status) },
  consumo: { nome: 'Com Consumo', vale: (p) => Object.values(p.consumo ?? {}).some((n) => n > 0) },
  semDono: { nome: 'Sem dono', vale: (p, agora) => p.status === 'AGUARDANDO' && !cedo(p, agora) },
  comAlguem: { nome: 'Com dono', vale: (p) => p.status === 'EM_ROTA' || p.status === 'EM_PREPARO' },
  agendados: { nome: 'Agendados', vale: (p, agora) => p.status === 'AGUARDANDO' && cedo(p, agora) },
  atrasados: { nome: 'Atrasados', vale: (p, agora) => (emAberto(p) || p.status === 'BLOQUEADO_NP') && minutos(p, agora) >= 15 },
};
const CHIPS: Filtro[] = ['todos', 'pendentes', 'consumo'];
const TURNO: Filtro[] = ['semDono', 'comAlguem', 'agendados', 'atrasados']; // o que quem entra no turno precisa ver primeiro

export function Recepcao() {
  const { pedidos, online, agora, d } = useStore();
  const [aba, setAba] = useState<'lancamento' | 'fila' | 'entregues'>('lancamento');
  useVoltar(aba !== 'lancamento', () => setAba('lancamento'));
  const [filtro, setFiltro] = useState<Filtro>('todos');
  // "Ciente" some da tela na hora, mas só vai ao servidor depois do prazo de desfazer.
  const [baixas, setBaixas] = useState<{ id: number; uh: string; enviada: boolean }[]>([]);
  const timers = useRef(new Map<number, number>());

  const tirarBaixa = (id: number) => setBaixas((bs) => bs.filter((b) => b.id !== id));
  function ciente(p: Pedido) {
    setBaixas((bs) => [...bs, { id: p.id, uh: p.uh, enviada: false }]);
    timers.current.set(p.id, window.setTimeout(async () => {
      setBaixas((bs) => bs.map((b) => (b.id === p.id ? { ...b, enviada: true } : b)));
      await d({ tipo: 'arquivar', id: p.id });
      tirarBaixa(p.id); // se o servidor recusou, o card volta para a fila
    }, DESFAZER_MS));
  }
  function desfazer(id: number) {
    clearTimeout(timers.current.get(id));
    tirarBaixa(id);
  }

  const fila = pedidos
    .filter((p) => !p.arquivado && p.status !== 'CANCELADO' && (p.status !== 'ENTREGUE' || p.porOperador) && !baixas.some((b) => b.id === p.id))
    .sort((a, b) => Number(b.balcao) - Number(a.balcao) || Number(b.status === 'BLOQUEADO_NP') - Number(a.status === 'BLOQUEADO_NP') || Number(atrasado(b, agora)) - Number(atrasado(a, agora)) || inicio(a) - inicio(b));
  const visiveis = fila.filter((p) => FILTROS[filtro].vale(p, agora));
  const paraVoce = fila.filter((p) => precisaDeVoce(p, agora)).length;
  const grupos = [
    { nome: 'Precisa de você', lista: visiveis.filter((p) => precisaDeVoce(p, agora)), vazio: 'Nada esperando por você.' },
    { nome: 'Com a governança', lista: visiveis.filter((p) => !precisaDeVoce(p, agora) && !roomService(p)), vazio: 'Nenhum pedido em andamento.' },
    { nome: 'Com o Room Service', lista: visiveis.filter((p) => !precisaDeVoce(p, agora) && roomService(p)), vazio: 'Nenhum pedido em andamento.' },
  ];
  const trocarAba = (a: typeof aba) => { setAba(a); window.scrollTo(0, 0); };
  const desfaziveis = baixas.filter((b) => !b.enviada);

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-3.5rem)]">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-fundo lg:static">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-1.5 lg:px-6">
          <h1 className="font-bold">Recepção</h1>
          <span role="status" className="flex items-center gap-1.5 text-sm text-zinc-500">
            <span className={`h-2 w-2 rounded-full ${online ? 'bg-tinta' : 'border border-zinc-500'}`} />
            {online ? 'Ao vivo' : 'Reconectando…'}
          </span>
          {/* No computador o lançamento fica sempre aberto; aqui só troca o lado direito. */}
          <div role="group" aria-label="Mostrar" className="hidden gap-1 rounded-lg bg-superficie p-1 lg:flex">
            {([['fila', `Fila (${fila.length})`], ['entregues', 'Entregues']] as const).map(([a, nome]) => {
              const ativa = (aba === 'entregues') === (a === 'entregues');
              return <button key={a} onClick={() => trocarAba(a)} aria-pressed={ativa} className={`min-h-11 rounded-md px-4 text-sm font-semibold ${ativa ? 'bg-fundo shadow-sm' : 'text-zinc-600 hover:text-tinta'}`}>{nome}</button>;
            })}
          </div>
          <div role="group" aria-label="Filtrar fila" className={`gap-2 sm:ml-auto ${aba === 'fila' ? 'flex' : aba === 'lancamento' ? 'hidden lg:flex' : 'hidden'}`}>
            {CHIPS.map((f) => (
              <button key={f} onClick={() => setFiltro(f)} aria-pressed={filtro === f}
                className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${filtro === f ? 'border-tinta bg-tinta text-fundo' : 'border-zinc-300 text-zinc-600 hover:border-tinta hover:text-tinta'}`}>
                {FILTROS[f].nome} <span className="font-normal tabular-nums">{fila.filter((p) => FILTROS[f].vale(p, agora)).length}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 border-t border-zinc-200 lg:hidden">
          {([['lancamento', 'Lançamento'], ['fila', `Fila (${fila.length})`], ['entregues', 'Entregues']] as const).map(([a, nome]) => (
            <button key={a} onClick={() => trocarAba(a)} aria-pressed={aba === a}
              className={`flex min-h-12 items-center justify-center gap-2 border-b-2 font-semibold ${aba === a ? 'border-tinta' : 'border-transparent text-zinc-500'}`}>
              {nome}
              {a === 'fila' && paraVoce > 0 && <span className="whitespace-nowrap rounded-full bg-tinta px-2 text-xs leading-5 text-fundo">{paraVoce}<span className="sr-only"> precisam de você</span></span>}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[440px_minmax(0,1fr)]">
        {/* As duas partes ficam montadas: trocar de aba não perde o rascunho. */}
        <div className={`lg:block lg:overflow-y-auto lg:border-r lg:border-zinc-200 lg:bg-zinc-50 lg:scroll-pb-80 ${aba === 'lancamento' ? '' : 'hidden'}`}>
          <Lancar />
        </div>
        {aba === 'entregues' && <section className="px-4 pb-6 lg:overflow-y-auto lg:px-6"><Historico /></section>}
        <section className={`p-4 lg:overflow-y-auto lg:p-6 ${desfaziveis.length ? 'pb-24 lg:pb-24' : ''} ${aba === 'fila' ? '' : aba === 'lancamento' ? 'hidden lg:block' : 'hidden'}`}>
          <div role="group" aria-label="Situação do turno" className="mb-5 grid grid-cols-4 gap-2">
            {TURNO.map((f) => {
              const n = fila.filter((p) => FILTROS[f].vale(p, agora)).length, ativo = filtro === f, alerta = f === 'atrasados' && n > 0;
              return (
                <button key={f} onClick={() => setFiltro(ativo ? 'todos' : f)} aria-pressed={ativo}
                  className={`flex min-h-16 flex-col items-center justify-center rounded-lg border px-1 leading-tight ${ativo ? (alerta ? 'border-sangue bg-sangue text-fundo' : 'border-tinta bg-tinta text-fundo') : alerta ? 'border-sangue text-sangue' : 'border-zinc-300 hover:border-tinta'}`}>
                  <b className="text-2xl leading-none tabular-nums">{n}</b>
                  <span className="mt-1 flex items-center gap-1 text-xs font-semibold sm:text-sm">{alerta && <CircleAlert size={14} aria-hidden className="max-sm:hidden" />}{FILTROS[f].nome}</span>
                </button>
              );
            })}
          </div>
          {grupos.map(({ nome, lista, vazio }) => (lista.length || filtro === 'todos') ? (
            <div key={nome} className="mb-6">
              <h2 className="mb-2 font-bold">{nome} <span className="font-normal tabular-nums text-zinc-500">({lista.length})</span></h2>
              <ul className="flex flex-col gap-2">
                {lista.map((p) => <CardRecepcao key={p.id} p={p} ciente={() => ciente(p)} />)}
              </ul>
              {!lista.length && <p className="rounded-lg border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-600">{vazio}</p>}
            </div>
          ) : null)}
          {!visiveis.length && filtro !== 'todos' && (
            <p className="py-10 text-center text-zinc-600">Nenhum pedido neste filtro. <button onClick={() => setFiltro('todos')} className="min-h-11 font-semibold text-tinta underline underline-offset-4">Ver todos</button></p>
          )}
          {filtro === 'todos' && <><Emprestimos /><EntreguesHoje /></>}
        </section>
      </div>

      <div role="status" className="fixed inset-x-4 bottom-4 z-30 flex flex-col gap-2 sm:left-auto sm:w-80 lg:right-6">
        {desfaziveis.map((b) => (
          <div key={b.id} className="flex items-center justify-between gap-3 rounded-lg bg-tinta py-1 pl-4 pr-1 text-sm text-fundo">
            <span>{b.uh} saiu da fila</span>
            <button onClick={() => desfazer(b.id)} className="min-h-11 rounded-md px-3 font-bold underline underline-offset-4 hover:bg-zinc-800 focus-visible:-outline-offset-4 focus-visible:outline-fundo">Desfazer</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Governança ou Room Service. A UH digitada acompanha a troca.
function Lancar() {
  const { usuario } = useStore();
  const [setor, setSetor] = useRascunho<'GOVERNANCA' | 'ROOM_SERVICE'>(`setor-${usuario.id}`, 'GOVERNANCA');
  return (
    <div className="flex flex-col lg:min-h-full">
      <div role="group" aria-label="Para qual setor" className="mx-4 mt-4 grid grid-cols-2 gap-1 rounded-lg bg-zinc-200 p-1 lg:mx-6 lg:mt-6">
        {([['GOVERNANCA', 'Governança'], ['ROOM_SERVICE', 'Room Service']] as const).map(([s, nome]) => (
          <button key={s} onClick={() => setSetor(s)} aria-pressed={setor === s} className={`min-h-11 rounded-md px-2 font-semibold ${setor === s ? 'bg-fundo shadow-sm' : 'text-zinc-600 hover:text-tinta'}`}>{nome}</button>
        ))}
      </div>
      {setor === 'GOVERNANCA' ? <Lancamento /> : <LancamentoRS />}
    </div>
  );
}

function Lancamento() {
  const { d, limites, catalogo, usuario } = useStore();
  // Recarregar a página não perde o que já foi digitado. Por usuário: o computador da recepção é dividido.
  const [uh, setUh] = useRascunho(`uh-${usuario.id}`, '');
  const [qtds, setQtds] = useRascunho<Qtds>(`itens-${usuario.id}`, {});
  const [obs, setObs] = useRascunho(`obs-${usuario.id}`, '');
  const [balcao, setBalcao] = useRascunho(`balcao-${usuario.id}`, false);
  const [enviando, setEnviando] = useState(false);
  const [tentou, setTentou] = useState(false); // só cobra o que falta depois do primeiro envio
  const [lancada, setLancada] = useState('');
  const uhRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Sem limite cadastrado vale o teto do servidor (50); conferência, inspeção e serviço são um por pedido.
  const maximo = (i: string) => (ESPECIAIS.includes(i) ? 1 : limites[i] ?? 50);
  const somar = (i: string, n: number) => setQtds((qs) => {
    const { [i]: atual = 0, ...resto } = qs;
    const novo = Math.min(atual + n, maximo(i));
    if (novo <= 0) return resto;
    return { ...qs, [i]: novo };
  });
  const total = Object.values(qtds).reduce((s, n) => s + n, 0);
  const soObs = !total && !!obs.trim(); // ex.: "vazamento no banheiro"
  const faltaUh = !uhExiste(uh), faltaItem = !total && !soObs;
  const vazio = !uh && faltaItem;

  function limpar() { setUh(''); setQtds({}); setObs(''); setBalcao(false); setTentou(false); setLancada(''); }

  async function lancar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (faltaUh || faltaItem) {
      setTentou(true);
      setLancada('');
      if (faltaUh) uhRef.current?.focus();
      return;
    }
    setEnviando(true);
    const ok = await d({ tipo: 'lancar', uh, itens: qtds, obs: obs.trim(), balcao });
    setEnviando(false);
    if (!ok) return;
    limpar();
    setLancada(uh);
    // No tablet, focar a UH abriria o teclado virtual sozinho.
    if (ponteiroFino()) uhRef.current?.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  // Dentro de um campo o Enter já envia o formulário; aqui cobre o Esc e o Enter sem nada em foco.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.repeat || !formRef.current?.offsetParent) return; // aba escondida não responde
      if (e.target instanceof HTMLInputElement && !formRef.current.contains(e.target)) return; // Esc na busca não apaga o lançamento
      if (e.key === 'Escape') { limpar(); if (ponteiroFino()) uhRef.current?.focus(); }
      if (e.key === 'Enter' && e.target === document.body) formRef.current.requestSubmit();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  const grade = (nomes: string[]) => (
    <div className="grid grid-cols-2 gap-2">
      {nomes.map((i) => {
        const q = qtds[i] ?? 0, cheio = q >= maximo(i);
        return (
          <button key={i} type="button" onClick={() => somar(i, 1)} aria-disabled={cheio}
            className={`flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${q ? 'border-tinta' : 'border-zinc-300'} ${cheio ? 'cursor-not-allowed bg-zinc-200 text-zinc-500' : 'bg-fundo hover:border-tinta active:bg-zinc-200'}`}>
            <span className="min-w-0 break-words leading-tight">{i}</span>
            {q ? <span className="shrink-0 rounded bg-tinta px-1.5 text-xs leading-5 text-fundo tabular-nums">{i in limites ? `${q}/${limites[i]}` : q}</span>
              : i in limites ? <span className="shrink-0 text-xs font-normal text-zinc-500">máx {limites[i]}</span> : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <form ref={formRef} onSubmit={lancar} className="flex flex-col gap-5 p-4 lg:flex-1 lg:p-6 lg:pb-0"
      // Clique de mouse não tira o foco do campo: o próximo Enter envia, em vez de repetir o item clicado.
      onMouseDown={(e) => { if (ponteiroFino() && (e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
      <CampoUh uh={uh} mudar={setUh} cobrar={tentou} ref={uhRef} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Enxoval / Quarto</legend>
        {grade(catalogo.ENXOVAL)}
      </fieldset>
      {catalogo.EMPRESTIMO.length > 0 && <fieldset>
        <legend className="mb-2 text-sm font-medium">Kit Bebê / Empréstimo</legend>
        {grade(catalogo.EMPRESTIMO)}
      </fieldset>}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Frigobar / Copa</legend>
        {grade([...catalogo.COPA, CONFERENCIA])}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Inspeção e serviços</legend>
        {grade([INSPECAO, ...SERVICOS])}
        {!!qtds[INSPECAO] && (
          <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-sangue bg-fundo px-3 text-sm font-semibold text-sangue">
            <input type="checkbox" checked={balcao} onChange={(e) => setBalcao(e.target.checked)} className="h-5 w-5 accent-sangue" />
            Hóspede no balcão (vai para o topo da fila)
          </label>
        )}
      </fieldset>
      <div>
        <label htmlFor="obs" className="mb-1 block text-sm font-medium">Observação (opcional)</label>
        <input id="obs" value={obs} onChange={(e) => setObs(e.target.value)} autoComplete="off" placeholder="Ex.: Sprite Zero se tiver" className={`${campo} w-full py-3`} />
      </div>

      <div className="mt-auto flex flex-col gap-3 lg:sticky lg:-bottom-px lg:-mx-6 lg:border-t lg:border-zinc-200 lg:bg-zinc-50 lg:px-6 lg:py-4">
        {total > 0 && (
          <section aria-label="Resumo do pedido" className="overflow-hidden rounded-lg border border-zinc-300 bg-fundo">
            <div className="flex items-center justify-between pl-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Resumo · UH {uh || '—'}</h3>
              <button type="button" onClick={() => setQtds({})} className="min-h-11 rounded-lg px-3 text-sm font-medium text-zinc-600 underline-offset-4 hover:text-tinta hover:underline">Limpar</button>
            </div>
            <ul className="max-h-[min(9.5rem,14dvh)] overflow-y-auto border-t border-zinc-200">
              {Object.entries(qtds).map(([i, q]) => {
                const cheio = q >= maximo(i);
                return (
                  <li key={i} className="flex items-center gap-2 border-b border-zinc-100 py-0.5 pl-3 pr-1 text-sm last:border-0">
                    <span className="min-w-0 flex-1 break-words font-medium">{i}</span>
                    <button type="button" onClick={() => somar(i, -1)} aria-label={`Tirar 1 ${i}`} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-100 active:bg-zinc-200 focus-visible:-outline-offset-2"><Minus size={18} /></button>
                    <span className="w-6 text-center font-bold tabular-nums">{q}</span>
                    <button type="button" onClick={() => somar(i, 1)} aria-disabled={cheio} aria-label={`Mais 1 ${i}`}
                      className={`grid h-11 w-11 place-items-center rounded-lg focus-visible:-outline-offset-2 ${cheio ? 'cursor-not-allowed text-zinc-300' : 'hover:bg-zinc-100 active:bg-zinc-200'}`}><Plus size={18} /></button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {/* Sempre montado: o leitor de tela só anuncia mudança em região que já existia. */}
        <p role="status" className={`flex items-center gap-1.5 text-sm font-semibold empty:-mb-3 ${tentou ? 'text-sangue' : ''}`}>
          {tentou && faltaItem ? <><CircleAlert size={16} className="shrink-0" />Escolha um item ou escreva uma observação</>
            : lancada && vazio ? <><Check size={16} className="shrink-0" />Pedido da UH {lancada} lançado</> : null}
        </p>
        <button disabled={enviando} className="min-h-14 rounded-lg bg-tinta px-4 text-lg font-bold tabular-nums text-fundo hover:bg-zinc-800 active:bg-zinc-700 disabled:cursor-wait disabled:bg-zinc-600">
          {enviando ? 'Lançando…' : vazio ? 'Lançar pedido' : `Lançar para UH ${uh || '—'} (${soObs ? 'só observação' : `${total} ${total === 1 ? 'item' : 'itens'}`})`} <span aria-hidden>↵</span>
        </button>
      </div>
    </form>
  );
}

// Ícone + texto: o status não depende só da cor.
const neutro = 'border-zinc-300', forte = 'border-zinc-200 bg-zinc-200', alarme = 'border-sangue text-sangue';
const SELO: Record<Pedido['status'], { nome: string; Icone: LucideIcon; cor: string }> = {
  AGUARDANDO: { nome: 'Aguardando', Icone: Clock, cor: neutro },
  EM_PREPARO: { nome: 'Em preparo', Icone: CookingPot, cor: forte },
  EM_ROTA: { nome: 'Em Rota', Icone: Footprints, cor: forte },
  BLOQUEADO_NP: { nome: 'Bloqueado NP', Icone: Lock, cor: alarme },
  PARCIAL: { nome: 'Parcial', Icone: CircleAlert, cor: alarme },
  INDISPONIVEL: { nome: 'Indisponível', Icone: Ban, cor: neutro },
  ENTREGUE: { nome: 'Registrado no corredor', Icone: Check, cor: neutro }, // na fila, só entra ENTREGUE do corredor
  CONFERIDO: { nome: 'Frigobar conferido', Icone: ClipboardCheck, cor: neutro },
  CANCELADO: { nome: 'Cancelado', Icone: X, cor: neutro },
  LIBERADA: { nome: 'Pode liberar', Icone: DoorOpen, cor: 'border-tinta bg-tinta !text-fundo' },
};
const selo = 'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 text-xs font-semibold leading-5';

// Resumo do dia embaixo da fila (os registros de corredor já aparecem nela). Outros dias: aba Entregues.
function EntreguesHoje() {
  const { pedidos } = useStore();
  const lista = pedidos.filter((p) => p.status === 'ENTREGUE' && !p.porOperador).sort((a, b) => (b.finalizadoEm ?? 0) - (a.finalizadoEm ?? 0));
  if (!lista.length) return null;
  return (
    <>
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-zinc-500">Entregues hoje ({lista.length})</h2>
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg bg-superficie text-sm">
        {lista.map((p) => (
          <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
            <span className="w-12 font-bold tabular-nums">{p.uh}</span>
            <span className="flex-1">{descrever(p.itens) || p.obs}{p.extras && <b> + {descrever(p.extras)} (extra)</b>}</span>
            <span className="text-zinc-500">{p.operador ?? ''} · {p.finalizadoEm ? new Date(p.finalizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// navigator.clipboard só existe em HTTPS/localhost; na rede do hotel (http) usa o jeito antigo.
async function copiar(texto: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(texto);
  const t = document.createElement('textarea');
  t.value = texto;
  t.style.position = 'fixed';
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  if (!ok) throw new Error('cópia recusada');
}

function CardRecepcao({ p, ciente }: { p: Pedido; ciente: () => void }) {
  const { agora, d, catalogo } = useStore();
  const [painel, setPainel] = useState<null | 'item' | 'cancelar' | 'passos' | 'uh'>(null);
  const [copia, setCopia] = useState<'' | 'ok' | 'falhou'>('');
  const aberto = emAberto(p);
  const np = p.status === 'BLOQUEADO_NP';
  const u = atrasado(p, agora), a = aberto && atencao(p, agora);
  const alerta = u || np || p.status === 'PARCIAL';
  const { nome, Icone, cor } = p.emLimpeza && p.status === 'EM_ROTA' ? { nome: 'Em limpeza', Icone: Sparkles, cor: forte }
    : cedo(p, agora) && p.status === 'AGUARDANDO' ? { nome: 'Agendado', Icone: CalendarClock, cor: neutro }
    : roomService(p) && p.status === 'EM_ROTA' ? { ...SELO.EM_ROTA, nome: 'Saiu para entrega' } : SELO[p.status];
  const [hora, tempo] = haQuanto(p.criadoEm, agora).split(' · ');
  const passou = p.agendadoPara && aberto ? `para ${horaMarcada(p, agora)}` : tempo;
  const itens = descrever(p.itens);

  useEffect(() => {
    if (!copia) return;
    const t = setTimeout(() => setCopia(''), 2000);
    return () => clearTimeout(t);
  }, [copia]);

  const copiarPMS = () => copiar(`UH ${p.uh} - Frigobar: ${descrever(p.consumo ?? {}) || 'sem consumo'}`)
    .then(() => setCopia('ok'), () => setCopia('falhou'));

  const alternar = (x: typeof painel) => setPainel((atual) => (atual === x ? null : x));

  function devolver() {
    if (confirm(`Devolver ${p.uh} à fila? Sai de ${p.operador} e toca para ${roomService(p) ? 'o Room Service' : 'todos os operadores'}.`)) d({ tipo: 'devolver', id: p.id });
  }

  return (
    <li className={`rounded-lg border border-zinc-200 bg-fundo py-3 pr-3 ${alerta ? 'border-l-4 border-l-sangue pl-3' : 'pl-[15px]'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="w-24 shrink-0 tabular-nums">
          {/* Área comum (ex.: "Copa Baby") é texto e precisa caber na coluna da UH. */}
          <div className={`break-words font-bold ${p.uh.length > 4 ? 'leading-tight' : 'text-3xl leading-none'}`}>{p.uh}</div>
          <div className={`mt-1.5 text-sm leading-tight ${u ? 'font-bold text-sangue' : a ? 'font-bold' : 'text-zinc-600'}`}>{passou}</div>
        </div>
        <div className="min-w-0 flex-1 basis-44">
          <div className="break-words font-semibold leading-snug">{itens || p.obs}</div>
          {p.obs && itens && <div className="break-words text-sm text-zinc-600">{p.obs}</div>}
          {p.status === 'PARCIAL' && p.entregues && <div className="text-sm">Entregue: <b>{descrever(p.entregues) || 'nada'}</b></div>}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-600">
            {u && <span className={`${selo} border-sangue bg-sangue text-fundo`}><CircleAlert size={14} />Urgente</span>}
            {p.balcao && <span className={`${selo} border-sangue text-sangue`}><UserRound size={14} />Hóspede no balcão</span>}
            <span className={`${selo} ${cor} ${cor === alarme ? '' : 'text-tinta'}`}><Icone size={14} />{nome}</span>
            <span>{[p.status !== 'AGUARDANDO' && p.operador, p.motivo, hora].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <BotaoPassos uh={p.uh} aberto={painel === 'passos'} alternar={() => alternar('passos')} />
          {(aberto || np) && <button onClick={() => alternar('uh')} aria-expanded={painel === 'uh'} aria-label={`Trocar a UH ${p.uh}`} title="Trocar a UH"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 active:bg-zinc-300"><Pencil size={18} /></button>}
          {aberto && <>
            {(p.status === 'EM_ROTA' || p.status === 'EM_PREPARO') && <button onClick={devolver} aria-label={`Devolver a UH ${p.uh} à fila, está com ${p.operador}`} className={botao}><Undo2 size={16} />Devolver</button>}
            {!especial(p) && !roomService(p) && <button onClick={() => alternar('item')} aria-expanded={painel === 'item'} className={botao}><Plus size={16} />Item</button>}
            <button onClick={() => d({ tipo: 'cobrar', id: p.id })} disabled={p.cobrado}
              aria-label={p.cobrado ? `Hóspede da UH ${p.uh} já cobrou` : `Marcar que o hóspede da UH ${p.uh} cobrou`}
              className={p.cobrado ? 'flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold text-sangue' : botao}><Bell size={16} />{p.cobrado ? 'Cobrado' : 'Cobrar'}</button>
          </>}
          {(aberto || np) && <button onClick={() => alternar('cancelar')} aria-expanded={painel === 'cancelar'} aria-label={`Cancelar o pedido da UH ${p.uh}`} className={botao}><X size={16} />Cancelar</button>}
          {np && <button onClick={() => d({ tipo: 'autorizar', id: p.id })} className="min-h-11 rounded-lg bg-tinta px-4 font-bold text-fundo hover:bg-zinc-800">Autorizar Entrada</button>}
          {!aberto && !np && <button onClick={ciente} aria-label={`Ciente, tirar UH ${p.uh} da fila`} className={botao}><Check size={16} />Ciente</button>}
        </div>
      </div>

      {p.status === 'CONFERIDO' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-tinta py-1.5 pl-3 pr-1.5 text-fundo">
          <span className="min-w-0 flex-1 basis-40 font-semibold">Consumo: {descrever(p.consumo ?? {}) || 'nenhum'}</span>
          <button onClick={copiarPMS} className="flex min-h-11 min-w-44 items-center justify-center gap-1.5 rounded-md bg-fundo px-3 text-sm font-bold text-tinta hover:bg-zinc-200 focus-visible:outline-fundo">
            {copia === 'ok' ? <><Check size={16} />Copiado</> : <><ClipboardCopy size={16} />{copia ? 'Não copiou' : 'Copiar para PMS'}</>}
          </button>
        </div>
      )}
      {painel === 'uh' && (aberto || np) && <TrocarUh p={p} fechar={() => setPainel(null)} />}
      {painel === 'passos' && <div className="mt-3 border-t border-zinc-200"><Passos id={p.id} /></div>}
      {painel === 'cancelar' && (aberto || np) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3">
          <p className="w-full text-sm font-semibold">Por que cancelar? {p.operadorId ? `O celular de ${p.operador} vai tocar.` : 'O pedido sai da fila.'}</p>
          {MOTIVOS_CANCELAR.map((motivo) => (
            <button key={motivo} onClick={() => d({ tipo: 'cancelar', id: p.id, motivo })} className={`${botao} text-sangue`}>{motivo}</button>
          ))}
          <button onClick={() => setPainel(null)} className={botao}>Não cancelar</button>
        </div>
      )}
      {painel === 'item' && aberto && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-200 pt-3">
          {entregaveis(catalogo).map((i) => (
            <button key={i} onClick={() => d({ tipo: 'addItem', id: p.id, item: i })} className={botao}><Plus size={14} />{i}</button>
          ))}
        </div>
      )}
    </li>
  );
}

// Hóspede mudou de quarto ou a UH foi digitada errada.
function TrocarUh({ p, fechar }: { p: Pedido; fechar: () => void }) {
  const { d } = useStore();
  const [uh, setUh] = useState('');
  const naoExiste = uh.length === 4 && !uhExiste(uh);
  const trocar = async (nova: string) => { if (await d({ tipo: 'trocarUh', id: p.id, uh: nova })) fechar(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (uhExiste(uh)) trocar(uh); }} className="mt-3 flex flex-wrap items-end gap-2 border-t border-zinc-200 pt-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">Trocar {p.uh} por
        <input value={uh} onChange={(e) => setUh(e.target.value.replace(/\D/g, ''))} autoFocus inputMode="numeric" maxLength={4} placeholder="0000" autoComplete="off" aria-invalid={naoExiste}
          className={`${campo} w-28 text-xl font-bold tabular-nums ${naoExiste ? 'border-sangue ring-1 ring-sangue' : ''}`} /></label>
      <button className={botaoForte}>Trocar</button>
      {roomService(p) && p.uh !== 'Recepção' && <button type="button" onClick={() => trocar('Recepção')} className={botao}>Entregar na Recepção</button>}
      <button type="button" onClick={fechar} className={botao}>Voltar</button>
      <p role="status" className="w-full text-sm font-semibold text-sangue empty:hidden">{naoExiste && 'Não existe: prédio 1 ou 2, andar 1 a 6'}</p>
    </form>
  );
}
