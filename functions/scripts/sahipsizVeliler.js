/* eslint-disable no-console -- komut satırı betiği: çıktı Actions günlüğüne yazılır */
/**
 * sahipsizVeliler.js — Öğrencisi silinmiş ama hesabı kalmış velileri bulur.
 * Kullanım: node scripts/sahipsizVeliler.js [--sil]
 *   (bayraksız) yalnızca rapor: liste info@'ya e-postayla gider (depo herkese açık olduğundan
 *   günlüğe yalnızca sayı yazılır); --sil ile ogrenciVelisiniTemizle uygulanır
 *   (kardeşi olan veli kardeşe bağlanır, olmayanın hesabı silinir).
 * Kimlik: GOOGLE_APPLICATION_CREDENTIALS (GitHub Actions'ta google-github-actions/auth).
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { ogrenciVelisiniTemizle } = require('../veliTemizlik');
const { BILDIRIM_EPOSTA, htmlKacir } = require('../leadEposta');

/** Bağlı öğrencisi artık olmayan velileri döndürür: [{ veliUid, ogrenciUid }] */
async function sahipsizVelileriBul(db) {
  const veliSnap = await db.collection('kullanicilar').where('rol', '==', 'veli').get();
  const sahipsizler = [];
  for (const veli of veliSnap.docs) {
    const ogrenciUid = veli.data().ogrenciUid;
    const ogrenci = ogrenciUid ? await db.collection('kullanicilar').doc(ogrenciUid).get() : null;
    if (!ogrenci || !ogrenci.exists) {
      const v = veli.data();
      sahipsizler.push({
        veliUid: veli.id, ogrenciUid: ogrenciUid || '',
        isim: v.isim || '', email: v.email || '', ogrenciIsim: v.ogrenciIsim || '',
      });
    }
  }
  return sahipsizler;
}

/** Rapor e-postası (mail koleksiyonu → Trigger Email uzantısı) */
function raporEpostasi(sahipsizler) {
  const satirlar = sahipsizler.map(
    (v, i) => `${i + 1}. ${v.isim || '(isimsiz)'} — ${v.email || '(e-posta yok)'} — silinmiş öğrenci: ${v.ogrenciIsim || v.ogrenciUid || '?'}`
  );
  const text = sahipsizler.length
    ? `Öğrencisi silinmiş ama hesabı kalan ${sahipsizler.length} veli:\n\n${satirlar.join('\n')}\n\nHenüz hiçbir şey silinmedi.`
    : 'Öğrencisi silinmiş ama hesabı kalan veli yok.';
  const html = `<pre style="font-family:Arial,sans-serif;white-space:pre-wrap">${htmlKacir(text)}</pre>`;
  return {
    to: BILDIRIM_EPOSTA,
    message: { subject: `Sahipsiz veli raporu: ${sahipsizler.length} veli`, text, html },
  };
}

async function calistir({ db, auth, sil }) {
  const sahipsizler = await sahipsizVelileriBul(db);
  console.log(`Öğrencisi olmayan veli sayısı: ${sahipsizler.length}`);
  if (!sil) {
    await db.collection('mail').add(raporEpostasi(sahipsizler));
    console.log(`Liste ${BILDIRIM_EPOSTA} adresine e-postayla gönderildi.`);
    return { sahipsizler, sonuclar: [] };
  }
  const sonuclar = [];
  for (const { veliUid, ogrenciUid } of sahipsizler) {
    const sonuc = await ogrenciVelisiniTemizle({
      db, auth, ogrenciUid: ogrenciUid || `__yok__${veliUid}`, ogrenciVerileri: [{ veliUid }],
    });
    sonuclar.push(...sonuc);
  }
  const say = t => sonuclar.filter(x => x.sonuc === t).length;
  console.log(`Silinen veli: ${say('silindi')}, kardeşe bağlanan veli: ${say('tasindi')}`);
  return { sahipsizler, sonuclar };
}

if (require.main === module) {
  initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'kocpaneli' });
  calistir({ db: getFirestore(), auth: getAuth(), sil: process.argv.includes('--sil') })
    .catch(e => { console.error(e); process.exit(1); });
}

module.exports = { sahipsizVelileriBul, calistir, raporEpostasi };
