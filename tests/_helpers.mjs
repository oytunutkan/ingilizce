// Testlerin ortak yardımcıları: Türkiye saati ve sabit günlü olaylar.
process.env.TZ = 'Europe/Istanbul';

export const T = (day, time = '12:00') => new Date(`${day}T${time}:00+03:00`).getTime();

let n = 0;
export const ev = (type, data, day, time = '12:00', dev = 'pc1') =>
  ({ id: `${dev}-${++n}`, dev, n, ts: T(day, time) + n, type, data });
