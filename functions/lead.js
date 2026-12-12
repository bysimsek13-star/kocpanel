/**
 * lead.js — Web sitesinden gelen tanışma talepleri (leads)
 *
 * leadBasvuruBildirim  — leads/{id}/basvurular/{bid} oluşunca info@elsway.com.tr'ye e-posta
 *                        (mail koleksiyonu → "Trigger Email" uzantısı) + admin/finans'a bildirim
 * leadSaklamaTemizligi — gece: gönderilmiş e-posta kuyruğunu (mail, 30 günden eski) siler;
 *                        kaybedilmiş eski lead'leri anonimleştirir
 *                        (anonimleştirme featureFlags/leadSaklama.aktif === true değilse yapılmaz)
 *
 * Lead ve başvuru kayıtlarını web sitesinin sunucusu (Admin SDK) yazar;
 * şema: docs/lead-veri-modeli.md
 */

const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const {
  BILDIRIM_ROLLERI,
  VARSAYILAN_SAKLAMA_AY,
  bildirimAlicilari,
  leadBildirimIcerigi,
  anonimlestirilecekMi,
  anonimYama,
} = require('./leadUtils');
const { leadEpostaVerisi } = require('./leadEposta');

let _db;
function getDb() {
  if (!_db) _db = getFirestore();
  return _db;
}

// Yeni başvuru → info@elsway.com.tr'ye e-posta + aktif admin/finans kullanıcılarına bildirim.
// Dönen sayı: yazılan uygulama içi bildirim sayısı.
async function leadBasvuruBildirimIsle(db, basvuru, params, simdi = new Date()) {
  if (!basvuru) return 0;
  const kulSnap = await db.collection('kullanicilar').where('rol', 'in', BILDIRIM_ROLLERI).get();
  const alicilar = bildirimAlicilari(kulSnap.docs.map(d => ({ id: d.id, ...d.data() })));

  const icerik = leadBildirimIcerigi(basvuru, basvuru.tekrar === true);
  const batch = db.batch();
  batch.set(db.collection('mail').doc(), {
    ...leadEpostaVerisi(basvuru, simdi),
    olusturma: FieldValue.serverTimestamp(),
    meta: { leadId: params.leadId, basvuruId: params.basvuruId },
  });
  alicilar.forEach(a => {
    batch.set(db.collection('bildirimler').doc(), {
      aliciId: a.id,
      aliciRol: a.rol,
      ...icerik,
      gonderen: 'ElsWay Web',
      gonderenId: 'system',
      entityId: params.leadId,
      okundu: false,
      okunmaZamani: null,
      readAt: null,
      olusturma: FieldValue.serverTimestamp(),
      meta: { leadId: params.leadId, basvuruId: params.basvuruId },
    });
  });
  await batch.commit();
  return alicilar.length;
}

const MAIL_SAKLAMA_GUN = 30;

// E-posta kuyruğu belgeleri kişisel veri taşır; gönderildikten 30 gün sonra silinir
async function mailKuyruguTemizle(db, simdi) {
  const sinir = new Date(simdi.getTime() - MAIL_SAKLAMA_GUN * 86400000);
  const snap = await db.collection('mail').where('olusturma', '<', sinir).limit(400).get();
  if (snap.empty) return 0;
  const batch = db.batch();
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}

// Bayrak açıksa kaybedilmiş eski lead'leri anonimleştirir; işlenen sayıyı döner
async function leadSaklamaIsle(db, simdi) {
  const flagSnap = await db.collection('featureFlags').doc('leadSaklama').get();
  const flag = flagSnap.exists ? flagSnap.data() : null;
  if (!flag || flag.aktif !== true) return 0;

  const ay = Number(flag.ay) > 0 ? Number(flag.ay) : VARSAYILAN_SAKLAMA_AY;
  const snap = await db.collection('leads').where('kademe', '==', 'Kaybedildi').get();
  const hedefler = snap.docs.filter(d => anonimlestirilecekMi(d.data(), simdi, ay));

  for (const d of hedefler) {
    const altlar = await Promise.all(
      ['gorusmeler', 'gorevler', 'basvurular'].map(ad => d.ref.collection(ad).get())
    );
    const batch = db.batch();
    altlar.forEach(alt => alt.docs.forEach(x => batch.delete(x.ref)));
    batch.update(d.ref, anonimYama(simdi));
    await batch.commit();
  }
  if (hedefler.length) console.warn(`leadSaklama: ${hedefler.length} lead anonimleştirildi.`);
  return hedefler.length;
}

exports.leadBasvuruBildirimIsle = leadBasvuruBildirimIsle;
exports.leadSaklamaIsle = leadSaklamaIsle;
exports.mailKuyruguTemizle = mailKuyruguTemizle;

exports.leadBasvuruBildirim = onDocumentCreated(
  { document: 'leads/{leadId}/basvurular/{basvuruId}', region: 'europe-west1' },
  event => leadBasvuruBildirimIsle(getDb(), event.data && event.data.data(), event.params)
);

exports.leadSaklamaTemizligi = onSchedule(
  { schedule: '30 4 * * *', timeZone: 'Europe/Istanbul', region: 'europe-west1' },
  async () => {
    const simdi = new Date();
    await mailKuyruguTemizle(getDb(), simdi);
    return leadSaklamaIsle(getDb(), simdi);
  }
);
