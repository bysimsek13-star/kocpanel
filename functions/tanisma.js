/**
 * tanisma.js — Web sitesi tanışma formu uç noktası
 *
 * tanismaFormu (HTTP POST, JSON) — elsway.com.tr formundan gelen talebi CRM'e yazar:
 *   - honeypot + IP başına hız sınırı + alan doğrulaması + zorunlu onaylar
 *   - App Check: yeni siteden (elsway.com.tr) gelen istekte geçerli jeton zorunlu;
 *     eski site (elsway.web.app) jeton göndermez, onda yalnızca kaydedilir
 *   - tur: 'tanisma' (varsayılan) veya 'burs' (Elsa Bursu başvurusu)
 *   - tur: 'koc-degerlendirme' → koç adayının çalışması; lead açılmaz, info@'ya e-posta olur ve
 *     ayrıca saklanır; 'koc-degerlendirme-kod' → adayın linkindeki kod kullanılabilir mi
 *   - aynı telefonla son 30 günde lead varsa ona eklenir, yoksa yeni lead açılır
 *   - her gönderim leads/{id}/basvurular altına yazılır → leadBasvuruBildirim tetiklenir
 * Şema: docs/lead-veri-modeli.md
 */

const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAppCheck } = require('firebase-admin/app-check');
const { rateLimitKontrol } = require('./helpers');
const {
  tanismaDogrula,
  mukerrerLeadSec,
  webOzeti,
  yeniLeadVerisi,
  basvuruVerisi,
} = require('./tanismaUtils');
const { KOC_DEGERLENDIRME_TURU, kocDegerlendirmeDogrula } = require('./kocDegerlendirme');
const {
  KOC_KODU_TURU,
  KOD_HATALARI,
  kodDurumu,
  calismayiKaydet,
} = require('./kocDegerlendirmeKaydi');

const IZINLI_KAYNAKLAR = [
  'https://elsway.com.tr',
  'https://www.elsway.com.tr',
  'https://elsway.web.app',
  'https://elsway.firebaseapp.com',
  // App Hosting önizleme adresi (backend: elsway-web, bölge: europe-west4)
  'https://elsway-web--kocpaneli.europe-west4.hosted.app',
];
// Bu kaynaklardan gelen isteklerde App Check jetonu zorunlu (yeni site)
const APP_CHECK_ZORUNLU_KAYNAKLAR = [
  'https://elsway.com.tr',
  'https://www.elsway.com.tr',
  'https://elsway-web--kocpaneli.europe-west4.hosted.app',
];
const SAATLIK_LIMIT = 5;
// Kod sorgusu her sayfa açılışında yapılır; yurt ve kampüs ağında aynı IP paylaşılabilir
const SAATLIK_KOD_LIMITI = 60;

const varsayilanDogrula = jeton => getAppCheck().verifyToken(jeton);

let _db;
function getDb() {
  if (!_db) _db = getFirestore();
  return _db;
}

// IP adresi saklanmaz; yalnızca hız sınırı anahtarı için tek yönlü özet
function ipOzeti(req) {
  const ham = (req.headers && req.headers['x-forwarded-for']) || req.ip || '';
  const ip = String(ham).split(',')[0].trim() || 'bilinmiyor';
  const tuz = process.env.RATE_LIMIT_SALT || 'elsway-tanisma';
  return crypto.createHash('sha256').update(`${tuz}:${ip}`).digest('hex').slice(0, 32);
}

/**
 * App Check jetonunu doğrular → 'gecerli' | 'gecersiz' | 'yok'
 * dogrula: (jeton) => Promise (testte enjekte edilir)
 */
async function appCheckDurumu(req, dogrula) {
  const jeton = req.headers && req.headers['x-firebase-appcheck'];
  if (!jeton) return 'yok';
  try {
    await dogrula(String(jeton));
    return 'gecerli';
  } catch {
    return 'gecersiz';
  }
}

function appCheckZorunlu(req) {
  const kaynak = (req.headers && req.headers.origin) || '';
  return APP_CHECK_ZORUNLU_KAYNAKLAR.includes(kaynak);
}

async function limitAsildi(db, req, eylem, sinir = SAATLIK_LIMIT) {
  try {
    await rateLimitKontrol(ipOzeti(req), eylem, sinir, 3600, db);
    return false;
  } catch (e) {
    if (e.message === 'RATE_LIMIT_ASILDI') return true;
    throw e;
  }
}

