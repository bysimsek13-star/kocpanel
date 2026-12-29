/**
 * kocDegerlendirme.js — Koç adayının ikinci aşama çalışması (saf fonksiyonlar)
 *
 * elsway.com.tr/koc-degerlendirme sayfası tanismaFormu uç noktasına
 * `tur: 'koc-degerlendirme'` ile gönderir. Lead açılmaz: çalışma yalnızca
 * info@ adresine e-posta olur (`mail` koleksiyonu; belge 30 gün sonra silinir).
 * E-postada bölümler ve satırlar hep aynı sıradadır, adaylar yan yana okunabilsin.
 * Sözleşme: docs/lead-veri-modeli.md §9
 */

const { BILDIRIM_EPOSTA, htmlKacir } = require('./leadEposta');

const KOC_DEGERLENDIRME_TURU = 'koc-degerlendirme';
const OGRENCILER = {
  deniz: { ad: 'Deniz', sinav: 'YKS', haftaIci: 180, haftaSonu: 360 },
  ela: { ad: 'Ela', sinav: 'LGS', haftaIci: 120, haftaSonu: 240 },
};
const DERSLER = ['Türkçe', 'Matematik', 'Fen', 'Sosyal', 'Deneme', 'Diğer'];
const GUNLER = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const GUNLUK_BLOK_SINIRI = 12;
const MESAJ_SINIRI = 2000;
const EPOSTA = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

// Metin HTML'e yazılırken kaçırılır; burada yalnızca türü ve boyu sınırlanır
function metin(deger, max) {
  return typeof deger === 'string' ? deger.trim().slice(0, max) : '';
}

const tekSatir = (deger, max) => metin(deger, max).replace(/\s+/g, ' ');

function saniye(deger) {
  const n = Math.round(Number(deger));
  return n > 0 ? Math.min(n, 86400) : 0;
}

function programCoz(ham) {
  if (!Array.isArray(ham) || ham.length !== GUNLER.length) return null;
  const program = ham.map(gun =>
    (Array.isArray(gun) ? gun : [])
      .slice(0, GUNLUK_BLOK_SINIRI)
      .filter(b => b && DERSLER.includes(b.ders) && b.dakika >= 15 && b.dakika <= 240)
      .map(b => ({ ders: b.ders, dakika: Math.round(b.dakika), not: tekSatir(b.not, 160) }))
  );
  return program.some(gun => gun.length > 0) ? program : null;
}

/** Dönüş: { spam: true } | { hata } | { veri } */
function kocDegerlendirmeDogrula(govde) {
  const g = govde && typeof govde === 'object' ? govde : {};
  if (metin(g.website, 200)) return { spam: true };

  const isim = tekSatir(g.isim, 100);
  if (isim.length < 3) return { hata: 'Adını ve soyadını yaz.' };
  const email = metin(g.email, 150).toLowerCase();
  if (!EPOSTA.test(email)) return { hata: 'Geçerli bir e-posta adresi yaz.' };
  if (!Object.hasOwn(OGRENCILER, String(g.ogrenci))) return { hata: 'Bir öğrenci seç.' };
  const program = programCoz(g.program);
  if (!program) return { hata: 'Programa en az bir çalışma ekle.' };
  const veliMesaji = metin(g.veliMesaji, MESAJ_SINIRI);
  if (!veliMesaji) return { hata: 'Veliye mesajını yaz.' };
  const ogrenciMesaji = metin(g.ogrenciMesaji, MESAJ_SINIRI);
  if (!ogrenciMesaji) return { hata: 'Öğrencine cevabını yaz.' };

  const s = g.sureler && typeof g.sureler === 'object' ? g.sureler : {};
  return {
    veri: {
      isim,
      email,
      ogrenci: g.ogrenci,
      program,
      veliMesaji,
      ogrenciMesaji,
      sureler: {
        toplam: saniye(s.toplam),
        program: saniye(s.program),
        veli: saniye(s.veli),
        mesaj: saniye(s.mesaj),
      },
    },
  };
}

// 90 → "1 sa 30 dk"
function sureMetni(dakika) {
  const saat = Math.floor(dakika / 60);
  const kalan = dakika % 60;
  return [saat && `${saat} sa`, (kalan || !saat) && `${kalan} dk`].filter(Boolean).join(' ');
}

const dakikaya = sn => (sn > 0 && sn < 60 ? "1 dk'dan az" : `${Math.round(sn / 60)} dk`);
const toplam = bloklar => bloklar.reduce((t, b) => t + b.dakika, 0);

function cumleSayisi(yazi) {
  return yazi.split(/[.!?…]+(?=\s|$)|\n+/).filter(p => /[\p{L}\p{N}]/u.test(p)).length;
}

