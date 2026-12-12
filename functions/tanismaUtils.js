/**
 * tanismaUtils.js — Web tanışma formu: doğrulama ve CRM lead eşlemesi (saf fonksiyonlar)
 * Şema: docs/lead-veri-modeli.md
 */

const MUKERRER_GUN = 30;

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

/**
 * İstek gövdesini doğrular.
 * Dönüş: { hata } veya { spam: true } veya { veri }
 */
function tanismaDogrula(govde) {
  const g = govde && typeof govde === 'object' ? govde : {};
  if (temiz(g.website, 200)) return { spam: true }; // honeypot dolu → bot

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

  const segment = SEGMENTLER.includes(g.segment) ? g.segment : sinifBilgi.segment;
  const utm = {};
  UTM_ALANLARI.forEach(a => {
    const d = temiz(g[`utm_${a}`], 100);
    if (d) utm[a] = d;
  });

  return {
    veri: {
      isim,
      basvuran,
      ogrenciAdi,
      telefon,
      email: email || null,
      ...sinifBilgi,
      segment,
      paket: PAKETLER.includes(g.paket) ? g.paket : null,
      uygunZaman: temiz(g.uygunZaman, 100) || null,
      not: temiz(g.mesaj, 1000) || null,
      indirimKodu: temiz(g.kod, 50).toUpperCase() || null,
      utm,
      landingPage: temiz(g.sayfa, 200) || '/',
      referrer: temiz(g.referrer, 200) || null,
      kaynak: kaynakBelirle(utm.source, g.referrer),
      metinSurumu: temiz(g.metinSurumu, 50) || 'eski-site-2026-12',
    },
  };
}

function tarihe(ts) {
  if (!ts) return null;
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Aynı telefonla son 30 günde açılmış, anonimleştirilmemiş en yeni lead (yoksa null)
function mukerrerLeadSec(leadler, simdi) {
  const sinir = new Date(simdi.getTime() - MUKERRER_GUN * 86400000);
  return (
    (leadler || [])
      .filter(l => !l.anonimlestirildi)
      .map(l => ({ ...l, _t: tarihe(l.olusturmaTarihi) }))
      .filter(l => l._t && l._t >= sinir)
      .sort((a, b) => b._t - a._t)[0] || null
  );
}

// Lead kökündeki `web` özeti
function webOzeti(v, basvuruSayisi) {
  return {
    segment: v.segment,
    paket: v.paket,
    uygunZaman: v.uygunZaman,
    not: v.not,
    indirimKodu: v.indirimKodu,
    utm: v.utm,
    landingPage: v.landingPage,
    referrer: v.referrer,
    basvuruSayisi,
  };
}

function webOzetiSayisiz(v) {
  const { basvuruSayisi: _yok, ...geri } = webOzeti(v, 0);
  return geri;
}

// Yeni lead kök dokümanı (zaman alanları çağıran tarafından eklenir)
function yeniLeadVerisi(v) {
  return {
    adSoyad: v.isim,
    telefon: v.telefon,
    email: v.email,
    basvuran: v.basvuran,
    ogrenciAdi: v.ogrenciAdi,
    sinif: v.sinif,
    sinavTipi: v.sinavTipi,
    kaynak: v.kaynak,
    kanal: 'web',
    kademe: 'Yeni Talep',
    durum: 'Aktif',
    sorumlu: '',
    notlar: '',
    ogrenciyeDonusturuldu: false,
    web: webOzeti(v, 1),
  };
}

// basvurular alt koleksiyon dokümanı (bildirimi tetikler)
function basvuruVerisi(v, tekrar) {
  return {
    veliAdi: v.basvuran === 'Veli' ? v.isim : null,
    ogrenciAdi: v.ogrenciAdi,
    basvuran: v.basvuran,
    telefon: v.telefon,
    email: v.email,
    sinif: v.sinif,
    ...webOzetiSayisiz(v),
    tekrar,
    onaylar: { kvkkAydinlatma: true, acikRizaIletisim: true, veliBeyani: true, metinSurumu: v.metinSurumu },
  };
}

module.exports = {
  MUKERRER_GUN,
  telefonNormalize,
  sinifCoz,
  kaynakBelirle,
  tanismaDogrula,
  mukerrerLeadSec,
  webOzeti,
  yeniLeadVerisi,
  basvuruVerisi,
};
