/**
 * veliTemizlik.js — Öğrenci silinince velisinin hesabını düzenler.
 * Velinin başka öğrencisi (kardeş) yoksa veli hesabı da silinir; varsa veli
 * kalan öğrenciye bağlanır. Böylece öğrencisi olmayan veli sistemde kalmaz.
 */

/** Silinen öğrenciye bağlı veli kimliklerini toplar (öğrenci dokümanları + veli tarafındaki bağ) */
async function ogrencininVelileri(db, ogrenciUid, ogrenciVerileri) {
  const veliler = new Set();
  for (const veri of ogrenciVerileri) if (veri?.veliUid) veliler.add(veri.veliUid);
  const snap = await db.collection('kullanicilar')
    .where('rol', '==', 'veli').where('ogrenciUid', '==', ogrenciUid).get();
  snap.docs.forEach(d => veliler.add(d.id));
  return [...veliler];
}

/**
 * @returns {Promise<Array<{veliUid: string, sonuc: 'silindi'|'tasindi'|'yok'}>>}
 */
async function ogrenciVelisiniTemizle({ db, auth, ogrenciUid, ogrenciVerileri = [] }) {
  const sonuclar = [];
  for (const veliUid of await ogrencininVelileri(db, ogrenciUid, ogrenciVerileri)) {
    const veliRef = db.collection('kullanicilar').doc(veliUid);
    const veliSnap = await veliRef.get();
    if (!veliSnap.exists || veliSnap.data().rol !== 'veli') {
      sonuclar.push({ veliUid, sonuc: 'yok' });
      continue;
    }
    const kardesSnap = await db.collection('kullanicilar').where('veliUid', '==', veliUid).get();
    const kardes = kardesSnap.docs.find(d => d.id !== ogrenciUid && d.data().rol === 'ogrenci');
    if (kardes) {
      await veliRef.update({ ogrenciUid: kardes.id, ogrenciIsim: kardes.data().isim || kardes.id });
      sonuclar.push({ veliUid, sonuc: 'tasindi' });
      continue;
    }
    await veliRef.delete();
    try { await auth.deleteUser(veliUid); }
    catch (e) { console.warn('Veli auth silme başarısız:', e.message); }
    sonuclar.push({ veliUid, sonuc: 'silindi' });
  }
  return sonuclar;
}

module.exports = { ogrenciVelisiniTemizle, ogrencininVelileri };
