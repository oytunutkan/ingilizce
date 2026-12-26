// Ekranın kendiliğinden kararmaması: ses çalarken ve kâğıda yazılırken istenir.

/** Tarayıcı izin vermiyorsa sessizce vazgeçilir. Pencere gizlenince tarayıcı isteği düşürür, dönünce yenilenir. @param {AbortSignal} signal ekrandan çıkılınca vazgeçilir @returns {() => void} vazgeçer */
export function keepAwake(signal) {
  const over = new AbortController();
  let lock;
  const ask = () => { if (document.visibilityState === 'visible') lock = navigator.wakeLock?.request('screen').catch(() => null); };
  const rest = async () => {
    over.abort();
    (await lock)?.release();
  };
  if (signal.aborted) return rest;
  document.addEventListener('visibilitychange', ask, { signal: over.signal });
  signal.addEventListener('abort', rest, { signal: over.signal });
  ask();
  return rest;
}