const LIMIT_YANITI = {
  durum: 429,
  govde: { hata: 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.' },
};

async function kocDegerlendirmeIsle(db, req) {
  const sonuc = kocDegerlendirmeDogrula(req.body);
  if (sonuc.spam) return { durum: 200, govde: { ok: true } };
  if (sonuc.hata) return { durum: 400, govde: { hata: sonuc.hata } };
  if (await limitAsildi(db, req, 'koc-degerlendirme')) return LIMIT_YANITI;

  const kayit = await calismayiKaydet(db, req.body.kod, sonuc.veri);
  if (kayit === 'kaydedildi') return { durum: 200, govde: { ok: true } };
  return {
    durum: kayit === 'kullanildi' ? 409 : 403,
    govde: { hata: KOD_HATALARI[kayit], kod: kayit },
  };
}

async function kocKoduIsle(db, req) {
  if (await limitAsildi(db, req, 'koc-degerlendirme-kod', SAATLIK_KOD_LIMITI)) return LIMIT_YANITI;
  return { durum: 200, govde: { kod: await kodDurumu(db, req.body.kod) } };
}

/**
 * Asıl iş mantığı — db ve zaman dışarıdan verilir (test edilebilir).
 * Dönüş: { durum: HTTP kodu, govde: JSON }
 */
async function tanismaFormuIsle(db, req, simdi = new Date(), dogrula = varsayilanDogrula) {
  if (req.method !== 'POST') return { durum: 405, govde: { hata: 'Yalnızca POST.' } };

  const appCheck = await appCheckDurumu(req, dogrula);
  if (appCheck !== 'gecerli' && appCheckZorunlu(req)) {
    return {
      durum: 401,
      govde: { hata: 'Doğrulama başarısız. Sayfayı yenileyip tekrar deneyin.' },
    };
  }

  if (req.body && req.body.tur === KOC_DEGERLENDIRME_TURU) return kocDegerlendirmeIsle(db, req);
  if (req.body && req.body.tur === KOC_KODU_TURU) return kocKoduIsle(db, req);

  const sonuc = tanismaDogrula(req.body);
  // Bot'a başarı görünümü ver, hiçbir şey yazma
  if (sonuc.spam) return { durum: 200, govde: { ok: true } };
  if (sonuc.hata) return { durum: 400, govde: { hata: sonuc.hata } };

  if (await limitAsildi(db, req, 'tanisma')) return LIMIT_YANITI;

  const v = sonuc.veri;
  const ts = FieldValue.serverTimestamp();
  const mevcutSnap = await db.collection('leads').where('telefon', '==', v.telefon).get();
  const mevcut = mukerrerLeadSec(
    mevcutSnap.docs.map(d => ({ id: d.id, ...d.data() })),
    simdi
  );

  const batch = db.batch();
  let leadRef;
  if (mevcut) {
    leadRef = db.collection('leads').doc(mevcut.id);
    const sayi = ((mevcut.web && mevcut.web.basvuruSayisi) || 1) + 1;
    const guncelleme = {
      web: webOzeti(v, sayi),
      guncellenmeTarihi: ts,
      sonAktiviteTarihi: ts,
    };
    if (mevcut.kademe === 'Kaybedildi') guncelleme.kademe = 'Yeni Talep';
    if (v.ogrenciAdi && !mevcut.ogrenciAdi) guncelleme.ogrenciAdi = v.ogrenciAdi;
    batch.update(leadRef, guncelleme);
  } else {
    leadRef = db.collection('leads').doc();
    batch.set(leadRef, {
      ...yeniLeadVerisi(v),
      olusturmaTarihi: ts,
      guncellenmeTarihi: ts,
      sonAktiviteTarihi: ts,
    });
  }
  batch.set(leadRef.collection('basvurular').doc(), {
    ...basvuruVerisi(v, !!mevcut),
    appCheck,
    olusturma: ts,
    onayZamani: ts,
  });
  await batch.commit();

  return { durum: 200, govde: { ok: true } };
}

exports.tanismaFormuIsle = tanismaFormuIsle;
exports.appCheckDurumu = appCheckDurumu;

exports.tanismaFormu = onRequest(
  { region: 'europe-west1', cors: IZINLI_KAYNAKLAR, maxInstances: 5 },
  async (req, res) => {
    try {
      const { durum, govde } = await tanismaFormuIsle(getDb(), req);
      res.status(durum).json(govde);
    } catch (e) {
      console.error('tanismaFormu hatası:', e.message);
      res
        .status(500)
        .json({ hata: 'Talebiniz kaydedilemedi. Lütfen info@elsway.com.tr adresine yazın.' });
    }
  }
);
