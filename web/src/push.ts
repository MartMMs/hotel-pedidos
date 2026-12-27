/// <reference types="vite/client" />
// Avisos com a tela apagada: este aparelho pede ao navegador um endereço e o entrega ao servidor.
import { api } from './api';

export type EstadoPush = 'ligado' | 'desligado' | 'bloqueado' | 'instalar' | 'semHttps' | 'semSuporte';
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
// null: endereço sem HTTPS ou certificado não aceito. O sistema segue igual, só sem abrir offline e sem avisar com a tela apagada.
const registro = import.meta.env.PROD && 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => null) : Promise.resolve(null);

export async function estadoPush(): Promise<EstadoPush> {
  const r = await registro;
  if (!r) return 'semHttps';
  // No iPhone só existe com o sistema na Tela de Início (iOS 16.4 ou mais novo).
  if (!('PushManager' in window) || !('Notification' in window)) return iphone ? 'instalar' : 'semSuporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  return localStorage.getItem('push') && Notification.permission === 'granted' && await r.pushManager.getSubscription() ? 'ligado' : 'desligado';
}

export async function ligarPush() {
  if (await Notification.requestPermission() !== 'granted') return;
  const { chave } = await api<{ chave: string }>('/push'), r = (await registro)!;
  const nova = await r.pushManager.getSubscription() ?? await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  await api('/push', nova.toJSON());
  localStorage.setItem('push', '1');
}
// O registro no servidor morre com a sessão: quem entra de novo neste aparelho precisa ser registrado outra vez.
export const renovarPush = async () => { if (await estadoPush() === 'ligado') await ligarPush(); };

export async function desligarPush() {
  localStorage.removeItem('push');
  await api('/push/desligar', {});
}

// Quem abriu o sistema já está vendo os pedidos.
const limpar = async () => { if (!document.hidden) for (const n of await (await navigator.serviceWorker?.getRegistration())?.getNotifications() ?? []) n.close(); };
document.addEventListener('visibilitychange', () => { limpar().catch(() => {}); });

// Android e Chrome no computador: o navegador entrega o convite de instalar; no iPhone é pelo menu Compartilhar.
type Convite = Event & { prompt: () => Promise<void> };
export const instalar: { convite: Convite | null } = { convite: null };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar.convite = e as Convite; });
export const instalado = () => window.matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export const noIphone = iphone;
