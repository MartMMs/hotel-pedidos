import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCheck, CircleAlert, Package, Pencil, Plus, Shirt, X } from 'lucide-react';
import { Lavanderia } from './Lavanderia';
import { EntreguesHoje } from './Recepcao';
import { Chips } from './Chips';
import {
  CONFERENCIA, IMPEDIMENTOS, cronometro, descrever, ehConferencia, nomeAndar,
  resumoCopa, urgente, atencao, useStore, type Acao, type Pedido, type Qtds,
} from './store';
import { botao, botaoForte, campo } from './ui';

type Feito = { pedido: Pedido; texto: string };
type Enviar = (a: Acao, feito?: string) => void;

export function Operador() {
  const { pedidos, agora, usuario } = useStore();
  const [desfazer, setDesfazer] = useState<Feito | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [pagina, setPagina] = useState<'entregues' | 'rouparia' | null>(null);

  useEffect(() => {
    if (!desfazer) return;
    const t = setTimeout(() => setDesfazer(null), 5000);
    return () => clearTimeout(t);
  }, [desfazer]);

  const visiveis = pedidos.filter((p) => p.status === 'AGUARDANDO' || (p.status === 'EM_ROTA' && p.operadorId === usuario.id));
  const urgentes = visiveis.filter((p) => urgente(p, agora)).sort((a, b) => a.criadoEm - b.criadoEm);
  const grupos = new Map<string, Pedido[]>();
  for (const p of visiveis.filter((p) => !urgente(p, agora)).sort((a, b) => a.uh.localeCompare(b.uh)))
    grupos.set(nomeAndar(p.uh), [...(grupos.get(nomeAndar(p.uh)) ?? []), p]);
  const copa = descrever(resumoCopa(pedidos, usuario.id));
  const entreguesHoje = pedidos.filter((p) => p.status === 'ENTREGUE').length;
  const aguardandoNP = pedidos.filter((p) => p.status === 'BLOQUEADO_NP' && p.operadorId === usuario.id).length;

  if (pagina)
    return (
      <div className="mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-md flex-col bg-fundo">
        <button onClick={() => setPagina(null)} className="flex min-h-12 items-center gap-2 border-b border-zinc-200 px-4 py-3 font-semibold">
          <ArrowLeft size={20} /> Voltar aos pedidos
        </button>
        <div className={`flex-1 overflow-y-auto pb-6 ${pagina === 'entregues' ? 'px-3' : ''}`}>{pagina === 'entregues' ? <EntreguesHoje comCorredor /> : <Lavanderia />}</div>
      </div>
    );

  return (
    <div className="relative mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-md flex-col overflow-hidden bg-fundo">
      {copa && (
        <div className="flex items-start gap-2 bg-tinta px-4 py-3 text-fundo">
          <Package size={20} className="mt-0.5 shrink-0" />
          <p className="font-semibold">Levar: {copa}</p>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-3 pb-6 pt-3">
        <p className="mb-2 text-sm text-zinc-600">
          {visiveis.length} {visiveis.length === 1 ? 'pedido' : 'pedidos'}
          {aguardandoNP > 0 && <span className="font-semibold text-ambar"> · {aguardandoNP} aguardando liberação NP</span>}
        </p>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button onClick={() => setPagina('entregues')} className={botao}>
            <CheckCheck size={18} className="shrink-0" /> Entregues ({entreguesHoje})
          </button>
          <button onClick={() => setPagina('rouparia')} className={botao}>
            <Shirt size={18} /> Rouparia
          </button>
        </div>
        {urgentes.length > 0 && <Grupo titulo="Urgente" pedidos={urgentes} aoEntregar={setDesfazer} />}
        {[...grupos].map(([titulo, ps]) => <Grupo key={titulo} titulo={titulo} pedidos={ps} aoEntregar={setDesfazer} />)}
        {visiveis.length === 0 && (
          <p className="mt-16 flex flex-col items-center gap-2 text-center text-zinc-600"><CheckCheck size={32} />Nenhum pedido para entregar agora.<br />Os novos aparecem aqui sozinhos.</p>
        )}
      </div>

      {!registrando && (
        <div className="border-t border-zinc-200 p-2">
          <button onClick={() => setRegistrando(true)} className={`${botao} min-h-12 w-full`}><Plus size={18} />Registrar entrega no corredor</button>
        </div>
      )}
      {registrando && <Registro fechar={() => setRegistrando(false)} />}
      {desfazer && <Toast feito={desfazer} fechar={() => setDesfazer(null)} />}
    </div>
  );
}

function Grupo({ titulo, pedidos, aoEntregar }: { titulo: string; pedidos: Pedido[]; aoEntregar: (f: Feito) => void }) {
  return (
    <section className="mb-4">
      <h2 className={`mb-2 flex items-center gap-1.5 text-sm font-bold ${titulo === 'Urgente' ? 'text-sangue' : ''}`}>{titulo === 'Urgente' && <CircleAlert size={16} />}{titulo}</h2>
      <ul className="flex flex-col gap-2">
        {pedidos.map((p) => <Card key={p.id} p={p} aoEntregar={aoEntregar} />)}
      </ul>
    </section>
  );
}

const opcao = `${botao} min-h-12 !justify-start text-left`;
type Painel = null | 'impedimento' | 'parcial' | 'frigobar';

function Card({ p, aoEntregar }: { p: Pedido; aoEntregar: (f: Feito) => void }) {
  const { agora, d } = useStore();
  const [painel, setPainel] = useState<Painel>(null);
  const [ocupado, setOcupado] = useState(false);
  const u = urgente(p, agora), a = atencao(p, agora);
  const borda = u ? 'border-2 border-sangue' : a ? 'border-l-8 border-ambar' : 'border-l-8 border-zinc-300';
  const conf = ehConferencia(p);
  const alternar = (x: Painel) => setPainel((atual) => (atual === x ? null : x));

  const enviar: Enviar = async (acao, feito) => {
    setOcupado(true);
    const ok = await d(acao);
    if (ok && feito) aoEntregar({ pedido: p, texto: feito });
    // ASSUMIR vira ENTREGUE no mesmo lugar: a pausa evita que um toque duplo já finalize o pedido.
    if (acao.tipo === 'assumir') await new Promise((r) => setTimeout(r, 700));
    setOcupado(false);
  };

  function principal() {
    if (p.status === 'AGUARDANDO') enviar({ tipo: 'assumir', id: p.id });
    else if (conf) alternar('frigobar');
    else enviar({ tipo: 'entregar', id: p.id }, 'entrega concluída');
  }

  return (
    <li className={`rounded-xl bg-superficie ${borda}`}>
      <div className="flex items-start gap-3 p-3">
        <span className="text-4xl font-bold leading-none tabular-nums">{p.uh}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className={`tabular-nums ${u ? 'font-bold text-sangue' : a ? 'font-bold text-ambar' : 'text-zinc-600'}`}>{cronometro(p, agora)}</span>
            {u && <span className="rounded bg-sangue px-1.5 text-xs font-bold text-fundo">URGENTE</span>}
            {p.status === 'EM_ROTA' && <span className="whitespace-nowrap text-xs font-semibold">Em rota</span>}
          </div>
          <ul className="font-semibold">
            {Object.entries(p.itens).map(([nome, n]) => (
              <li key={nome}>
                {nome === CONFERENCIA ? nome : `${n} ${nome}`}
                {p.novos.includes(nome) && <span className="ml-1.5 rounded bg-ambar px-1 text-xs font-bold text-fundo">NOVO</span>}
              </li>
            ))}
          </ul>
          {p.obs && <div className="text-sm text-zinc-600">{p.obs}</div>}
        </div>
        <button onClick={() => alternar('impedimento')} aria-expanded={painel === 'impedimento'}
          className="-mr-1 -mt-1 flex min-h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs font-semibold text-ambar active:bg-zinc-200"><AlertTriangle size={20} />Problema</button>
      </div>

      {painel === 'impedimento' && (
        <div className="flex flex-col gap-2 px-3 pb-3">
          <p className="text-sm font-semibold">O que impediu a entrega?</p>
          <button disabled={ocupado} onClick={() => enviar({ tipo: 'np', id: p.id })} className={opcao}>{IMPEDIMENTOS.NP}</button>
          <button disabled={ocupado} onClick={() => enviar({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.ESTOQUE }, 'sem estoque')} className={opcao}>{IMPEDIMENTOS.ESTOQUE}</button>
          <button disabled={ocupado} onClick={() => enviar({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.NAO_ATENDEU }, 'não atendeu')} className={opcao}>{IMPEDIMENTOS.NAO_ATENDEU}</button>
        </div>
      )}
      {painel === 'parcial' && <Parcial p={p} enviar={enviar} ocupado={ocupado} fechar={() => setPainel(null)} />}
      {painel === 'frigobar' && <Frigobar p={p} enviar={enviar} ocupado={ocupado} fechar={() => setPainel(null)} />}

      {painel !== 'parcial' && painel !== 'frigobar' && (
        <div className="flex">
          <button onClick={principal} disabled={ocupado}
            className={`flex-1 py-4 text-lg font-bold tracking-wide text-fundo disabled:opacity-50 ${p.status === 'EM_ROTA' && !conf ? 'rounded-bl-xl bg-green-700 active:bg-green-900' : 'rounded-b-xl bg-tinta active:bg-zinc-700'}`}>
            {p.status === 'AGUARDANDO' ? 'ASSUMIR' : conf ? 'CONFERIR' : 'ENTREGUE'}
          </button>
          {p.status === 'EM_ROTA' && !conf && (
            <button onClick={() => alternar('parcial')} disabled={ocupado}
              className="flex items-center gap-1 rounded-br-xl border-l border-green-900 bg-green-800 px-4 text-sm font-semibold text-fundo active:bg-green-900 disabled:opacity-50">
              <Pencil size={16} />Parcial
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// Ajuste na porta: o que foi realmente entregue + motivo.
type PainelProps = { p: Pedido; enviar: Enviar; ocupado: boolean; fechar: () => void };
function Parcial({ p, enviar, ocupado, fechar }: PainelProps) {
  const { catalogo } = useStore();
  const [tentou, setTentou] = useState(false);
  const [entregues, setEntregues] = useState<Qtds>(Object.fromEntries(Object.entries(p.itens).filter(([n]) => n !== CONFERENCIA)));
  const [motivo, setMotivo] = useState('');
  const faltaMotivo = tentou && !motivo.trim();
  const outros = [...catalogo.ENXOVAL, ...catalogo.COPA].filter((i) => !(i in p.itens));
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      <p className="text-sm font-semibold">Quanto foi entregue?</p>
      <Chips itens={Object.keys(p.itens).filter((n) => n !== CONFERENCIA)} valor={entregues} mudar={setEntregues} />
      <details>
        <summary className="cursor-pointer py-3 text-sm text-zinc-600">Trocou por outro item?</summary>
        <Chips itens={outros} valor={entregues} mudar={setEntregues} />
      </details>
      <label className="flex flex-col gap-1 text-sm font-semibold">Por que mudou?
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: só tinha 2" aria-invalid={faltaMotivo}
          className={`${campo} min-h-12 text-base font-normal`} />
      </label>
      {faltaMotivo && <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-sangue"><CircleAlert size={16} />Escreva o motivo para a recepção</p>}
      <div className="flex gap-2">
        <button onClick={fechar} className={`${botao} min-h-12`}>Cancelar</button>
        <button disabled={ocupado} onClick={() => (motivo.trim() ? enviar({ tipo: 'parcial', id: p.id, entregues, motivo: motivo.trim() }, 'entrega parcial') : setTentou(true))}
          className={`${botaoForte} min-h-12 flex-1`}>Confirmar entrega</button>
      </div>
    </div>
  );
}

function Frigobar({ p, enviar, ocupado, fechar }: PainelProps) {
  const { catalogo } = useStore();
  const [consumo, setConsumo] = useState<Qtds>({});
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      <p className="text-sm font-semibold">Toque no que foi consumido:</p>
      <Chips itens={catalogo.FRIGOBAR} valor={consumo} mudar={setConsumo} grande />
      <div className="flex gap-2">
        <button onClick={fechar} className={`${botao} min-h-14`}>Voltar</button>
        <button disabled={ocupado} onClick={() => enviar({ tipo: 'conferir', id: p.id, consumo }, 'frigobar enviado')} className={`${botaoForte} min-h-14 flex-1 text-lg`}>
          {Object.keys(consumo).length ? 'ENVIAR CONSUMO' : 'NADA CONSUMIDO'}
        </button>
      </div>
    </div>
  );
}

// Botão "+": entrega feita direto no corredor ou reposição de área comum.
function Registro({ fechar }: { fechar: () => void }) {
  const { d, catalogo } = useStore();
  const [local, setLocal] = useState('');
  const [itens, setItens] = useState<Qtds>({});
  const [obs, setObs] = useState('');
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const falta = !local.trim() ? 'Digite a UH ou a área' : !Object.keys(itens).length && !obs.trim() ? 'Escolha um item ou escreva uma observação' : '';

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (falta) return setTentou(true);
    setEnviando(true);
    if (await d({ tipo: 'registrar', uh: local.trim(), itens, obs: obs.trim() })) fechar();
    else setEnviando(false);
  }

  return (
    <form onSubmit={enviar} role="dialog" aria-label="Registrar no corredor" onKeyDown={(e) => { if (e.key === 'Escape') fechar(); }}
      className="absolute inset-x-0 bottom-0 z-10 flex max-h-[90%] flex-col gap-3 overflow-y-auto rounded-t-2xl border-t-2 border-tinta bg-fundo p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Registrar no corredor</h2>
        <button type="button" onClick={fechar} aria-label="Fechar" className="-mr-2 grid h-11 w-11 place-items-center rounded-lg active:bg-zinc-200"><X /></button>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">UH ou área
        <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="1527 ou Copa Baby" autoComplete="off" autoFocus
          aria-invalid={tentou && !local.trim()} className={`${campo} min-h-14 text-2xl font-bold tabular-nums placeholder:font-normal`} />
      </label>
      <Chips itens={[...catalogo.ENXOVAL, ...catalogo.COPA]} valor={itens} mudar={setItens} />
      <label className="flex flex-col gap-1 text-sm font-semibold">Observação (opcional)
        <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: repus fraldas" autoComplete="off" className={`${campo} min-h-12 text-base font-normal`} />
      </label>
      {tentou && falta && <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-sangue"><CircleAlert size={16} />{falta}</p>}
      <button disabled={enviando} className={`${botaoForte} min-h-14 shrink-0 text-lg`}>{enviando ? 'Registrando…' : 'Registrar'}</button>
    </form>
  );
}

function Toast({ feito: { pedido, texto }, fechar }: { feito: Feito; fechar: () => void }) {
  const { d } = useStore();
  return (
    <div role="status" className="absolute inset-x-3 bottom-20 flex items-center justify-between gap-2 rounded-xl bg-tinta py-1 pl-4 pr-1 text-fundo">
      <span>UH <b className="tabular-nums">{pedido.uh}</b>: {texto}</span>
      <button onClick={() => { d({ tipo: 'desfazer', id: pedido.id }); fechar(); }} className="min-h-11 rounded-lg px-3 font-bold underline underline-offset-4 active:bg-zinc-700 focus-visible:-outline-offset-4 focus-visible:outline-fundo">Desfazer</button>
    </div>
  );
}