function programOzeti(v) {
  const o = OGRENCILER[v.ogrenci];
  const gunler = v.program.map((bloklar, i) => ({
    gun: GUNLER[i],
    bloklar,
    sure: `${sureMetni(toplam(bloklar))} / ${sureMetni(i >= 5 ? o.haftaSonu : o.haftaIci)}`,
  }));
  const hepsi = v.program.flat();
  const dersler = DERSLER.map(d => [d, toplam(hepsi.filter(b => b.ders === d))])
    .filter(([, dk]) => dk > 0)
    .map(([d, dk]) => `${d} ${sureMetni(dk)}`);
  const kapasite = o.haftaIci * 5 + o.haftaSonu * 2;
  return {
    gunler,
    hafta: `${sureMetni(toplam(hepsi))} / ${sureMetni(kapasite)}`,
    dersler: dersler.join(', '),
  };
}

const blokMetni = b => `${b.ders} ${sureMetni(b.dakika)}${b.not ? `: ${b.not}` : ''}`;

/** `mail` koleksiyonuna yazılacak belge */
function kocDegerlendirmeEpostasi(v, alici = BILDIRIM_EPOSTA) {
  const o = OGRENCILER[v.ogrenci];
  const s = v.sureler;
  const p = programOzeti(v);
  const kunye = [
    ['Aday', v.isim],
    ['E-posta', v.email],
    ['Öğrenci', `${o.ad} (${o.sinav})`],
    ['Harcanan süre', dakikaya(s.toplam)],
    [
      'Görev süreleri',
      `program ${dakikaya(s.program)}, veli ${dakikaya(s.veli)}, öğrenci ${dakikaya(s.mesaj)}`,
    ],
    ['Haftalık toplam', p.hafta],
    ['Derslere göre', p.dersler],
  ];
  const veliBasligi = `2) Veliye mesaj (${cumleSayisi(v.veliMesaji)} cümle, sınır 5)`;
  const altNot = 'Yanıtla dersen adaya gider.';

  const text = [
    ...kunye.map(([e, d]) => `${e}: ${d}`),
    '\n1) Haftalık program',
    ...p.gunler.map(g => `${g.gun} (${g.sure}): ${g.bloklar.map(blokMetni).join('; ') || 'boş'}`),
    `\n${veliBasligi}`,
    v.veliMesaji,
    '\n3) Öğrenciye cevap',
    v.ogrenciMesaji,
    `\n${altNot}`,
  ].join('\n');

  const hucre = 'padding:6px 12px 6px 0;vertical-align:top;border-top:1px solid #d6e4f5';
  const h3 = baslik =>
    `<h3 style="margin:24px 0 8px;font-size:16px;color:#1f386d">${htmlKacir(baslik)}</h3>`;
  const tablo = satirlar =>
    `<table style="border-collapse:collapse;font-size:14px;width:100%">${satirlar.join('')}</table>`;
  const mesaj = yazi =>
    `<div style="white-space:pre-wrap;background:#f3f7fd;border-radius:8px;padding:12px 14px">${htmlKacir(yazi)}</div>`;
  const html = [
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1e2a3a;max-width:680px">',
    `<h2 style="margin:0 0 12px;color:#1f386d">${htmlKacir(v.isim)}</h2>`,
    tablo(
      kunye.map(
        ([e, d]) =>
          `<tr><td style="${hucre};color:#5b6b7f;width:130px">${htmlKacir(e)}</td><td style="${hucre}">${htmlKacir(d)}</td></tr>`
      )
    ),
    h3('1) Haftalık program'),
    tablo(
      p.gunler.map(
        g =>
          `<tr><td style="${hucre};width:130px"><b>${g.gun}</b><br><span style="color:#5b6b7f;font-size:12px">${g.sure}</span></td>` +
          `<td style="${hucre}">${g.bloklar.map(b => htmlKacir(blokMetni(b))).join('<br>') || '<span style="color:#5b6b7f">boş</span>'}</td></tr>`
      )
    ),
    h3(veliBasligi),
    mesaj(v.veliMesaji),
    h3('3) Öğrenciye cevap'),
    mesaj(v.ogrenciMesaji),
    `<p style="margin-top:20px;font-size:12px;color:#5b6b7f">${altNot}</p></div>`,
  ].join('');

  return {
    to: alici,
    replyTo: v.email,
    message: {
      subject: `Koç değerlendirmesi: ${v.isim} (${o.ad}, ${dakikaya(s.toplam)})`,
      text,
      html,
    },
  };
}

module.exports = {
  KOC_DEGERLENDIRME_TURU,
  kocDegerlendirmeDogrula,
  kocDegerlendirmeEpostasi,
};
