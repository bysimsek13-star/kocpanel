/**
 * tanisma.js — Web sitesi tanışma formu uç noktası
 *
 * tanismaFormu (HTTP POST, JSON) — elsway.com.tr formundan gelen talebi CRM'e yazar:
 *   - honeypot + IP başına hız sınırı + alan doğrulaması + zorunlu onaylar
 *   - aynı telefonla son 30 günde lead varsa ona eklenir, yoksa yeni lead açılır
 *   - her gönderim leads/{id}/basvurular altına yazılır → leadBasvuruBildirim tetiklenir
 * Şema: docs/lead-veri-modeli.md
 */

const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { rateLimitKontrol } = require('./helpers');
const {
  tanismaDogrula,
  mukerrerLeadSec,
  webOzeti,
  yeniLeadVerisi,
  basvuruVerisi,
} = require('./tanismaUtils');

const IZINLI_KAYNAKLAR = [
  'https://elsway.com.tr',
  'https://www.elsway.com.tr',
  'https://elsway.web.app',
  'https://elsway.firebaseapp.com',
];
const SAATLIK_LIMIT = 5;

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
 * Asıl iş mantığı — db ve zaman dışarıdan verilir (test edilebilir).
 * Dönüş: { durum: HTTP kodu, govde: JSON }
 */
async function tanismaFormuIsle(db, req, simdi = new Date()) {
  if (req.method !== 'POST') return { durum: 405, govde: { hata: 'Yalnızca POST.' } };

  const sonuc = tanismaDogrula(req.body);
  // Bot'a başarı görünümü ver, hiçbir şey yazma
  if (sonuc.spam) return { durum: 200, govde: { ok: true } };
  if (sonuc.hata) return { durum: 400, govde: { hata: sonuc.hata } };

  try {
    await rateLimitKontrol(ipOzeti(req), 'tanisma', SAATLIK_LIMIT, 3600, db);
  } catch (e) {
    if (e.message === 'RATE_LIMIT_ASILDI') {
      return { durum: 429, govde: { hata: 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.' } };
    }
    throw e;
  }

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
    olusturma: ts,
    onayZamani: ts,
  });
  await batch.commit();

  return { durum: 200, govde: { ok: true } };
}

exports.tanismaFormuIsle = tanismaFormuIsle;

exports.tanismaFormu = onRequest(
  { region: 'europe-west1', cors: IZINLI_KAYNAKLAR, maxInstances: 5 },
  async (req, res) => {
    try {
      const { durum, govde } = await tanismaFormuIsle(getDb(), req);
      res.status(durum).json(govde);
    } catch (e) {
      console.error('tanismaFormu hatası:', e.message);
      res.status(500).json({ hata: 'Talebiniz kaydedilemedi. Lütfen info@elsway.com.tr adresine yazın.' });
    }
  }
);
