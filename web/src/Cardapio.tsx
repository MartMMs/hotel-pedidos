import { useState } from 'react';
import { Ban, Check, Pencil, X } from 'lucide-react';
import { api } from './api';
import { haQuanto, useStore, type ItemCardapio } from './store';
import { Aviso, botao, botaoForte, campo, type Msg } from './ui';

// Pausar e voltar um item. Room Service e recepção usam a mesma lista.
export function EmFalta() {
  const { catalogo, agora } = useStore();
  const [enviando, setEnviando] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  async function mudar(c: ItemCardapio) {
    setEnviando(c.nome);
    try { await api('/cardapio/falta', { nome: c.nome, emFalta: !c.emFalta }); setMsg({ texto: c.emFalta ? `${c.nome} voltou para a recepção` : `${c.nome} está em falta` }); }
    catch (e) { setMsg({ texto: (e as Error).message, erro: true }); }
    setEnviando('');
  }
  if (!catalogo.CARDAPIO.length) return <p className="py-3 text-sm text-zinc-600">O cardápio está vazio. O administrador cadastra em Usuários → Cardápio.</p>;
  return (
    <>
      <Aviso msg={msg} />
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg bg-superficie text-sm">
        {catalogo.CARDAPIO.map((c) => (
          <li key={c.nome} className="flex items-center gap-3 py-1.5 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 break-words"><b>{c.nome}</b>
              {c.emFalta && <span className="block font-semibold text-sangue">Em falta{c.faltaEm && ` · ${haQuanto(Date.parse(c.faltaEm), agora)}`}{c.faltaPor && ` · ${c.faltaPor}`}</span>}</span>
            <button type="button" disabled={enviando === c.nome} onClick={() => mudar(c)} aria-label={c.emFalta ? `${c.nome} voltou` : `Marcar ${c.nome} em falta`}
              className={`${botao} shrink-0 disabled:opacity-50 ${c.emFalta ? '!border-tinta' : ''}`}>{c.emFalta ? <><Check size={16} />Voltou</> : <><Ban size={16} />Em falta</>}</button>
          </li>
        ))}
      </ul>
    </>
  );
}

const separar = (t: string) => t.split(',').map((o) => o.trim()).filter(Boolean);

// Admin: cadastrar, alterar as opções ou tirar das telas.
export function CardapioAdmin() {
  const { catalogo } = useStore();
  const [nome, setNome] = useState('');
  const [escolhas, setEscolhas] = useState('');
  const [opcionais, setOpcionais] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const existe = catalogo.CARDAPIO.some((c) => c.nome === nome.trim());

  async function salvar(c: { nome: string; escolhas: string[]; opcionais: string[]; ativo: boolean }) {
    try { await api('/cardapio', c); setMsg({ texto: c.ativo ? `${c.nome} salvo` : `${c.nome} removido das telas` }); return true; }
    catch (e) { setMsg({ texto: (e as Error).message, erro: true }); return false; }
  }
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (await salvar({ nome, escolhas: separar(escolhas), opcionais: separar(opcionais), ativo: true })) { setNome(''); setEscolhas(''); setOpcionais(''); }
  }
  const rotulo = 'flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm font-medium';
  return (
    <section id="cardapio">
      <h2 className="font-bold">Cardápio do Room Service</h2>
      <p className="mb-2 text-sm text-zinc-600">Separe as opções com vírgula. Para mudar um item, toque no lápis.</p>
      <form onSubmit={enviar} className="flex flex-wrap items-end gap-3">
        <label className={rotulo}>Item
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} placeholder="Ex.: Chá" autoComplete="off" required className={`${campo} text-base`} /></label>
        <label className={rotulo}>Escolha obrigatória (uma só)
          <input value={escolhas} onChange={(e) => setEscolhas(e.target.value)} placeholder="Ex.: Água quente, Água gelada" autoComplete="off" className={`${campo} text-base`} /></label>
        <label className={rotulo}>Opcionais (quantos quiser)
          <input value={opcionais} onChange={(e) => setOpcionais(e.target.value)} placeholder="Ex.: Para viagem, Limão" autoComplete="off" className={`${campo} text-base`} /></label>
        <button className={`${botaoForte} flex-1 sm:flex-none`}>{existe ? 'Salvar mudança' : 'Adicionar'}</button>
      </form>
      <Aviso msg={msg} />
      <ul className="mt-2 divide-y divide-zinc-200 border-y border-zinc-200 text-sm">
        {catalogo.CARDAPIO.map((c) => (
          <li key={c.nome} className="flex items-center gap-2 py-1">
            <span className="min-w-0 flex-1 break-words"><b>{c.nome}</b>{c.emFalta && <b className="text-sangue"> · em falta</b>}
              {(c.escolhas.length > 0 || c.opcionais.length > 0) && <span className="block text-zinc-600">{[c.escolhas.join(' ou '), c.opcionais.join(', ')].filter(Boolean).join(' · opcionais: ').replace(/^(?=.)/, c.escolhas.length ? '' : 'opcionais: ')}</span>}</span>
            <button type="button" aria-label={`Alterar ${c.nome}`} title="Alterar" onClick={() => { setNome(c.nome); setEscolhas(c.escolhas.join(', ')); setOpcionais(c.opcionais.join(', ')); document.getElementById('cardapio')?.scrollIntoView(); }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200"><Pencil size={16} /></button>
            <button type="button" aria-label={`Remover ${c.nome}`} title="Remover" onClick={() => confirm(`Remover "${c.nome}" das telas?`) && salvar({ ...c, ativo: false })}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200 hover:text-sangue"><X size={16} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
