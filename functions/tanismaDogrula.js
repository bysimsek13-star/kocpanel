/**
 * tanismaDogrula.js — Web formu gövdesinin doğrulanması (saf fonksiyonlar)
 * Tanışma formu ve Elsa Bursu başvurusu aynı uç noktaya gelir (`tur` alanı).
 * Şema: docs/lead-veri-modeli.md
 */

// Formdaki "Sınıf / Hedef Sınav" → CRM sınıfı, sınav tipi ve segment
const SINIF_ESLESME = {
  '7. Sınıf': { sinif: '7. Sınıf', sinavTipi: 'LGS', segment: 'lgs' },
  '8. Sınıf': { sinif: '8. Sınıf', sinavTipi: 'LGS', segment: 'lgs' },
  '9. Sınıf': { sinif: '9. Sınıf', sinavTipi: 'Maarif', segment: 'maarif' },
  '10. Sınıf': { sinif: '10. Sınıf', sinavTipi: 'Maarif', segment: 'maarif' },
  '11. Sınıf': { sinif: '11. Sınıf', sinavTipi: 'Bilinmiyor', segment: 'yks' },
  '12. Sınıf': { sinif: '12. Sınıf', sinavTipi: 'Bilinmiyor', segment: 'yks' },
  Mezun: { sinif: 'Mezun', sinavTipi: 'Bilinmiyor', segment: 'yks' },
};

const SEGMENTLER = ['yks', 'lgs', 'maarif'];
const PAKETLER = ['kedi', 'aslan'];
const UTM_ALANLARI = ['source', 'medium', 'campaign', 'term', 'content'];
const BURS_GEREKCE_MIN = 30;

function temiz(deger, max) {
  if (deger === null || deger === undefined) return '';
  return String(deger).trim().slice(0, max).replace(/[<>]/g, '');
}

// Türkiye cep telefonu → 05XXXXXXXXX; geçersizse ''
function telefonNormalize(tel) {
  let r = String(tel || '').replace(/\D/g, '');
  if (r.startsWith('90') && r.length === 12) r = r.slice(2);
  if (r.length === 10 && r.startsWith('5')) r = `0${r}`;
  return /^05\d{9}$/.test(r) ? r : '';
}

// "8. Sınıf — LGS" gibi etiketlerden sınıfı çözer
function sinifCoz(deger) {
  const anahtar = temiz(deger, 40).split('—')[0].trim();
  return SINIF_ESLESME[anahtar] || null;
}

// utm_source ve referrer'dan CRM kaynağı
function kaynakBelirle(utmKaynak, referrer) {
  const metin = `${utmKaynak || ''} ${referrer || ''}`.toLowerCase();
  if (metin.includes('armut')) return 'Armut';
  if (/instagram|\big\b/.test(metin)) return 'Instagram';
  return 'Web Sitesi';
}

function onayVerildi(deger) {
  return deger === true || deger === 'on' || deger === 'true';
}

// Elsa Bursu ek alanları; gerekçe zorunlu
function bursAlanlari(g) {
  const gerekce = temiz(g.bursGerekce, 2000);
  if (gerekce.length < BURS_GEREKCE_MIN) {
    return { hata: `Burs başvurusu için kısa bir açıklama yazın (en az ${BURS_GEREKCE_MIN} karakter).` };
  }
  return {
    burs: {
      sehir: temiz(g.bursSehir, 60) || null,
      okul: temiz(g.bursOkul, 120) || null,
      gerekce,
    },
  };
}

/**
 * İstek gövdesini doğrular.
 * Dönüş: { hata } veya { spam: true } veya { veri }
 */
function tanismaDogrula(govde) {
  const g = govde && typeof govde === 'object' ? govde : {};
  if (temiz(g.website, 200)) return { spam: true }; // honeypot dolu → bot

  const tur = g.tur === 'burs' ? 'burs' : 'tanisma';

  const isim = temiz(g.isim, 100);
  if (isim.length < 3) return { hata: 'Ad soyad en az 3 karakter olmalı.' };

  const telefon = telefonNormalize(g.telefon);
  if (!telefon) return { hata: 'Geçerli bir cep telefonu girin (05XX XXX XX XX).' };

  const email = temiz(g.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { hata: 'E-posta adresi geçersiz.' };
  }

  const sinifBilgi = sinifCoz(g.sinif);
  if (!sinifBilgi) return { hata: 'Sınıf / hedef sınav seçin.' };

  const basvuran = g.basvuran === 'Öğrenci' ? 'Öğrenci' : g.basvuran === 'Veli' ? 'Veli' : '';
  if (!basvuran) return { hata: 'Veli mi öğrenci mi olduğunuzu seçin.' };
  // Veli dolduruyorsa öğrenci adı ayrı alandan gelir (yeni site); eski formda yoksa null
  const ogrenciAdi = basvuran === 'Öğrenci' ? isim : temiz(g.ogrenciAdi, 100) || null;

  if (!onayVerildi(g.kvkk) || !onayVerildi(g.acikRiza) || !onayVerildi(g.veliOnayi)) {
    return { hata: 'Lütfen zorunlu onay kutularını işaretleyin.' };
  }

  let burs = null;
  if (tur === 'burs') {
    const b = bursAlanlari(g);
    if (b.hata) return { hata: b.hata };
    burs = b.burs;
  }

  const segment = SEGMENTLER.includes(g.segment) ? g.segment : sinifBilgi.segment;
  const utm = {};
  UTM_ALANLARI.forEach(a => {
    const d = temiz(g[`utm_${a}`], 100);
    if (d) utm[a] = d;
  });

  return {
    veri: {
      tur,
      isim,
      basvuran,
      ogrenciAdi,
      telefon,
      email: email || null,
      ...sinifBilgi,
      segment,
      paket: tur === 'tanisma' && PAKETLER.includes(g.paket) ? g.paket : null,
      uygunZaman: temiz(g.uygunZaman, 100) || null,
      not: temiz(g.mesaj, 1000) || null,
      indirimKodu: temiz(g.kod, 50).toUpperCase() || null,
      utm,
      landingPage: temiz(g.sayfa, 200) || '/',
      referrer: temiz(g.referrer, 200) || null,
      kaynak: kaynakBelirle(utm.source, g.referrer),
      metinSurumu: temiz(g.metinSurumu, 50) || 'eski-site-2026-12',
      // Ticari elektronik ileti (İYS) onayı isteğe bağlıdır
      ticariIleti: onayVerildi(g.iys),
      burs,
    },
  };
}

module.exports = {
  SINIF_ESLESME,
  BURS_GEREKCE_MIN,
  temiz,
  telefonNormalize,
  sinifCoz,
  kaynakBelirle,
  onayVerildi,
  tanismaDogrula,
};
