export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* Offline support is optional. */
    });
  });
}

export function canInstallPwa(): boolean {
  return typeof window !== 'undefined' && 'BeforeInstallPromptEvent' in window;
}
