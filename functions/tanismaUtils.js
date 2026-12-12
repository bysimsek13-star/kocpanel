/**
 * tanismaUtils.js — Web formu: CRM lead ve başvuru eşlemesi (saf fonksiyonlar)
 * Doğrulama tanismaDogrula.js'te; geriye uyum için buradan da dışa aktarılır.
 * Şema: docs/lead-veri-modeli.md
 */

const {
  telefonNormalize,
  sinifCoz,
  kaynakBelirle,
  tanismaDogrula,
} = require('./tanismaDogrula');

const MUKERRER_GUN = 30;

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
    basvuruTuru: v.tur || 'tanisma',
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
    ticariIletiOnayi: !!v.ticariIleti,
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
    burs: v.burs || null,
    onaylar: {
      kvkkAydinlatma: true,
      acikRizaIletisim: true,
      veliBeyani: true,
      ticariIleti: !!v.ticariIleti,
      metinSurumu: v.metinSurumu,
    },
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
