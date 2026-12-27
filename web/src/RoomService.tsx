import { useState } from 'react';
import { ArrowLeft, CheckCheck, UtensilsCrossed } from 'lucide-react';
import { Cancelado, Card, Toast, type Feito } from './Card';
import { EmFalta } from './Cardapio';
import { Historico } from './Historico';
import { cedo, inicio, useStore, type Pedido } from './store';
import { botao, useVoltar } from './ui';

// Fila do Room Service: Novos → Em preparo → Saiu para entrega. No celular uma embaixo da outra; a partir de 1024 px, lado a lado.
export function RoomService() {
  const { pedidos: todos, agora } = useStore();
  const [pagina, setPagina] = useState<'entregues' | 'cardapio' | null>(null);
  const [feito, setFeito] = useState<Feito | null>(null);
  useVoltar(!!pagina, () => setPagina(null));

  const pedidos = todos.filter((p) => p.setor === 'ROOM_SERVICE').sort((a, b) => Number(b.cobrado) - Number(a.cobrado) || inicio(a) - inicio(b));
  const novo = (p: Pedido) => p.status === 'AGUARDANDO';
  const etapas = [
    { nome: 'Novos', lista: pedidos.filter((p) => novo(p) && !cedo(p, agora)) },
    { nome: 'Em preparo', lista: pedidos.filter((p) => p.status === 'EM_PREPARO') },
    { nome: 'Saiu para entrega', lista: pedidos.filter((p) => p.status === 'EM_ROTA') },
  ];
  const agendados = pedidos.filter((p) => novo(p) && cedo(p, agora));
  const nada = !agendados.length && etapas.every((e) => !e.lista.length);

  if (pagina)
    return (
      <div className="mx-auto w-full max-w-3xl px-3 pb-6">
        <button onClick={() => setPagina(null)} className="-mx-3 flex min-h-12 items-center gap-2 px-4 py-3 font-semibold"><ArrowLeft size={20} /> Voltar aos pedidos</button>
        {pagina === 'entregues' ? <Historico /> : <><h2 className="mb-2 font-bold">Cardápio: o que está em falta</h2><EmFalta /></>}
      </div>
    );

  const titulo = 'mb-2 text-sm font-bold';
  const cartoes = (lista: Pedido[]) => <ul className="flex flex-col gap-2">{lista.map((p) => <Card key={p.id} p={p} aoEntregar={setFeito} />)}</ul>;
  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-24 pt-3">
      <div className="mb-4 grid grid-cols-2 gap-2 md:max-w-md">
        <button onClick={() => setPagina('entregues')} className={botao}><CheckCheck size={18} />Entregues</button>
        <button onClick={() => setPagina('cardapio')} className={botao}><UtensilsCrossed size={18} />Em falta</button>
      </div>
      {pedidos.filter((p) => p.status === 'CANCELADO').map((p) => <Cancelado key={p.id} p={p} />)}
      {nada && <p className="mt-16 flex flex-col items-center gap-2 text-center text-zinc-600"><CheckCheck size={32} />Nenhum pedido agora.<br />Os novos aparecem aqui sozinhos.</p>}
      {!nada && (
        <div className="grid items-start gap-x-4 gap-y-5 lg:grid-cols-3">
          {etapas.map(({ nome, lista }) => (
            <section key={nome} className={lista.length ? '' : 'max-lg:hidden'}>
              <h2 className={titulo}>{nome} <span className="font-normal tabular-nums text-zinc-500">({lista.length})</span></h2>
              {lista.length ? cartoes(lista) : <p className="rounded-lg border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-600">Nenhum</p>}
            </section>
          ))}
          {agendados.length > 0 && (
            <section className="border-t border-zinc-200 pt-3 lg:col-span-3">
              <h2 className={titulo}>Agendados <span className="font-normal text-zinc-500">({agendados.length}) · sobem para Novos 15 min antes</span></h2>
              <div className="lg:max-w-sm">{cartoes(agendados)}</div>
            </section>
          )}
        </div>
      )}
      {feito && <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 mx-auto h-40 max-w-md *:pointer-events-auto"><Toast feito={feito} fechar={() => setFeito(null)} /></div>}
    </div>
  );
}
