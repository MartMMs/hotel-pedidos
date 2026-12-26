import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCheck, Package, Pencil, Plus, Shirt, X } from 'lucide-react';
import { Lavanderia } from './Lavanderia';
import { EntreguesHoje } from './Recepcao';
import { Chips } from './Chips';
import {
  CONFERENCIA, IMPEDIMENTOS, cronometro, descrever, ehConferencia, grupoAndar,
  resumoCopa, urgente, atencao, useStore, type Pedido, type Qtds,
} from './store';

export function Operador() {
  const { pedidos, agora, usuario } = useStore();
  const [desfazer, setDesfazer] = useState<Pedido | null>(null);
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
    grupos.set(grupoAndar(p.uh), [...(grupos.get(grupoAndar(p.uh)) ?? []), p]);
  const copa = descrever(resumoCopa(pedidos, usuario.id));
  const entreguesHoje = pedidos.filter((p) => p.status === 'ENTREGUE').length;
  const aguardandoNP = pedidos.filter((p) => p.status === 'BLOQUEADO_NP' && p.operadorId === usuario.id).length;

  if (pagina)
    return (
      <div className="mx-auto flex h-[calc(100dvh-41px)] w-full max-w-md flex-col bg-fundo">
        <button onClick={() => setPagina(null)} className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3 font-semibold">
          <ArrowLeft size={20} /> Voltar aos pedidos
        </button>
        <div className="flex-1 overflow-y-auto px-3 pb-6">{pagina === 'entregues' ? <EntreguesHoje comCorredor /> : <Lavanderia />}</div>
      </div>
    );

  return (
    <div className="relative mx-auto flex h-[calc(100dvh-41px)] w-full max-w-md flex-col overflow-hidden bg-fundo">
      {copa && (
        <div className="flex items-start gap-2 bg-tinta px-4 py-3 text-fundo">
          <Package size={20} className="mt-0.5 shrink-0" />
          <p className="font-semibold">Levar: {copa}</p>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-3 pb-28 pt-3">
        <p className="mb-2 text-sm text-zinc-500">
          Olá, {usuario.nome} · {visiveis.length} pedidos
          {aguardandoNP > 0 && <span className="font-semibold text-ambar"> · {aguardandoNP} aguardando liberação NP</span>}
        </p>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button onClick={() => setPagina('entregues')} className="flex items-center gap-2 rounded-lg bg-superficie px-3 py-2.5 text-sm font-semibold">
            <CheckCheck size={18} /> Entregues hoje ({entreguesHoje})
          </button>
          <button onClick={() => setPagina('rouparia')} className="flex items-center gap-2 rounded-lg bg-superficie px-3 py-2.5 text-sm font-semibold">
            <Shirt size={18} /> Rouparia
          </button>
        </div>
        {urgentes.length > 0 && <Grupo titulo="Urgente" pedidos={urgentes} aoEntregar={setDesfazer} />}
        {[...grupos].map(([titulo, ps]) => <Grupo key={titulo} titulo={titulo} pedidos={ps} aoEntregar={setDesfazer} />)}
        {visiveis.length === 0 && <p className="mt-16 text-center text-zinc-500">Tudo entregue ✓</p>}
      </div>

      {!registrando && (
        <button onClick={() => setRegistrando(true)} aria-label="Registrar entrega feita no corredor"
          className={`absolute right-4 flex h-14 w-14 items-center justify-center rounded-full bg-tinta text-fundo ${desfazer ? 'bottom-20' : 'bottom-4'}`}>
          <Plus size={28} />
        </button>
      )}
      {registrando && <Registro fechar={() => setRegistrando(false)} />}
      {desfazer && <Toast pedido={desfazer} fechar={() => setDesfazer(null)} />}
    </div>
  );
}

function Grupo({ titulo, pedidos, aoEntregar }: { titulo: string; pedidos: Pedido[]; aoEntregar: (p: Pedido) => void }) {
  return (
    <section className="mb-4">
      <h3 className={`mb-2 text-xs font-bold uppercase tracking-wide ${titulo === 'Urgente' ? 'text-sangue' : 'text-zinc-500'}`}>{titulo}</h3>
      <ul className="flex flex-col gap-2">
        {pedidos.map((p) => <Card key={p.id} p={p} aoEntregar={aoEntregar} />)}
      </ul>
    </section>
  );
}

type Painel = null | 'impedimento' | 'parcial' | 'frigobar';

function Card({ p, aoEntregar }: { p: Pedido; aoEntregar: (p: Pedido) => void }) {
  const { agora, d } = useStore();
  const [painel, setPainel] = useState<Painel>(null);
  const u = urgente(p, agora), a = atencao(p, agora);
  const borda = u ? 'border-2 border-sangue' : a ? 'border-l-8 border-ambar' : 'border-l-8 border-zinc-300';
  const conf = ehConferencia(p);
  const alternar = (x: Painel) => setPainel((atual) => (atual === x ? null : x));

  async function principal() {
    if (p.status === 'AGUARDANDO') return d({ tipo: 'assumir', id: p.id });
    if (conf) return alternar('frigobar');
    if (await d({ tipo: 'entregar', id: p.id })) aoEntregar(p);
  }

  return (
    <li className={`rounded-xl bg-superficie ${borda}`}>
      <div className="flex items-start gap-3 p-3">
        <span className="text-4xl font-bold leading-none tabular-nums">{p.uh}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`tabular-nums ${u ? 'font-bold text-sangue' : a ? 'font-bold text-ambar' : 'text-zinc-500'}`}>{cronometro(p, agora)}</span>
            {u && <span className="rounded bg-sangue px-1.5 text-xs font-bold text-fundo">URGENTE</span>}
            {p.status === 'EM_ROTA' && <span className="text-xs font-semibold">Em rota</span>}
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
        <button onClick={() => alternar('impedimento')} aria-label="Impedimento" aria-expanded={painel === 'impedimento'}
          className="-mr-1 rounded p-1 text-ambar"><AlertTriangle size={22} /></button>
      </div>

      {painel === 'impedimento' && (
        <div className="flex flex-col gap-1 px-3 pb-3">
          <button onClick={() => d({ tipo: 'np', id: p.id })} className="rounded-lg bg-fundo px-3 py-3 text-left font-semibold">{IMPEDIMENTOS.NP}</button>
          <button onClick={() => d({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.ESTOQUE })} className="rounded-lg bg-fundo px-3 py-3 text-left font-semibold">{IMPEDIMENTOS.ESTOQUE}</button>
          <button onClick={() => d({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.NAO_ATENDEU })} className="rounded-lg bg-fundo px-3 py-3 text-left font-semibold">{IMPEDIMENTOS.NAO_ATENDEU}</button>
        </div>
      )}
      {painel === 'parcial' && <Parcial p={p} fechar={() => setPainel(null)} />}
      {painel === 'frigobar' && <Frigobar p={p} />}

      {painel !== 'parcial' && painel !== 'frigobar' && (
        <div className="flex">
          <button onClick={principal}
            className={`flex-1 py-4 text-lg font-bold tracking-wide text-fundo ${p.status === 'EM_ROTA' && !conf ? 'rounded-bl-xl bg-green-700' : 'rounded-b-xl bg-tinta'}`}>
            {p.status === 'AGUARDANDO' ? 'ASSUMIR' : conf ? 'CONFERIR' : 'ENTREGUE'}
          </button>
          {p.status === 'EM_ROTA' && !conf && (
            <button onClick={() => alternar('parcial')} aria-label="Editar ou entrega parcial"
              className="flex items-center gap-1 rounded-br-xl border-l border-green-900 bg-green-800 px-4 text-sm font-semibold text-fundo">
              <Pencil size={16} />Parcial
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// Ajuste na porta: o que foi realmente entregue + motivo.
function Parcial({ p, fechar }: { p: Pedido; fechar: () => void }) {
  const { d, catalogo } = useStore();
  const [entregues, setEntregues] = useState<Qtds>(Object.fromEntries(Object.entries(p.itens).filter(([n]) => n !== CONFERENCIA)));
  const [motivo, setMotivo] = useState('');
  const outros = [...catalogo.ENXOVAL, ...catalogo.COPA].filter((i) => !(i in p.itens));
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      <p className="text-sm font-semibold">Quanto foi entregue?</p>
      <Chips itens={Object.keys(p.itens).filter((n) => n !== CONFERENCIA)} valor={entregues} mudar={setEntregues} />
      <details>
        <summary className="cursor-pointer py-1 text-sm text-zinc-600">Trocou por outro item?</summary>
        <Chips itens={outros} valor={entregues} mudar={setEntregues} />
      </details>
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ex.: só tinha 2)" aria-label="Motivo"
        className="rounded-lg bg-fundo px-3 py-3 outline-none focus:ring-2 focus:ring-tinta" />
      <div className="flex gap-2">
        <button onClick={fechar} className="rounded-lg bg-fundo px-4 py-3 font-semibold">Cancelar</button>
        <button disabled={!motivo.trim()} onClick={() => d({ tipo: 'parcial', id: p.id, entregues, motivo: motivo.trim() })}
          className="flex-1 rounded-lg bg-tinta py-3 font-bold text-fundo disabled:opacity-40">Confirmar entrega</button>
      </div>
    </div>
  );
}

function Frigobar({ p }: { p: Pedido }) {
  const { d, catalogo } = useStore();
  const [consumo, setConsumo] = useState<Qtds>({});
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      <p className="text-sm font-semibold">Toque no que foi consumido:</p>
      <Chips itens={catalogo.FRIGOBAR} valor={consumo} mudar={setConsumo} grande />
      <button onClick={() => d({ tipo: 'conferir', id: p.id, consumo })} className="rounded-lg bg-tinta py-4 text-lg font-bold text-fundo">
        {Object.keys(consumo).length ? 'ENVIAR CONSUMO' : 'NADA CONSUMIDO'}
      </button>
    </div>
  );
}

// Botão "+": entrega feita direto no corredor ou reposição de área comum.
function Registro({ fechar }: { fechar: () => void }) {
  const { d, catalogo } = useStore();
  const [local, setLocal] = useState('');
  const [itens, setItens] = useState<Qtds>({});
  const [obs, setObs] = useState('');
  const pronto = local.trim() && (Object.keys(itens).length || obs.trim());
  return (
    <div className="absolute inset-x-0 bottom-0 flex max-h-[85%] flex-col gap-3 overflow-y-auto rounded-t-2xl border-t-2 border-tinta bg-fundo p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">Registrar no corredor</h3>
        <button onClick={fechar} aria-label="Fechar"><X /></button>
      </div>
      <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="UH ou área (ex.: 1527, Copa Baby)" aria-label="UH ou área"
        className="rounded-lg border-2 border-tinta px-3 py-3 text-2xl font-bold tabular-nums outline-none" autoFocus />
      <Chips itens={[...catalogo.ENXOVAL, ...catalogo.COPA]} valor={itens} mudar={setItens} />
      <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (ex.: repus fraldas)" aria-label="Observação"
        className="rounded-lg bg-superficie px-3 py-3 outline-none focus:ring-2 focus:ring-tinta" />
      <button disabled={!pronto} onClick={async () => { if (await d({ tipo: 'registrar', uh: local.trim(), itens, obs: obs.trim() })) fechar(); }}
        className="rounded-lg bg-tinta py-4 text-lg font-bold text-fundo disabled:opacity-40">Registrar</button>
    </div>
  );
}

function Toast({ pedido, fechar }: { pedido: Pedido; fechar: () => void }) {
  const { d } = useStore();
  return (
    <div role="status" className="absolute inset-x-3 bottom-3 flex items-center justify-between rounded-xl bg-tinta px-4 py-3 text-fundo">
      <span>Entrega UH <b className="tabular-nums">{pedido.uh}</b> concluída</span>
      <button onClick={() => { d({ tipo: 'desfazer', id: pedido.id }); fechar(); }} className="font-bold underline">Desfazer</button>
    </div>
  );
}
