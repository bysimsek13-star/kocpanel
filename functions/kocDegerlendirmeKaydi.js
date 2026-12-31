/**
 * kocDegerlendirmeKaydi.js — Koç adayının kişiye özel kodu ve çalışmasının kaydı
 *
 * Her adaya tek kullanımlık bir kod verilir (elsway.com.tr/koc-degerlendirme?davet=...).
 *   - kocDegerlendirmeKodlari/{kodun özeti}: kodun kendisi hiçbir yerde açık durmaz; adayın adı
 *     kodla şifrelidir (`adSifreli`), yalnızca kod gelince okunur
 *   - kocDegerlendirmeleri/{kodun özeti}: gönderilen çalışma. info@ e-postasının yanında ikinci
 *     kayıttır; e-posta kaybolsa da cevap durur
 * İki koleksiyon da firestore.rules'daki genel kuralla istemcilere kapalıdır; yalnızca sunucu ve
 * proje sahibi (Firebase Console) okur. Sözleşme: docs/lead-veri-modeli.md §9
 */

const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');
const {
  KOC_DEGERLENDIRME_TURU,
  GUNLER,
  bosBolumler,
  kocDegerlendirmeEpostasi,
} = require('./kocDegerlendirme');

const KOC_KODU_TURU = 'koc-degerlendirme-kod';
const KOD_KOLEKSIYONU = 'kocDegerlendirmeKodlari';
const CALISMA_KOLEKSIYONU = 'kocDegerlendirmeleri';
// 20 karakter, 32 harfli alfabe = 100 bit; karışan harfler (I, L, O, U) kullanılmaz
const KOD = /^[0-9A-HJKMNP-TV-Z]{20}$/;

const KOD_HATALARI = {
  gecersiz: 'Bu link geçerli değil. Davet mailindeki linke yeniden dokun.',
  kullanildi: 'Bu linkle bir çalışma daha önce gönderildi.',
};

const ozet = metin => crypto.createHash('sha256').update(metin);

/** Kodu biçimce doğrular → büyük harfli kod ya da '' */
function kodCoz(ham) {
  const kod = typeof ham === 'string' ? ham.trim().toUpperCase() : '';
  return KOD.test(kod) ? kod : '';
}

const kodOzeti = kod => ozet(`elsway-koc-kod:${kod}`).digest('hex');
const kodAnahtari = kod => ozet(`elsway-koc-ad:${kod}`).digest();

/** Ad, sabit uzunluğa doldurulup şifrelenir: uzunluğundan da kim olduğu anlaşılmaz */
function adSifrele(ad, kod) {
  const iv = crypto.randomBytes(12);
  const sifre = crypto.createCipheriv('aes-256-gcm', kodAnahtari(kod), iv);
  const dolu = Buffer.alloc(128);
  dolu.write(ad, 'utf8');
  return Buffer.concat([iv, sifre.update(dolu), sifre.final(), sifre.getAuthTag()]).toString(
    'base64'
  );
}

function adCoz(adSifreli, kod) {
  const ham = Buffer.from(String(adSifreli), 'base64');
  const coz = crypto.createDecipheriv('aes-256-gcm', kodAnahtari(kod), ham.subarray(0, 12));
  coz.setAuthTag(ham.subarray(-16));
  const dolu = Buffer.concat([coz.update(ham.subarray(12, -16)), coz.final()]);
  return dolu.toString('utf8').replace(/\0+$/, '');
}

/** Sayfa açılınca sorulur → 'acik' | 'gecersiz' | 'kullanildi'. Aday adı dönmez. */
async function kodDurumu(db, ham) {
  const kod = kodCoz(ham);
  if (!kod) return 'gecersiz';
  const snap = await db.collection(KOD_KOLEKSIYONU).doc(kodOzeti(kod)).get();
  if (!snap.exists) return 'gecersiz';
  return snap.data().gonderildi ? 'kullanildi' : 'acik';
}

/** Firestore iç içe dizi tutmaz: program gün adıyla yazılır */
function calismaBelgesi(veri, ad, eposta) {
  return {
    ...veri,
    ad,
    program: veri.program.map((etutler, i) => ({ gun: GUNLER[i], etutler })),
    bosBolumler: bosBolumler(veri),
    ozet: eposta.message.text,
    olusturma: FieldValue.serverTimestamp(),
  };
}

/**
 * Çalışmayı, e-postayı ve kodun kullanıldığını tek işlemde yazar: ya hepsi olur ya hiçbiri.
 * Dönüş: 'kaydedildi' | 'gecersiz' | 'kullanildi'
 */
async function calismayiKaydet(db, ham, veri) {
  const kod = kodCoz(ham);
  if (!kod) return 'gecersiz';
  const kimlik = kodOzeti(kod);
  const kodRef = db.collection(KOD_KOLEKSIYONU).doc(kimlik);
  const calismaRef = db.collection(CALISMA_KOLEKSIYONU).doc(kimlik);
  const mailRef = db.collection('mail').doc();

  return db.runTransaction(async tx => {
    const snap = await tx.get(kodRef);
    if (!snap.exists) return 'gecersiz';
    if (snap.data().gonderildi) return 'kullanildi';

    const ad = adCoz(snap.data().adSifreli, kod);
    const eposta = kocDegerlendirmeEpostasi({ ...veri, ad });
    tx.set(calismaRef, calismaBelgesi(veri, ad, eposta));
    tx.set(mailRef, {
      ...eposta,
      olusturma: FieldValue.serverTimestamp(),
      meta: { tur: KOC_DEGERLENDIRME_TURU },
    });
    tx.update(kodRef, { gonderildi: true, gonderimTarihi: FieldValue.serverTimestamp() });
    return 'kaydedildi';
  });
}

module.exports = {
  KOC_KODU_TURU,
  KOD_HATALARI,
  kodCoz,
  kodOzeti,
  adSifrele,
  adCoz,
  kodDurumu,
  calismayiKaydet,
};
