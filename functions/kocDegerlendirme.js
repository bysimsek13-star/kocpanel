/**
 * kocDegerlendirme.js — Koç adayının ikinci aşama çalışması (saf fonksiyonlar)
 *
 * elsway.com.tr/koc-degerlendirme sayfası tanismaFormu uç noktasına
 * `tur: 'koc-degerlendirme'` ile gönderir. Lead açılmaz: çalışma info@ adresine e-posta
 * olur ve ayrıca saklanır (kocDegerlendirmeKaydi.js).
 * E-postada bölümler ve satırlar hep aynı sıradadır, adaylar yan yana okunabilsin.
 * Sözleşme: docs/lead-veri-modeli.md §9
 */

const { BILDIRIM_EPOSTA, htmlKacir } = require('./leadEposta');

const KOC_DEGERLENDIRME_TURU = 'koc-degerlendirme';
// Vakaların ve ders listelerinin aslı: elsway-web content/ornekOgrenciler.ts (kurgu kişiler).
// `veli` ve `mesaj`: her turda gelen mesajın özeti; e-postada cevabın üstünde durur.
const OGRENCILER = {
  deniz: {
    ad: 'Deniz',
    sinav: 'YKS',
    haftaIci: 180,
    haftaSonu: 360,
    dersler: [
      'Türkçe',
      'Temel Matematik',
      'Geometri',
      'Fizik',
      'Kimya',
      'Biyoloji',
      'Tarih',
      'Coğrafya',
      'Felsefe',
      'Din Kültürü',
      'AYT Matematik',
      'AYT Fizik',
      'AYT Kimya',
      'AYT Biyoloji',
    ],
    veli: ['Netleri neden düşüyor?', 'Annesi beş saat istiyor, babası telefonu almak istiyor'],
    mesaj: ['“yetişmiyor zaten”', 'Akşam telefona dalıyor', 'Matematikte zorlanıyor, “yetişir mi”'],
  },
  ela: {
    ad: 'Ela',
    sinav: 'LGS',
    haftaIci: 120,
    haftaSonu: 240,
    dersler: [
      'Türkçe',
      'Matematik',
      'Fen Bilimleri',
      'T.C. İnkılap Tarihi ve Atatürkçülük',
      'Din Kültürü ve Ahlak Bilgisi',
      'İngilizce',
    ],
    veli: ['Netleri neden düşüyor?', 'Babası ablasını örnek veriyor, “ne yapayım” diyor'],
    mesaj: [
      '“yetişmiyor zaten”',
      'Yorgun, babası odaya girince hevesi kaçıyor',
      'Uzun sorulardan sıkılıyor, “ablam gibi olamıcam”',
    ],
  },
};
// Paneldeki etüt tipleri (src/constants/slotTipleri.js)
const TIPLER = {
  konu: 'Konu Çalışma',
  soru: 'Soru Çözümü',
  video: 'Video İzleme',
  tekrar: 'Tekrar',
  deneme: 'Deneme',
  ozet: 'Özet Çıkar',
  diger: 'Diğer',
};
const GUNLER = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const GUNLUK_SLOT_SINIRI = 10;
const MESAJ_SINIRI = 1000;
const BOS = 'Boş bırakıldı';
const SAAT = /^([01]\d|2[0-3]):[0-5]\d$/;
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

const saat = deger => (SAAT.test(deger) ? String(deger) : '');

function slotDakikasi({ baslangic, bitis }) {
  if (!baslangic || !bitis) return 0;
  const dakika = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return Math.max(0, dakika(bitis) - dakika(baslangic));
}

function programCoz(ham, dersler) {
  if (!Array.isArray(ham) || ham.length !== GUNLER.length) return null;
  const program = ham.map(gun =>
    (Array.isArray(gun) ? gun : [])
      .slice(0, GUNLUK_SLOT_SINIRI)
      .filter(s => s && typeof s.tip === 'string' && Object.hasOwn(TIPLER, s.tip))
      .map(s => ({
        tip: s.tip,
        baslangic: saat(s.baslangic),
        bitis: saat(s.bitis),
        ders: dersler.includes(s.ders) ? s.ders : '',
        icerik: tekSatir(s.icerik, 160),
      }))
  );
  return program;
}

