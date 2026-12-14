/**
 * veliTemizlik.test.js — öğrenci silinince velinin hesabı (regresyon: veli sistemde kalıyordu)
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { ogrenciVelisiniTemizle } = require('../veliTemizlik.js');
const { sahipsizVelileriBul, calistir, raporEpostasi } = require('../scripts/sahipsizVeliler.js');

/** Bellek içi, yalnızca kullanicilar koleksiyonunu taklit eden sahte Firestore */
function sahteDb(kullanicilar) {
  const veri = { ...kullanicilar };
  const belgeler = filtre =>
    Object.entries(veri)
      .filter(([, v]) => filtre.every(([alan, deger]) => v[alan] === deger))
      .map(([id, v]) => ({ id, data: () => v }));
  const sorgu = filtre => ({
    where: (alan, _op, deger) => sorgu([...filtre, [alan, deger]]),
    get: async () => ({ docs: belgeler(filtre) }),
  });
  const postalar = [];
  return {
    veri,
    postalar,
    collection: () => ({
      add: async belge => { postalar.push(belge); },
      ...sorgu([]),
      doc: id => ({
        get: async () => ({ exists: id in veri, data: () => veri[id] }),
        update: async alanlar => { veri[id] = { ...veri[id], ...alanlar }; },
        delete: async () => { delete veri[id]; },
      }),
    }),
  };
}

const sahteAuth = () => ({ deleteUser: vi.fn(async () => {}) });

describe('ogrenciVelisiniTemizle', () => {
  it('tek öğrencisi silinen velinin hesabı ve girişi silinir', async () => {
    const db = sahteDb({
      o1: { rol: 'ogrenci', isim: 'Ayşe', veliUid: 'v1' },
      v1: { rol: 'veli', ogrenciUid: 'o1' },
    });
    const auth = sahteAuth();
    const sonuc = await ogrenciVelisiniTemizle({ db, auth, ogrenciUid: 'o1', ogrenciVerileri: [db.veri.o1] });
    expect(sonuc).toEqual([{ veliUid: 'v1', sonuc: 'silindi' }]);
    expect(db.veri.v1).toBeUndefined();
    expect(auth.deleteUser).toHaveBeenCalledWith('v1');
  });

  it('velinin başka öğrencisi (kardeş) varsa veli silinmez, kardeşe bağlanır', async () => {
    const db = sahteDb({
      o1: { rol: 'ogrenci', isim: 'Ayşe', veliUid: 'v1' },
      o2: { rol: 'ogrenci', isim: 'Ali', veliUid: 'v1' },
      v1: { rol: 'veli', ogrenciUid: 'o1', ogrenciIsim: 'Ayşe' },
    });
    const auth = sahteAuth();
    const sonuc = await ogrenciVelisiniTemizle({ db, auth, ogrenciUid: 'o1', ogrenciVerileri: [db.veri.o1] });
    expect(sonuc).toEqual([{ veliUid: 'v1', sonuc: 'tasindi' }]);
    expect(db.veri.v1).toMatchObject({ ogrenciUid: 'o2', ogrenciIsim: 'Ali' });
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it('öğrenci dokümanında veliUid yoksa veli tarafındaki bağdan bulunur', async () => {
    const db = sahteDb({ v1: { rol: 'veli', ogrenciUid: 'o1' } });
    const sonuc = await ogrenciVelisiniTemizle({ db, auth: sahteAuth(), ogrenciUid: 'o1' });
    expect(sonuc).toEqual([{ veliUid: 'v1', sonuc: 'silindi' }]);
  });

  it('veliUid veli olmayan bir hesabı gösteriyorsa o hesaba dokunulmaz', async () => {
    const db = sahteDb({ k1: { rol: 'koc' } });
    const auth = sahteAuth();
    const sonuc = await ogrenciVelisiniTemizle({ db, auth, ogrenciUid: 'o1', ogrenciVerileri: [{ veliUid: 'k1' }] });
    expect(sonuc).toEqual([{ veliUid: 'k1', sonuc: 'yok' }]);
    expect(db.veri.k1).toBeDefined();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it('velisi olmayan öğrencide hiçbir şey yapılmaz', async () => {
    const db = sahteDb({});
    expect(await ogrenciVelisiniTemizle({ db, auth: sahteAuth(), ogrenciUid: 'o1' })).toEqual([]);
  });
});

describe('sahipsizVeliler betiği', () => {
  const kur = () => sahteDb({
    o2: { rol: 'ogrenci', isim: 'Ali', veliUid: 'v2' },
    v1: { rol: 'veli', ogrenciUid: 'silinmis', isim: 'Veli Bir', email: 'v1@ornek.com', ogrenciIsim: 'Eski' },
    v2: { rol: 'veli', ogrenciUid: 'o2' },
  });

  it('öğrencisi silinmiş veliyi bulur, öğrencisi olanı bulmaz', async () => {
    const db = kur();
    expect(await sahipsizVelileriBul(db)).toEqual([
      { veliUid: 'v1', ogrenciUid: 'silinmis', isim: 'Veli Bir', email: 'v1@ornek.com', ogrenciIsim: 'Eski' },
    ]);
  });

  it('rapor kipinde hiçbir şey silmez; --sil ile sahipsiz veliyi siler', async () => {
    const db = kur();
    const auth = sahteAuth();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await calistir({ db, auth, sil: false });
    expect(db.veri.v1).toBeDefined();
    expect(db.postalar).toHaveLength(1);
    expect(db.postalar[0].to).toBe('info@elsway.com.tr');
    expect(db.postalar[0].message.text).toContain('Veli Bir — v1@ornek.com — silinmiş öğrenci: Eski');
    await calistir({ db, auth, sil: true });
    log.mockRestore();
    expect(db.veri.v1).toBeUndefined();
    expect(db.veri.v2).toBeDefined();
    expect(auth.deleteUser).toHaveBeenCalledWith('v1');
  });
});

describe('raporEpostasi', () => {
  it('sahipsiz veli yoksa bunu söyler', () => {
    expect(raporEpostasi([]).message.subject).toBe('Sahipsiz veli raporu: 0 veli');
    expect(raporEpostasi([]).message.text).toContain('veli yok');
  });
});
