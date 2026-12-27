import { useState } from 'react';
import { Check, CircleAlert, Minus, Plus, X } from 'lucide-react';
import { EmFalta } from './Cardapio';
import { useStore, type ItemCardapio, type LinhaRS } from './store';
import { botao, botaoForte, campo, CampoUh, uhExiste, useRascunho } from './ui';

const nomeLinha = (l: LinhaRS) => (l.opcoes.length ? `${l.item} (${l.opcoes.join(', ')})` : l.item);
const chip = (ativo: boolean) => `min-h-11 rounded-lg border px-3 text-sm font-semibold ${ativo ? 'border-tinta bg-tinta text-fundo' : 'border-zinc-300 bg-fundo hover:border-tinta active:bg-zinc-200'}`;

// Lançamento da recepção para o Room Service.
export function LancamentoRS() {
  const { d, catalogo, usuario, agora } = useStore();
  const [uh, setUh] = useRascunho(`uh-${usuario.id}`, '');
  const [balcao, setBalcao] = useRascunho(`rs-recepcao-${usuario.id}`, false); // entregar na recepção
  const [linhas, setLinhas] = useRascunho<LinhaRS[]>(`rs-itens-${usuario.id}`, []);
  const [hora, setHora] = useRascunho(`rs-hora-${usuario.id}`, '');
  const [obs, setObs] = useRascunho(`rs-obs-${usuario.id}`, '');
  const [aberto, setAberto] = useState(''); // item mostrando as opções
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [lancada, setLancada] = useState('');

  const total = linhas.reduce((s, l) => s + l.qtd, 0);
  const destino = balcao ? 'Recepção' : uh, faltaUh = !balcao && !uhExiste(uh), faltaItem = !total && !obs.trim();
  // Já passou hoje (com a mesma folga de 10 min do servidor): é amanhã.
  const amanha = !!hora && new Date(agora).setHours(Number(hora.slice(0, 2)), Number(hora.slice(3)), 0, 0) <= agora - 600_000;

  const somar = (l: Omit<LinhaRS, 'qtd'>, n: number) => {
    setLancada('');
    setLinhas((ls) => {
      const i = ls.findIndex((x) => nomeLinha({ ...x }) === nomeLinha({ ...l, qtd: 0 }));
      if (i < 0) return [...ls, { ...l, qtd: n }];
      return ls.map((x, j) => (j === i ? { ...x, qtd: Math.min(50, x.qtd + n) } : x)).filter((x) => x.qtd > 0);
    });
  };

  async function lancar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (faltaUh || faltaItem) {
      setTentou(true);
      setLancada('');
      if (faltaUh) document.getElementById('uh')?.focus();
      return;
    }
    setEnviando(true);
    const ok = await d({ tipo: 'lancarRS', uh: destino, pedido: linhas, obs: obs.trim(), hora });
    setEnviando(false);
    if (!ok) return;
    setUh(''); setBalcao(false); setLinhas([]); setHora(''); setObs(''); setAberto(''); setTentou(false);
    setLancada(destino);
    (document.activeElement as HTMLElement | null)?.blur();
  }

  return (
    <form onSubmit={lancar} className="flex flex-col gap-5 p-4 lg:flex-1 lg:p-6 lg:pb-0">
      <div>
        <div role="group" aria-label="Onde entregar" className="mb-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setBalcao(false)} aria-pressed={!balcao} className={chip(!balcao)}>Entregar na UH</button>
          <button type="button" onClick={() => setBalcao(true)} aria-pressed={balcao} className={chip(balcao)}>Na Recepção</button>
        </div>
        {!balcao && <CampoUh uh={uh} mudar={setUh} cobrar={tentou} />}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cardápio</legend>
        {/* dense: as opções ocupam a linha toda sem deixar buraco ao lado do item tocado. */}
        <div className="grid grid-flow-row-dense grid-cols-2 gap-2">
          {catalogo.CARDAPIO.map((c) => {
            const q = linhas.filter((l) => l.item === c.nome).reduce((s, l) => s + l.qtd, 0), opcoes = c.escolhas.length + c.opcionais.length > 0;
            return (
              <div key={c.nome} className="contents">
                <button type="button" aria-disabled={c.emFalta} aria-expanded={opcoes ? aberto === c.nome : undefined}
                  onClick={() => { if (c.emFalta) return; if (opcoes) setAberto(aberto === c.nome ? '' : c.nome); else somar({ item: c.nome, opcoes: [] }, 1); }}
                  className={`flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${q || aberto === c.nome ? 'border-tinta' : 'border-zinc-300'} ${c.emFalta ? 'cursor-not-allowed bg-zinc-200 text-zinc-600' : 'bg-fundo hover:border-tinta active:bg-zinc-200'}`}>
                  <span className="min-w-0 break-words leading-tight">{c.nome}</span>
                  {c.emFalta ? <span className="shrink-0 text-xs font-bold text-sangue">Em falta</span>
                    : q ? <span className="shrink-0 rounded bg-tinta px-1.5 text-xs leading-5 text-fundo tabular-nums">{q}</span> : null}
                </button>
                {aberto === c.nome && !c.emFalta && <Opcoes c={c} fechar={() => setAberto('')} adicionar={(o) => { somar({ item: c.nome, opcoes: o }, 1); setAberto(''); }} />}
              </div>
            );
          })}
        </div>
        {!catalogo.CARDAPIO.length && <p className="text-sm text-zinc-600">O cardápio ainda está vazio. Escreva o pedido na observação.</p>}
        {catalogo.CARDAPIO.length > 0 && (
          <details className="mt-1">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-zinc-600">Marcar item em falta</summary>
            <EmFalta />
          </details>
        )}
      </fieldset>
      <div>
        <label htmlFor="rs-hora" className="mb-1 block text-sm font-medium">Para que horas? (vazio = agora)</label>
        <div className="flex gap-2">
          <input id="rs-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} aria-describedby="rs-hora-ajuda" className={`${campo} min-h-12 min-w-0 flex-1 text-base`} />
          {hora && <button type="button" onClick={() => setHora('')} className={botao}><X size={16} />Agora</button>}
        </div>
        <p id="rs-hora-ajuda" className="mt-1 min-h-5 text-sm text-zinc-600">{hora && <><b className="text-tinta">{amanha ? 'Amanhã' : 'Hoje'} às {hora}.</b> O Room Service é avisado 15 min antes.</>}</p>
      </div>
      <div>
        <label htmlFor="rs-obs" className="mb-1 block text-sm font-medium">Observação{balcao ? ': quem está esperando?' : ' (opcional)'}</label>
        <input id="rs-obs" value={obs} onChange={(e) => setObs(e.target.value)} autoComplete="off" placeholder={balcao ? 'Ex.: Sra. Lima, UH 1412' : 'Ex.: sem cebola'} className={`${campo} w-full py-3`} />
      </div>

      <div className="mt-auto flex flex-col gap-3 lg:sticky lg:-bottom-px lg:-mx-6 lg:border-t lg:border-zinc-200 lg:bg-zinc-50 lg:px-6 lg:py-4">
        {total > 0 && (
          <ul aria-label="Resumo do pedido" className="max-h-[min(9.5rem,20dvh)] overflow-y-auto rounded-lg border border-zinc-300 bg-fundo">
            {linhas.map((l) => (
              <li key={nomeLinha(l)} className="flex items-center gap-2 border-b border-zinc-100 py-0.5 pl-3 pr-1 text-sm last:border-0">
                <span className="min-w-0 flex-1 break-words"><b>{l.item}</b>{l.opcoes.length > 0 && <span className="block text-zinc-600">{l.opcoes.join(', ')}</span>}</span>
                <button type="button" onClick={() => somar(l, -1)} aria-label={`Tirar 1 ${nomeLinha(l)}`} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-100 active:bg-zinc-200"><Minus size={18} /></button>
                <span className="w-6 text-center font-bold tabular-nums">{l.qtd}</span>
                <button type="button" onClick={() => somar(l, 1)} aria-label={`Mais 1 ${nomeLinha(l)}`} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-100 active:bg-zinc-200"><Plus size={18} /></button>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className={`flex items-center gap-1.5 text-sm font-semibold empty:-mb-3 ${tentou && faltaItem ? 'text-sangue' : ''}`}>
          {tentou && faltaItem ? <><CircleAlert size={16} className="shrink-0" />Escolha um item ou escreva uma observação</>
            : lancada && faltaItem ? <><Check size={16} className="shrink-0" />Room Service avisado: {lancada === 'Recepção' ? lancada : `UH ${lancada}`}</> : null}
        </p>
        <button disabled={enviando} className={`${botaoForte} min-h-14 text-lg tabular-nums`}>
          {enviando ? 'Lançando…' : faltaItem ? 'Lançar pedido' : `Lançar para ${balcao ? 'Recepção' : `UH ${uh || '—'}`} (${total ? `${total} ${total === 1 ? 'item' : 'itens'}` : 'só observação'})${hora && ` às ${hora}`}`}
        </button>
      </div>
    </form>
  );
}

function Opcoes({ c, adicionar, fechar }: { c: ItemCardapio; adicionar: (opcoes: string[]) => void; fechar: () => void }) {
  const [escolha, setEscolha] = useState('');
  const [extras, setExtras] = useState<string[]>([]);
  const [tentou, setTentou] = useState(false);
  const falta = c.escolhas.length > 0 && !escolha;
  return (
    <div role="group" aria-label={`Opções de ${c.nome}`} className="col-span-2 flex flex-col gap-3 rounded-lg border-2 border-tinta bg-fundo p-3">
      {c.escolhas.length > 0 && (
        <div>
          <p className={`mb-1.5 flex items-center gap-1.5 text-sm font-semibold ${tentou && falta ? 'text-sangue' : ''}`}>{tentou && falta && <CircleAlert size={16} />}{c.nome}: escolha uma (obrigatório)</p>
          <div className="flex flex-wrap gap-2">{c.escolhas.map((o) => <button key={o} type="button" aria-pressed={escolha === o} onClick={() => setEscolha(o)} className={chip(escolha === o)}>{o}</button>)}</div>
        </div>
      )}
      {c.opcionais.length > 0 && (
        <div>
          <p className="mb-1.5 text-sm font-semibold">Opcionais</p>
          <div className="flex flex-wrap gap-2">{c.opcionais.map((o) => <button key={o} type="button" aria-pressed={extras.includes(o)} onClick={() => setExtras(extras.includes(o) ? extras.filter((x) => x !== o) : [...extras, o])} className={chip(extras.includes(o))}>{o}</button>)}</div>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={fechar} className={botao}>Voltar</button>
        {/* Na ordem do cadastro, como no servidor: a mesma escolha não vira duas linhas. */}
        <button type="button" onClick={() => (falta ? setTentou(true) : adicionar([...(escolha ? [escolha] : []), ...c.opcionais.filter((o) => extras.includes(o))]))} className={`${botaoForte} flex-1`}>Adicionar</button>
      </div>
    </div>
  );
}
