/**
 * lead.test.js — Web lead bildirimi + KVKK saklama testleri
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  bildirimAlicilari,
  leadBildirimIcerigi,
  anonimlestirilecekMi,
  anonimYama,
} = require('../leadUtils.js');

const SIMDI = new Date('2026-12-11T10:00:00+03:00');
const ayOnce = n => {
  const d = new Date(SIMDI);
  d.setMonth(d.getMonth() - n);
  return d;
};

describe('bildirimAlicilari', () => {
  it('yalnızca aktif admin ve finans kullanıcılarını döndürür', () => {
    const sonuc = bildirimAlicilari([
      { id: 'a', rol: 'admin', aktif: true },
      { id: 'f', rol: 'finans' },
      { id: 'p', rol: 'finans', aktif: false },
      { id: 'k', rol: 'koc', aktif: true },
      null,
    ]);
    expect(sonuc.map(k => k.id)).toEqual(['a', 'f']);
  });

  it('boş girdide boş liste döner', () => {
    expect(bildirimAlicilari(undefined)).toEqual([]);
  });
});

describe('leadBildirimIcerigi', () => {
  it('yeni talep: segment ve paket mesaja eklenir', () => {
    const b = leadBildirimIcerigi({ veliAdi: 'Ayşe Y.', segment: 'yks', paket: 'aslan' }, false);
    expect(b).toEqual({
      tip: 'yeni_lead',
      baslik: 'Yeni tanışma talebi',
      mesaj: 'Ayşe Y. — YKS · Aslan',
      route: '/crm',
    });
  });

  it('tekrar başvuru ayrı tip ve başlık kullanır', () => {
    const b = leadBildirimIcerigi({ veliAdi: 'Ayşe Y.' }, true);
    expect(b.tip).toBe('lead_tekrar');
    expect(b.baslik).toBe('Tekrar tanışma talebi');
    expect(b.mesaj).toBe('Ayşe Y.');
  });

  it('telefon ve e-posta bildirime asla yazılmaz', () => {
    const b = leadBildirimIcerigi(
      { veliAdi: 'X', telefon: '05551112233', email: 'x@ornek.com', segment: 'lgs' },
      false
    );
    expect(JSON.stringify(b)).not.toMatch(/0555|ornek\.com/);
  });

  it('isim yoksa genel ifade kullanılır', () => {
    expect(leadBildirimIcerigi({}, false).mesaj).toBe('Bir veli');
  });
});

describe('anonimlestirilecekMi', () => {
  it('12 aydan uzun süredir hareketsiz kaybedilmiş lead → true', () => {
    expect(
      anonimlestirilecekMi({ kademe: 'Kaybedildi', sonAktiviteTarihi: ayOnce(13) }, SIMDI, 12)
    ).toBe(true);
  });

  it('süre dolmadıysa → false', () => {
    expect(
      anonimlestirilecekMi({ kademe: 'Kaybedildi', sonAktiviteTarihi: ayOnce(6) }, SIMDI, 12)
    ).toBe(false);
  });

  it('kaybedilmemiş lead asla anonimleştirilmez', () => {
    expect(
      anonimlestirilecekMi({ kademe: 'Kazanıldı', sonAktiviteTarihi: ayOnce(30) }, SIMDI, 12)
    ).toBe(false);
  });

  it('zaten anonimleştirilmiş lead tekrar işlenmez', () => {
    expect(
      anonimlestirilecekMi(
        { kademe: 'Kaybedildi', anonimlestirildi: true, sonAktiviteTarihi: ayOnce(30) },
        SIMDI,
        12
      )
    ).toBe(false);
  });

  it('Timestamp benzeri (toDate) alanı ve guncellenmeTarihi yedeğini okur', () => {
    const ts = { toDate: () => ayOnce(14) };
    expect(anonimlestirilecekMi({ durum: 'Kaybedildi', guncellenmeTarihi: ts }, SIMDI, 12)).toBe(
      true
    );
  });

  it('tarih yoksa → false', () => {
    expect(anonimlestirilecekMi({ kademe: 'Kaybedildi' }, SIMDI, 12)).toBe(false);
  });
});

describe('anonimYama', () => {
  it('kişisel alanları temizler, işareti koyar', () => {
    const y = anonimYama(SIMDI);
    expect(y.adSoyad).toBe('Anonim');
    expect(y.telefon).toBeNull();
    expect(y.email).toBeNull();
    expect(y['web.not']).toBeNull();
    expect(y.anonimlestirildi).toBe(true);
    expect(y).not.toHaveProperty('kaynak');
  });
});

// ── Bildirim + saklama işleyicileri (sahte db ile) ───────────────────────────
const { leadBasvuruBildirimIsle, leadSaklamaIsle, mailKuyruguTemizle } = require('../lead.js');

function sahteDb({ kullanicilar = [], flag = null, leadDocs = [], mailDocs = [] } = {}) {
  const batch = { set: vi.fn(), update: vi.fn(), delete: vi.fn(), commit: vi.fn(() => Promise.resolve()) };
  const docsFor = ad =>
    ad === 'kullanicilar'
      ? kullanicilar.map(k => ({ id: k.id, data: () => k }))
      : ad === 'mail'
        ? mailDocs
        : leadDocs;
  const sorgu = ad => {
    const docs = docsFor(ad);
    const sonuc = () => Promise.resolve({ docs, empty: docs.length === 0, size: docs.length });
    return { get: sonuc, limit: () => ({ get: sonuc }) };
  };
  const db = {
    batch: () => batch,
    collection: ad => ({
      ad,
      doc: () => ({ koleksiyon: ad, get: () => Promise.resolve({ exists: !!flag, data: () => flag }) }),
      where: () => sorgu(ad),
    }),
  };
  return { db, batch };
}

describe('leadBasvuruBildirimIsle', () => {
  it('her aktif admin/finans için bir bildirim yazar', async () => {
    const { db, batch } = sahteDb({
      kullanicilar: [
        { id: 'a1', rol: 'admin' },
        { id: 'f1', rol: 'finans', aktif: false },
        { id: 'f2', rol: 'finans' },
      ],
    });
    const sayi = await leadBasvuruBildirimIsle(
      db,
      { veliAdi: 'Ayşe', segment: 'yks' },
      { leadId: 'L1', basvuruId: 'B1' }
    );
    expect(sayi).toBe(2);
    expect(batch.set.mock.calls[0][0].koleksiyon).toBe('mail');
    expect(batch.set.mock.calls[1][1]).toMatchObject({
      aliciId: 'a1',
      tip: 'yeni_lead',
      entityId: 'L1',
      okundu: false,
    });
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it("her başvuruda info@elsway.com.tr'ye e-posta belgesi yazar; panel kullanıcısı olmasa da", async () => {
    const { db, batch } = sahteDb();
    const sayi = await leadBasvuruBildirimIsle(
      db,
      { veliAdi: 'Ayşe', email: 'ayse@ornek.com', segment: 'yks' },
      { leadId: 'L1', basvuruId: 'B1' },
      new Date('2026-12-12T10:00:00Z')
    );
    expect(sayi).toBe(0);
    expect(batch.set).toHaveBeenCalledTimes(1);
    const [ref, belge] = batch.set.mock.calls[0];
    expect(ref.koleksiyon).toBe('mail');
    expect(belge).toMatchObject({
      to: 'info@elsway.com.tr',
      replyTo: 'ayse@ornek.com',
      meta: { leadId: 'L1', basvuruId: 'B1' },
    });
    expect(belge.message.subject).toBe('Yeni tanışma talebi: Ayşe (YKS)');
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('başvuru verisi yoksa hiçbir şey yazmaz', async () => {
    const { db, batch } = sahteDb();
    expect(await leadBasvuruBildirimIsle(db, undefined, {})).toBe(0);
    expect(batch.commit).not.toHaveBeenCalled();
  });
});

describe('mailKuyruguTemizle', () => {
  it('30 günden eski e-posta kuyruğu belgelerini siler', async () => {
    const mailDocs = [{ ref: 'm1' }, { ref: 'm2' }];
    const { db, batch } = sahteDb({ mailDocs });
    expect(await mailKuyruguTemizle(db, new Date('2026-12-12T00:00:00Z'))).toBe(2);
    expect(batch.delete.mock.calls.map(c => c[0])).toEqual(['m1', 'm2']);
  });

  it('silinecek belge yoksa yazma yapmaz', async () => {
    const { db, batch } = sahteDb();
    expect(await mailKuyruguTemizle(db, new Date())).toBe(0);
    expect(batch.commit).not.toHaveBeenCalled();
  });
});

describe('leadSaklamaIsle', () => {
  it('bayrak kapalıyken hiçbir şey yapmaz', async () => {
    const { db, batch } = sahteDb({ flag: { aktif: false } });
    expect(await leadSaklamaIsle(db, SIMDI)).toBe(0);
    expect(batch.update).not.toHaveBeenCalled();
  });

  it('bayrak dokümanı yoksa hiçbir şey yapmaz', async () => {
    const { db } = sahteDb();
    expect(await leadSaklamaIsle(db, SIMDI)).toBe(0);
  });

  it("bayrak açıkken yalnızca süresi dolan lead'i anonimleştirir", async () => {
    const altDoc = { ref: 'alt-ref' };
    const { db, batch } = sahteDb({
      flag: { aktif: true, ay: 12 },
      leadDocs: [
        {
          data: () => ({ kademe: 'Kaybedildi', sonAktiviteTarihi: ayOnce(13) }),
          ref: { collection: () => ({ get: () => Promise.resolve({ docs: [altDoc] }) }) },
        },
        {
          data: () => ({ kademe: 'Kaybedildi', sonAktiviteTarihi: ayOnce(1) }),
          ref: { collection: () => ({ get: () => Promise.resolve({ docs: [] }) }) },
        },
      ],
    });
    expect(await leadSaklamaIsle(db, SIMDI)).toBe(1);
    expect(batch.update.mock.calls[0][1].anonimlestirildi).toBe(true);
    // gorusmeler + gorevler + basvurular → her birinden 1 alt doküman
    expect(batch.delete).toHaveBeenCalledTimes(3);
  });
});
