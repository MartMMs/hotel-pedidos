import { useEffect, useState } from 'react';
import { AlertTriangle, Ban, Check, CircleAlert, Pencil, Plus, Undo2 } from 'lucide-react';
import { api } from './api';
import { soltos } from './avisos';
import { Chips } from './Chips';
import {
  CONFERENCIA, IMPEDIMENTOS, INSPECAO, atencao, cronometro, descrever, entregaveis, especial, horaMarcada, urgente, useStore,
  type Acao, type Pedido, type Qtds,
} from './store';
import { botao, botaoForte, campo } from './ui';

// Cartão do pedido para quem executa: operador e, na coleta de roupa, lavanderia.
export type Feito = { pedido: Pedido; texto: string };
type Enviar = (a: Acao, feito?: string) => void;

const opcao = `${botao} min-h-12 !justify-start text-left`;
type Painel = null | 'impedimento' | 'parcial' | 'frigobar' | 'baixa';

export function Card({ p, aoEntregar }: { p: Pedido; aoEntregar: (f: Feito) => void }) {
  const { agora, d, usuario } = useStore();
  const [painel, setPainel] = useState<Painel>(null);
  const [ocupado, setOcupado] = useState(false);
  const u = urgente(p, agora), a = atencao(p, agora);
  const borda = u || p.balcao ? 'border-2 border-sangue' : a ? 'border-l-8 border-ambar' : 'border-l-8 border-zinc-300';
  const conf = CONFERENCIA in p.itens, inspecao = INSPECAO in p.itens, servico = especial(p), rs = p.setor === 'ROOM_SERVICE';
  const deColega = !rs && p.status === 'EM_ROTA' && p.operadorId !== usuario.id;
  const formulario = painel === 'parcial' || painel === 'frigobar' || painel === 'baixa';
  const alternar = (x: Painel) => setPainel((atual) => (atual === x ? null : x));

  const enviar: Enviar = async (acao, feito) => {
    setOcupado(true);
    const ok = await d(acao);
    if (ok && feito) aoEntregar({ pedido: p, texto: feito });
    // O botão muda de função no mesmo lugar: a pausa evita que um toque duplo já faça o passo seguinte.
    if (['assumir', 'preparar', 'sair'].includes(acao.tipo)) await new Promise((r) => setTimeout(r, 700));
    setOcupado(false);
  };

  async function soltar() {
    setOcupado(true);
    soltos.add(p.id); // antes de enviar: o aviso do servidor pode chegar primeiro que a resposta
    if (!await d({ tipo: 'devolver', id: p.id })) soltos.delete(p.id);
    setOcupado(false);
  }

  function principal() {
    if (p.status === 'EM_PREPARO') enviar({ tipo: 'sair', id: p.id });
    else if (p.status === 'AGUARDANDO') enviar({ tipo: rs ? 'preparar' : 'assumir', id: p.id });
    else if (deColega) alternar('baixa');
    else if (conf) alternar('frigobar');
    else if (inspecao) enviar({ tipo: 'liberar', id: p.id }, 'pode liberar');
    else enviar({ tipo: 'entregar', id: p.id }, servico ? 'serviço feito' : 'entrega concluída');
  }

  return (
    <li className={`rounded-xl bg-superficie ${borda}`}>
      <div className="flex items-start gap-3 p-3">
        <span className={`font-bold leading-none tabular-nums ${p.uh.length > 4 ? 'text-xl' : 'text-4xl'}`}>{p.uh}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className={`tabular-nums ${u ? 'font-bold text-sangue' : a ? 'font-bold text-ambar' : 'text-zinc-600'}`}>{p.agendadoPara ? `Para ${horaMarcada(p, agora)}` : cronometro(p, agora)}</span>
            {u && <span className="rounded bg-sangue px-1.5 text-xs font-bold text-fundo">URGENTE</span>}
            {rs && p.operador && p.status !== 'AGUARDANDO' && <span className="text-xs font-semibold">{p.status === 'EM_PREPARO' ? `Preparo: ${p.operador}` : `Com ${p.operador}`}</span>}
            {!rs && p.status === 'EM_ROTA' && <span className="whitespace-nowrap text-xs font-semibold">{deColega ? `Com ${p.operador}` : p.emLimpeza ? 'Em limpeza' : servico ? 'Com você' : 'Em rota'}</span>}
          </div>
          {p.balcao && <p className="text-sm font-bold text-sangue">HÓSPEDE NO BALCÃO</p>}
          <ul className="font-semibold">
            {Object.entries(p.itens).map(([nome, n]) => (
              <li key={nome}>
                {descrever({ [nome]: n })}
                {p.novos.includes(nome) && <span className="ml-1.5 rounded bg-ambar px-1 text-xs font-bold text-fundo">NOVO</span>}
              </li>
            ))}
          </ul>
          {p.obs && <div className="text-sm text-zinc-600">{p.obs}</div>}
        </div>
        {!deColega && <button onClick={() => alternar('impedimento')} aria-expanded={painel === 'impedimento'}
          className="-mr-1 -mt-1 flex min-h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs font-semibold text-ambar active:bg-zinc-200"><AlertTriangle size={20} />Problema</button>}
      </div>

      {painel === 'impedimento' && (
        <div className="flex flex-col gap-2 px-3 pb-3">
          <p className="text-sm font-semibold">{servico ? 'O que impediu?' : 'O que impediu a entrega?'}</p>
          {!rs && <button disabled={ocupado} onClick={() => enviar({ tipo: 'np', id: p.id })} className={opcao}>{IMPEDIMENTOS.NP}</button>}
          {!servico && <button disabled={ocupado} onClick={() => enviar({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.ESTOQUE }, 'sem estoque')} className={opcao}>{rs ? 'Item em falta, não dá para entregar' : IMPEDIMENTOS.ESTOQUE}</button>}
          {(!rs || p.status === 'EM_ROTA') && <button disabled={ocupado} onClick={() => enviar({ tipo: 'indisponivel', id: p.id, motivo: IMPEDIMENTOS.NAO_ATENDEU }, 'não atendeu')} className={opcao}>{IMPEDIMENTOS.NAO_ATENDEU}</button>}
          {p.status !== 'AGUARDANDO' && <button disabled={ocupado} onClick={soltar} className={opcao}><Undo2 size={18} className="shrink-0" />{rs ? 'Voltar para Novos' : 'Soltar pedido (volta para a fila)'}</button>}
        </div>
      )}
      {painel === 'parcial' && <Parcial p={p} enviar={enviar} ocupado={ocupado} fechar={() => setPainel(null)} />}
      {painel === 'baixa' && <Baixa p={p} enviar={enviar} ocupado={ocupado} fechar={() => setPainel(null)} />}
      {painel === 'frigobar' && <Frigobar p={p} enviar={enviar} ocupado={ocupado} fechar={() => setPainel(null)} />}

      {!formulario && p.status === 'EM_ROTA' && !rs && !deColega && !conf && !inspecao && usuario.papel !== 'LAVANDERIA' && (
        <button onClick={() => alternar('baixa')} disabled={ocupado}
          className="flex min-h-11 w-full items-center gap-1.5 px-3 text-left text-sm font-semibold text-zinc-600 active:bg-zinc-200 disabled:opacity-50"><Plus size={16} />{servico ? 'Feito por outra pessoa' : 'Item extra ou entregue por outra pessoa'}</button>
      )}
      {!formulario && (
        <div className="flex">
          <button onClick={principal} disabled={ocupado}
            className={`flex-1 py-4 text-lg font-bold tracking-wide text-fundo disabled:opacity-50 ${p.status === 'EM_ROTA' && !conf && !deColega ? `${servico && (!inspecao || p.emLimpeza) ? 'rounded-b-xl' : 'rounded-bl-xl'} bg-green-700 active:bg-green-900` : 'rounded-b-xl bg-tinta active:bg-zinc-700'}`}>
            {p.status === 'EM_PREPARO' ? 'SAIU PARA ENTREGA' : p.status === 'AGUARDANDO' ? (rs ? 'COMEÇAR PREPARO' : 'ASSUMIR') : deColega ? 'DAR BAIXA' : conf ? 'CONFERIR' : inspecao ? 'PODE LIBERAR' : servico ? 'FEITO' : 'ENTREGUE'}
          </button>
          {p.status === 'EM_ROTA' && inspecao && !p.emLimpeza && !deColega && (
            <button onClick={() => enviar({ tipo: 'limpeza', id: p.id })} disabled={ocupado}
              className="flex-1 rounded-br-xl border-l border-fundo bg-ambar text-lg font-bold tracking-wide text-fundo active:bg-amber-900 disabled:opacity-50">EM LIMPEZA</button>
          )}
          {p.status === 'EM_ROTA' && !servico && !deColega && (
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
  const rs = p.setor === 'ROOM_SERVICE', outros = rs ? [] : entregaveis(catalogo).filter((i) => !(i in p.itens));
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      <p className="text-sm font-semibold">Quanto foi entregue?</p>
      <Chips itens={Object.keys(p.itens).filter((n) => n !== CONFERENCIA)} valor={entregues} mudar={setEntregues} />
      {!rs && <details>
        <summary className="cursor-pointer py-3 text-sm text-zinc-600">Trocou por outro item?</summary>
        <Chips itens={outros} valor={entregues} mudar={setEntregues} />
      </details>}
      <div role="group" aria-label="Por que mudou?" className="flex flex-col gap-2 text-sm font-semibold"><p>Por que mudou?</p>
        <button type="button" onClick={() => setMotivo(IMPEDIMENTOS.ESTOQUE)} aria-pressed={motivo === IMPEDIMENTOS.ESTOQUE}
          className={`${botao} min-h-12 ${motivo === IMPEDIMENTOS.ESTOQUE ? '!border-tinta !bg-tinta text-fundo' : ''}`}>{rs ? 'Item em falta' : 'Sem estoque (avisa a Lavanderia)'}</button>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Outro motivo" placeholder="Ou escreva outro motivo" aria-invalid={faltaMotivo}
          className={`${campo} min-h-12 text-base font-normal`} />
      </div>
      {faltaMotivo && <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-sangue"><CircleAlert size={16} />Escreva o motivo para a recepção</p>}
      <div className="flex gap-2">
        <button onClick={fechar} className={`${botao} min-h-12`}>Cancelar</button>
        <button disabled={ocupado} onClick={() => (motivo.trim() ? enviar({ tipo: 'parcial', id: p.id, entregues, motivo: motivo.trim() }, 'entrega parcial') : setTentou(true))}
          className={`${botaoForte} min-h-12 flex-1`}>Confirmar entrega</button>
      </div>
    </div>
  );
}

// Baixa com algo a mais: item extra entregue na hora e quem levou de fato.
function Baixa({ p, enviar, ocupado, fechar }: PainelProps) {
  const { catalogo, usuario } = useStore();
  const servico = especial(p);
  const [extras, setExtras] = useState<Qtds>({});
  // No próprio pedido começa em quem está logado; no de um colega, no colega.
  const [por, setPor] = useState(p.operadorId ?? usuario.id);
  const [nomes, setNomes] = useState([{ id: por, nome: p.operador ?? usuario.nome }]);
  useEffect(() => {
    api<typeof nomes>('/operadores').then((ns) => {
      setNomes(ns);
      if (!ns.some((n) => n.id === por)) setPor(usuario.id); // colega desativado não pode receber a baixa
    }).catch(() => {}); // sem rede fica só o nome atual
  }, []);
  return (
    <div className="flex flex-col gap-2 px-3 pb-3">
      {!servico && <><p className="text-sm font-semibold">Entregou algo a mais? (opcional)</p>
        <Chips itens={entregaveis(catalogo)} valor={extras} mudar={setExtras} /></>}
      <label className="flex flex-col gap-1 text-sm font-semibold">{servico ? 'Feito por' : 'Entregue por'}
        <select value={por} onChange={(e) => setPor(Number(e.target.value))} className={`${campo} min-h-12 text-base font-normal`}>
          {nomes.map((n) => <option key={n.id} value={n.id}>{n.nome}{n.id === usuario.id ? ' (você)' : ''}</option>)}
        </select>
      </label>
      <div className="flex gap-2">
        <button onClick={fechar} className={`${botao} min-h-12`}>Voltar</button>
        <button disabled={ocupado} onClick={() => enviar({ tipo: 'entregar', id: p.id, extras, por }, servico ? 'serviço feito' : 'entrega concluída')}
          className={`${botaoForte} min-h-12 flex-1`}>{servico ? 'Confirmar' : 'Confirmar entrega'}</button>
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

export function Cancelado({ p }: { p: Pedido }) {
  const { d } = useStore();
  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border-2 border-sangue p-3">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-bold text-sangue"><Ban size={16} className="shrink-0" />{especial(p) ? 'Cancelado' : 'Cancelado, não leve'}</p>
        <p className="font-semibold"><b className="tabular-nums">{p.uh}</b> · {descrever(p.itens) || p.obs}</p>
        <p className="text-sm text-zinc-600">{p.motivo}</p>
      </div>
      <button onClick={() => d({ tipo: 'arquivar', id: p.id })} aria-label={`Ciente do cancelamento da UH ${p.uh}`} className={botao}><Check size={16} />Ciente</button>
    </div>
  );
}

export function Toast({ feito: { pedido, texto }, fechar }: { feito: Feito; fechar: () => void }) {
  const { d } = useStore();
  useEffect(() => { const t = setTimeout(fechar, 5000); return () => clearTimeout(t); }, [pedido, texto]);
  return (
    <div role="status" className="absolute inset-x-3 bottom-20 flex items-center justify-between gap-2 rounded-xl bg-tinta py-1 pl-4 pr-1 text-fundo">
      <span><b className="tabular-nums">{pedido.uh}</b>: {texto}</span>
      <button onClick={() => { d({ tipo: 'desfazer', id: pedido.id }); fechar(); }} className="min-h-11 rounded-lg px-3 font-bold underline underline-offset-4 active:bg-zinc-700 focus-visible:-outline-offset-4 focus-visible:outline-fundo">Desfazer</button>
    </div>
  );
}
