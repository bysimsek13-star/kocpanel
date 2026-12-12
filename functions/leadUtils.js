/**
 * leadUtils.js — Lead bildirimi ve KVKK saklama için saf yardımcılar
 * (Firestore'a dokunmaz; lead.js kullanır, testleri kolay)
 */

const BILDIRIM_ROLLERI = ['admin', 'finans'];
const VARSAYILAN_SAKLAMA_AY = 12;

const SEGMENT_ADI = { yks: 'YKS', lgs: 'LGS', maarif: 'Maarif' };
const PAKET_ADI = { kedi: 'Kedi', aslan: 'Aslan' };

// Bildirim alacak kullanıcılar: aktif admin + finans
function bildirimAlicilari(kullanicilar) {
  return (kullanicilar || []).filter(
    k => k && BILDIRIM_ROLLERI.includes(k.rol) && k.aktif !== false
  );
}

// Push bildirimi kilit ekranında görünebilir → telefon/e-posta YAZILMAZ
function leadBildirimIcerigi(basvuru, tekrar) {
  const isim = (basvuru && (basvuru.veliAdi || basvuru.ogrenciAdi)) || 'Bir veli';
  const parcalar = [SEGMENT_ADI[basvuru && basvuru.segment], PAKET_ADI[basvuru && basvuru.paket]]
    .filter(Boolean)
    .join(' · ');
  const burs = basvuru && basvuru.basvuruTuru === 'burs';
  const baslik = burs
    ? 'Yeni Elsa Bursu başvurusu'
    : tekrar
      ? 'Tekrar tanışma talebi'
      : 'Yeni tanışma talebi';
  return {
    tip: burs ? 'burs_basvurusu' : tekrar ? 'lead_tekrar' : 'yeni_lead',
    baslik,
    mesaj: parcalar ? `${isim} — ${parcalar}` : isim,
    route: '/crm',
  };
}

function tarihe(ts) {
  if (!ts) return null;
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Kaybedilmiş ve `ay` aydır hareketsiz lead anonimleştirilir
function anonimlestirilecekMi(lead, simdi, ay) {
  if (!lead || lead.anonimlestirildi) return false;
  if (lead.kademe !== 'Kaybedildi' && lead.durum !== 'Kaybedildi') return false;
  const son = tarihe(lead.sonAktiviteTarihi) || tarihe(lead.guncellenmeTarihi);
  if (!son) return false;
  const sinir = new Date(simdi);
  sinir.setMonth(sinir.getMonth() - (ay || VARSAYILAN_SAKLAMA_AY));
  return son < sinir;
}

// Kişisel verileri temizleyen güncelleme; istatistik alanları (kaynak, kademe, tarih) kalır
function anonimYama(simdi) {
  return {
    adSoyad: 'Anonim',
    telefon: null,
    email: null,
    ogrenciAdi: null,
    notlar: null,
    sorumlu: null,
    'web.not': null,
    'web.uygunZaman': null,
    anonimlestirildi: true,
    anonimlestirmeTarihi: simdi,
  };
}

module.exports = {
  BILDIRIM_ROLLERI,
  VARSAYILAN_SAKLAMA_AY,
  bildirimAlicilari,
  leadBildirimIcerigi,
  anonimlestirilecekMi,
  anonimYama,
};