// Aday boş gönderebilir: cevaplanmayan tur '' olur, fazlası atılır
function cevaplarCoz(ham, turSayisi) {
  if (!Array.isArray(ham)) return null;
  return Array.from({ length: turSayisi }, (_, i) => metin(ham[i], MESAJ_SINIRI));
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
  const o = OGRENCILER[g.ogrenci];
  const program = programCoz(g.program, o.dersler);
  if (!program) return { hata: 'Program okunamadı. Sayfayı yenileyip tekrar dene.' };
  const veliMesajlari = cevaplarCoz(g.veliMesajlari, o.veli.length);
  if (!veliMesajlari) return { hata: 'Veli yazışması okunamadı. Sayfayı yenileyip tekrar dene.' };
  const ogrenciMesajlari = cevaplarCoz(g.ogrenciMesajlari, o.mesaj.length);
  if (!ogrenciMesajlari)
    return { hata: 'Öğrenci yazışması okunamadı. Sayfayı yenileyip tekrar dene.' };

  const s = g.sureler && typeof g.sureler === 'object' ? g.sureler : {};
  return {
    veri: {
      isim,
      email,
      ogrenci: g.ogrenci,
      program,
      veliMesajlari,
      ogrenciMesajlari,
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

const ayniAd = (a, b) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
const dakikaya = sn => (sn > 0 && sn < 60 ? "1 dk'dan az" : `${Math.round(sn / 60)} dk`);
const toplam = slotlar => slotlar.reduce((t, s) => t + slotDakikasi(s), 0);

function cumleSayisi(yazi) {
  return yazi.split(/[.!?…]+(?=\s|$)|\n+/).filter(p => /[\p{L}\p{N}]/u.test(p)).length;
}

// [['Türkçe', slotlar], …] → "Türkçe 1 sa, Fizik 45 dk"; süresi olmayan grup yazılmaz
function grupMetni(gruplar) {
  const dolu = gruplar.map(([ad, slotlar]) => [ad, toplam(slotlar)]).filter(([, dk]) => dk > 0);
  return dolu.map(([ad, dk]) => `${ad} ${sureMetni(dk)}`).join(', ') || 'süre yazılmamış';
}

/** Adayın boş bıraktığı bölümler: ['Haftalık program', 'Veliyle yazışma (2 cevaptan 1 tanesi)'] */
function bosBolumler(v) {
  const yazisma = (ad, cevaplar) => {
    const bos = cevaplar.filter(c => !c).length;
    if (!bos) return [];
    return [bos === cevaplar.length ? ad : `${ad} (${cevaplar.length} cevaptan ${bos} tanesi)`];
  };
  return [
    ...(v.program.some(gun => gun.length > 0) ? [] : ['Haftalık program']),
    ...yazisma('Veliyle yazışma', v.veliMesajlari),
    ...yazisma('Öğrenciyle yazışma', v.ogrenciMesajlari),
  ];
}

function programOzeti(v) {
  const o = OGRENCILER[v.ogrenci];
  const gunler = v.program.map((slotlar, i) => ({
    gun: GUNLER[i],
    slotlar,
    sure: `${sureMetni(toplam(slotlar))} / ${sureMetni(i >= 5 ? o.haftaSonu : o.haftaIci)}`,
  }));
  const hepsi = v.program.flat();
  const saatsiz = hepsi.filter(s => slotDakikasi(s) === 0).length;
  const kapasite = o.haftaIci * 5 + o.haftaSonu * 2;
  if (hepsi.length === 0) return { bos: true, hafta: BOS, etut: '0', dersler: BOS, turler: BOS };
  return {
    gunler,
    hafta: `${sureMetni(toplam(hepsi))} / ${sureMetni(kapasite)}`,
    etut: `${hepsi.length}${saatsiz ? ` (${saatsiz} tanesi saatsiz)` : ''}`,
    dersler: grupMetni(
      [...o.dersler, ''].map(d => [d || 'Ders seçilmemiş', hepsi.filter(s => s.ders === d)])
    ),
    turler: grupMetni(Object.keys(TIPLER).map(t => [TIPLER[t], hepsi.filter(s => s.tip === t)])),
  };
}

function slotMetni(s) {
  const saatler = [s.baslangic, s.bitis].filter(Boolean).join('-');
  return [saatler, s.ders, TIPLER[s.tip], s.icerik].filter(Boolean).join(', ');
}

/** `mail` koleksiyonuna yazılacak belge; `v.ad` adayın kodundan gelen adıdır, formdaki değil */
function kocDegerlendirmeEpostasi(v, alici = BILDIRIM_EPOSTA) {
  const o = OGRENCILER[v.ogrenci];
  const s = v.sureler;
  const p = programOzeti(v);
  const bos = bosBolumler(v);
  const kunye = [
    ['Aday', v.ad],
    ...(ayniAd(v.isim, v.ad) ? [] : [['Forma yazdığı ad', v.isim]]),
    ['E-posta', v.email],
    ['Öğrenci', `${o.ad} (${o.sinav})`],
    ...(bos.length ? [['Boş bırakılan', bos.join(', ')]] : []),
    ['Harcanan süre', dakikaya(s.toplam)],
    [
      'Görev süreleri',
      `program ${dakikaya(s.program)}, veli ${dakikaya(s.veli)}, öğrenci ${dakikaya(s.mesaj)}`,
    ],
    ['Haftalık toplam', p.hafta],
    ['Etüt sayısı', p.etut],
    ['Derslere göre', p.dersler],
    ['Türlere göre', p.turler],
  ];
  const veliTurlari = v.veliMesajlari.map((cevap, i) => ({
    gelen: cevap ? `${o.veli[i]} (cevap ${cumleSayisi(cevap)} cümle, sınır 5)` : o.veli[i],
    cevap,
  }));
  const ogrenciTurlari = v.ogrenciMesajlari.map((cevap, i) => ({ gelen: o.mesaj[i], cevap }));
  const altNot = 'Yanıtla dersen adaya gider.';

  const text = [
    ...kunye.map(([e, d]) => `${e}: ${d}`),
    '\n1) Haftalık program',
    ...(p.bos
      ? [BOS]
      : p.gunler.map(g => `${g.gun} (${g.sure}): ${g.slotlar.map(slotMetni).join('; ') || 'boş'}`)),
    '\n2) Veliyle yazışma',
    ...veliTurlari.flatMap(({ gelen, cevap }) => [`> ${gelen}`, cevap || BOS]),
    '\n3) Öğrenciyle yazışma',
    ...ogrenciTurlari.flatMap(({ gelen, cevap }) => [`> ${gelen}`, cevap || BOS]),
    `\n${altNot}`,
  ].join('\n');

  const hucre = 'padding:6px 12px 6px 0;vertical-align:top;border-top:1px solid #d6e4f5';
  const h3 = baslik =>
    `<h3 style="margin:24px 0 8px;font-size:16px;color:#1f386d">${htmlKacir(baslik)}</h3>`;
  const tablo = satirlar =>
    `<table style="border-collapse:collapse;font-size:14px;width:100%">${satirlar.join('')}</table>`;
  const bosHtml = `<p style="margin:0;color:#5b6b7f;font-style:italic">${BOS}</p>`;
  const yazisma = turlar =>
    turlar
      .map(
        ({ gelen, cevap }) =>
          `<p style="margin:12px 0 4px;font-size:13px;color:#5b6b7f">${htmlKacir(gelen)}</p>` +
          (cevap
            ? `<div style="white-space:pre-wrap;background:#f3f7fd;border-radius:8px;padding:12px 14px">${htmlKacir(cevap)}</div>`
            : bosHtml)
      )
      .join('');
  const html = [
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1e2a3a;max-width:680px">',
    `<h2 style="margin:0 0 12px;color:#1f386d">${htmlKacir(v.ad)}</h2>`,
    tablo(
      kunye.map(
        ([e, d]) =>
          `<tr><td style="${hucre};color:#5b6b7f;width:130px">${htmlKacir(e)}</td><td style="${hucre}">${htmlKacir(d)}</td></tr>`
      )
    ),
    h3('1) Haftalık program'),
    p.bos
      ? bosHtml
      : tablo(
          p.gunler.map(
            g =>
              `<tr><td style="${hucre};width:130px"><b>${g.gun}</b><br><span style="color:#5b6b7f;font-size:12px">${g.sure}</span></td>` +
              `<td style="${hucre}">${g.slotlar.map(s => htmlKacir(slotMetni(s))).join('<br>') || '<span style="color:#5b6b7f">boş</span>'}</td></tr>`
          )
        ),
    h3('2) Veliyle yazışma'),
    yazisma(veliTurlari),
    h3('3) Öğrenciyle yazışma'),
    yazisma(ogrenciTurlari),
    `<p style="margin-top:20px;font-size:12px;color:#5b6b7f">${altNot}</p></div>`,
  ].join('');

  return {
    to: alici,
    replyTo: v.email,
    message: {
      subject: `Koç değerlendirmesi: ${v.ad} (${o.ad}, ${dakikaya(s.toplam)})`,
      text,
      html,
    },
  };
}

module.exports = {
  KOC_DEGERLENDIRME_TURU,
  GUNLER,
  kocDegerlendirmeDogrula,
  kocDegerlendirmeEpostasi,
  bosBolumler,
};
