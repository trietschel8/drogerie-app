import { getSettings, saveSettings } from '../db';
import { loadAll, summarize, todayISO } from '../logic';

export function notificationsSupported() {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export async function requestPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

/** Beim Öffnen der App: App-Symbol-Zähler setzen und höchstens einmal täglich benachrichtigen */
export async function runChecks() {
  const settings = await getSettings();
  const { products, items, fills } = await loadAll();
  const sums = products.map((p) => summarize(p, items, fills, settings));
  const restock = sums.filter((s) => s.needsRestock);
  const expiring = sums.filter((s) => s.nextExpiry && (s.nextExpiry.status === 'soon' || s.nextExpiry.status === 'expired'));

  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (restock.length) await nav.setAppBadge?.(restock.length);
    else await nav.clearAppBadge?.();
  } catch { /* nicht unterstützt */ }

  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const today = todayISO();
  if (settings.lastNotified === today) return;
  const reg = await navigator.serviceWorker.ready;
  const msgs: [string, string][] = [];
  if (settings.notifyRestock && restock.length) {
    msgs.push(['Nachkauf fällig', restock.slice(0, 4).map((s) => s.product.name).join(', ') + (restock.length > 4 ? ' …' : '')]);
  }
  if (settings.notifyExpiry && expiring.length) {
    msgs.push(['Läuft bald ab', expiring.slice(0, 4).map((s) => s.product.name).join(', ') + (expiring.length > 4 ? ' …' : '')]);
  }
  const weekAgo = Date.now() - 7 * 86_400_000;
  if (settings.weeklyCheck && (settings.lastWeeklyCheck ?? 0) < weekAgo) {
    msgs.push(['Füllstände kurz prüfen?', 'Ein schneller Durchgang dauert nur eine Minute.']);
  }
  for (const [title, body] of msgs) await reg.showNotification(title, { body, icon: 'icons/icon-192.png', tag: title });
  if (msgs.length) await saveSettings({ lastNotified: today });
}
