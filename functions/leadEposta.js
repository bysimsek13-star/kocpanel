/**
 * leadEposta.js — Web formu başvurusunu e-posta olarak hazırlar (saf fonksiyonlar)
 *
 * Çıktı, Firebase "Trigger Email from Firestore" uzantısının okuduğu `mail`
 * koleksiyonu belgesidir: { to, replyTo?, message: { subject, text, html } }.
 * Uzantı belgeyi görünce SMTP ile gönderir. Alıcı: BILDIRIM_EPOSTA.
 */

const BILDIRIM_EPOSTA = 'info@elsway.com.tr';

const SEGMENT_ADI = { yks: 'YKS', lgs: 'LGS', maarif: 'Maarif' };
const PAKET_ADI = { kedi: 'Kedi', aslan: 'Aslan' };
const EPOSTA_DESENI = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function htmlKacir(metin) {
  return String(metin)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function tarihMetni(simdi) {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Istanbul',
  }).format(simdi);
}

function basvuruBasligi(b) {
  if (b.basvuruTuru === 'burs') return 'Yeni Elsa Bursu başvurusu';
  return b.tekrar === true ? 'Tekrar tanışma talebi' : 'Yeni tanışma talebi';
}

// E-postadaki satırlar: [etiket, değer]; boş değerler atlanır
function basvuruSatirlari(b, simdi) {
  const utm = b.utm && typeof b.utm === 'object' ? b.utm : {};
  const utmMetni = Object.entries(utm)
    .map(([a, d]) => `${a}=${d}`)
    .join(', ');
  const burs = b.burs || {};
  return [
    ['Başvuru', basvuruBasligi(b)],
    ['Zaman', tarihMetni(simdi)],
    ['Başvuran', b.basvuran],
    ['Veli adı', b.veliAdi],
    ['Öğrenci adı', b.ogrenciAdi],
    ['Telefon', b.telefon],
    ['E-posta', b.email],
    ['Sınıf', b.sinif],
    ['Sınav', SEGMENT_ADI[b.segment] || b.segment],
    ['Paket', PAKET_ADI[b.paket] || b.paket],
    ['Uygun zaman', b.uygunZaman],
    ['Mesaj', b.not],
    ['Burs: şehir', burs.sehir],
    ['Burs: okul', burs.okul],
    ['Burs: gerekçe', burs.gerekce],
    ['İndirim kodu', b.indirimKodu],
    ['Geldiği sayfa', b.landingPage],
    ['Yönlendiren site', b.referrer],
    ['Kampanya (UTM)', utmMetni],
    [
      'Kampanya mesajı onayı (İYS)',
      b.onaylar && b.onaylar.ticariIleti ? 'Evet' : 'Hayır',
    ],
  ].filter(([, deger]) => deger !== undefined && deger !== null && String(deger).trim() !== '');
}

/** `mail` koleksiyonuna yazılacak belge; başvuru yoksa null */
function leadEpostaVerisi(basvuru, simdi = new Date(), alici = BILDIRIM_EPOSTA) {
  if (!basvuru) return null;
  const isim = basvuru.veliAdi || basvuru.ogrenciAdi || 'İsimsiz başvuru';
  const ozet = [basvuru.sinif, SEGMENT_ADI[basvuru.segment], PAKET_ADI[basvuru.paket]]
    .filter(Boolean)
    .join(', ');
  const subject = `${basvuruBasligi(basvuru)}: ${isim}${ozet ? ` (${ozet})` : ''}`;
  const satirlar = basvuruSatirlari(basvuru, simdi);

  const text = [
    ...satirlar.map(([e, d]) => `${e}: ${d}`),
    '',
    'Bu e-posta elsway.com.tr formundan otomatik gönderildi. Yanıtla dersen başvurana gider.',
  ].join('\n');

  const html = [
    `<h2 style="font-family:Arial,sans-serif;color:#1f386d">${htmlKacir(basvuruBasligi(basvuru))}</h2>`,
    '<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">',
    ...satirlar.map(
      ([e, d]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top">${htmlKacir(e)}</td>` +
        `<td style="padding:4px 0;white-space:pre-wrap">${htmlKacir(d)}</td></tr>`
    ),
    '</table>',
    '<p style="font-family:Arial,sans-serif;font-size:12px;color:#777">Bu e-posta elsway.com.tr formundan otomatik gönderildi. Yanıtla dersen başvurana gider.</p>',
  ].join('');

  const belge = { to: alici, message: { subject, text, html } };
  if (basvuru.email && EPOSTA_DESENI.test(basvuru.email)) belge.replyTo = basvuru.email;
  return belge;
}

module.exports = { BILDIRIM_EPOSTA, htmlKacir, basvuruSatirlari, leadEpostaVerisi };
