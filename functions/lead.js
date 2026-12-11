/**
 * lead.js — Web sitesinden gelen tanışma talepleri (leads)
 *
 * leadBasvuruBildirim  — leads/{id}/basvurular/{bid} oluşunca admin+finans'a bildirim
 * leadSaklamaTemizligi — gece: kaybedilmiş eski lead'leri anonimleştir
 *                        (featureFlags/leadSaklama.aktif === true değilse hiçbir şey yapmaz)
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

let _db;
function getDb() {
  if (!_db) _db = getFirestore();
  return _db;
}

// Yeni başvuru → aktif admin/finans kullanıcılarına bildirim kaydı
async function leadBasvuruBildirimIsle(db, basvuru, params) {
  if (!basvuru) return 0;
  const kulSnap = await db.collection('kullanicilar').where('rol', 'in', BILDIRIM_ROLLERI).get();
  const alicilar = bildirimAlicilari(kulSnap.docs.map(d => ({ id: d.id, ...d.data() })));
  if (!alicilar.length) return 0;

  const icerik = leadBildirimIcerigi(basvuru, basvuru.tekrar === true);
  const batch = db.batch();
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

exports.leadBasvuruBildirim = onDocumentCreated(
  { document: 'leads/{leadId}/basvurular/{basvuruId}', region: 'europe-west1' },
  event => leadBasvuruBildirimIsle(getDb(), event.data && event.data.data(), event.params)
);

exports.leadSaklamaTemizligi = onSchedule(
  { schedule: '30 4 * * *', timeZone: 'Europe/Istanbul', region: 'europe-west1' },
  () => leadSaklamaIsle(getDb(), new Date())
);
