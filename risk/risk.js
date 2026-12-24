const $ = (id) => document.getElementById(id);
const oku = (k, y) => { try { return JSON.parse(localStorage.getItem(k)) ?? y; } catch { return y; } };
const yaz = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const acilis = oku('acilis', 0) + 1;
yaz('acilis', acilis);
const anaEkran = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const kayitlar = oku('kayitlar', []);

function goster() {
  const bas = [
    `Tarayıcı: ${navigator.userAgent}`,
    `Yazılan sürüm: ${oku('surum', '-')}`,
    `Ana ekrandan açık: ${anaEkran ? 'evet' : 'hayır'}`,
  ];
  $('kutu').textContent = [...bas, ...kayitlar].join('\n');
}
function ekle(metin) {
  const saat = new Date().toLocaleTimeString('tr-TR');
  kayitlar.push(`${saat} · açılış ${acilis} · ${anaEkran ? 'ana ekran' : 'tarayıcı'} · ${metin}`);
  yaz('kayitlar', kayitlar);
  goster();
}

$('durum').textContent = anaEkran
  ? `Ana ekrandan açıldı. Bu, ${acilis}. açılış.`
  : `Tarayıcıda açık (${acilis}. açılış). iPhone'da: Paylaş > Ana Ekrana Ekle, sonra ana ekrandaki simgeden açın.`;
$('surum').value = oku('surum', '');
$('surum').addEventListener('input', () => { yaz('surum', $('surum').value); goster(); });

// --- 1. Ses
let bekleyen = null;
function sor(metin, etiket) {
  bekleyen = etiket;
  $('soruMetni').textContent = metin;
  $('soru').hidden = false;
}
for (const [id, cevap] of [['duydum', 'DUYDUM'], ['duymadim', 'DUYMADIM']]) {
  $(id).addEventListener('click', () => { ekle(`${bekleyen}: ${cevap}`); $('soru').hidden = true; });
}

const ses = new Audio('ses.wav');
$('dosya').addEventListener('click', async () => {
  ses.currentTime = 0;
  let not;
  try { await ses.play(); not = 'başladı'; } catch (e) { not = `hata ${e.name}`; }
  setTimeout(() => sor('Kısa melodiyi duydunuz mu?', `dosya sesi (${not}, ${ses.currentTime.toFixed(1)} sn ilerledi)`), 1500);
});

$('cihaz').addEventListener('click', () => {
  const metin = new SpeechSynthesisUtterance('The weather is nice today.');
  metin.lang = 'en-US';
  let basladi = false;
  metin.onstart = () => { basladi = true; };
  metin.onerror = (e) => ekle(`cihaz sesi hata: ${e.error}`);
  speechSynthesis.cancel();
  speechSynthesis.speak(metin);
  setTimeout(() => {
    const diller = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en')).map((v) => `${v.name} ${v.lang}`);
    sor('İngilizce cümleyi duydunuz mu?', `cihaz sesi (${basladi ? 'başladı' : 'başlamadı'}, ${diller.length} İngilizce ses: ${diller.slice(0, 12).join(', ')})`);
  }, 2500);
});

// --- 2. Eşitleme
$('adres').value = oku('adres', '');
$('ping').addEventListener('click', async () => {
  const adres = $('adres').value.trim();
  yaz('adres', adres);
  $('ping').disabled = true;
  const sonuc = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    try {
      const r = await fetch(adres, { method: 'POST', body: JSON.stringify({ op: 'ping', key: '__KEY__' }) });
      const j = await r.json();
      sonuc.push(j.ok ? `tamam ${Math.round(performance.now() - t)} ms` : `cevap: ${j.error}`);
    } catch (e) {
      sonuc.push(`hata ${e.name}`);
    }
  }
  ekle(`eşitleme ${sonuc.filter((s) => s.startsWith('tamam')).length}/5 (${sonuc.join(', ')})`);
  $('ping').disabled = false;
});

// --- 3. Kayıt ve yazıya dökme
const Tanima = window.SpeechRecognition ?? window.webkitSpeechRecognition;
function dokucu(etiket) {
  const t = new Tanima();
  t.lang = 'en-US';
  t.continuous = true;
  t.interimResults = false;
  let metin = '';
  t.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) metin += e.results[i][0].transcript + ' '; };
  t.onerror = (e) => ekle(`${etiket} hata: ${e.error}`);
  return { t, metin: () => metin.trim() };
}

let blob = null;
$('kayit').addEventListener('click', async () => {
  $('kayit').disabled = true;
  try {
    const akis = await navigator.mediaDevices.getUserMedia({ audio: true });
    const [iz] = akis.getAudioTracks();
    const kaydedici = new MediaRecorder(akis);
    const parcalar = [];
    kaydedici.ondataavailable = (e) => parcalar.push(e.data);
    const bitti = new Promise((r) => { kaydedici.onstop = r; });
    let d = null;
    if (Tanima) {
      d = dokucu('birlikte dökme');
      try { d.t.start(iz); } catch (e) { ekle(`start(iz) hata: ${e.name}`); d.t.start(); }
    } else ekle('bu tarayıcıda yazıya dökme yok');
    kaydedici.start();
    for (let s = 30; s > 0; s--) {
      $('kayit').textContent = `Konuşun… ${s}`;
      await new Promise((r) => setTimeout(r, 1000));
    }
    kaydedici.stop();
    d?.t.stop();
    await bitti;
    await new Promise((r) => setTimeout(r, 2500));
    iz.stop();
    blob = new Blob(parcalar, { type: kaydedici.mimeType });
    $('kaydim').src = URL.createObjectURL(blob);
    $('kaydim').hidden = false;
    $('ikinciYol').disabled = !Tanima;
    ekle(`kayıt ${Math.round(blob.size / 1024)} KB, ${kaydedici.mimeType}; birlikte döküm: "${d ? d.metin() : ''}"`);
  } catch (e) {
    ekle(`kayıt hata: ${e.name}`);
  }
  $('kayit').textContent = '30 saniye kaydet';
  $('kayit').disabled = false;
});

$('ikinciYol').addEventListener('click', async () => {
  $('ikinciYol').disabled = true;
  const calar = $('kaydim');
  const d = dokucu('kayıttan dökme');
  try {
    calar.currentTime = 0;
    await calar.play();
    d.t.start(calar.captureStream().getAudioTracks()[0]);
    await new Promise((r) => { calar.onended = r; });
    await new Promise((r) => setTimeout(r, 2500));
    d.t.stop();
    await new Promise((r) => setTimeout(r, 1000));
    ekle(`kayıttan döküm: "${d.metin()}"`);
  } catch (e) {
    ekle(`kayıttan dökme hata: ${e.name}`);
  }
  $('ikinciYol').disabled = false;
});

// --- Sonuçlar
$('kopyala').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('kutu').textContent); $('kopyala').textContent = 'Kopyalandı'; }
  catch { getSelection().selectAllChildren($('kutu')); $('kopyala').textContent = 'Seçildi, elle kopyalayın'; }
});
$('temizle').addEventListener('click', () => { kayitlar.length = 0; yaz('kayitlar', kayitlar); goster(); });

goster();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => ekle(`service worker hata: ${e.name}`));
}
