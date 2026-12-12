/**
 * tanisma.test.js — Web tanışma formu doğrulama, eşleme ve uç nokta testleri
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  telefonNormalize,
  sinifCoz,
  kaynakBelirle,
  tanismaDogrula,
  mukerrerLeadSec,
  yeniLeadVerisi,
  basvuruVerisi,
} = require('../tanismaUtils.js');
const { tanismaFormuIsle } = require('../tanisma.js');
const { rateLimitKontrol } = require('../helpers.js');
const { leadBildirimIcerigi } = require('../leadUtils.js');

const SIMDI = new Date('2026-12-11T12:00:00+03:00');
const gunOnce = n => new Date(SIMDI.getTime() - n * 86400000);

const gecerliGovde = (ek = {}) => ({
  isim: 'Ayşe Yılmaz',
  telefon: '0555 123 45 67',
  email: '',
  sinif: '12. Sınıf — YKS',
  basvuran: 'Veli',
  mesaj: 'Matematikte zorlanıyor',
  kvkk: 'on',
  acikRiza: 'on',
  veliOnayi: 'on',
  sayfa: '/',
  ...ek,
});

describe('telefonNormalize', () => {
  it.each([
    ['0555 123 45 67', '05551234567'],
    ['5551234567', '05551234567'],
    ['+90 555 123 45 67', '05551234567'],
    ['905551234567', '05551234567'],
  ])('%s → %s', (girdi, beklenen) => expect(telefonNormalize(girdi)).toBe(beklenen));

  it.each(['0212 123 45 67', '123', '', null, '055512345678'])('geçersiz: %s', g =>
    expect(telefonNormalize(g)).toBe('')
  );
});

describe('sinifCoz', () => {
  it('etiketteki sınav ekini atar', () => {
    expect(sinifCoz('8. Sınıf — LGS')).toEqual({ sinif: '8. Sınıf', sinavTipi: 'LGS', segment: 'lgs' });
    expect(sinifCoz('Mezun — YKS').segment).toBe('yks');
  });
  it('9. sınıf Maarif segmentine düşer', () => {
    expect(sinifCoz('9. Sınıf').sinavTipi).toBe('Maarif');
  });
  it('bilinmeyen değer → null', () => expect(sinifCoz('Üniversite')).toBeNull());
});

describe('kaynakBelirle', () => {
  it('utm_source armut → Armut', () => expect(kaynakBelirle('armut', '')).toBe('Armut'));
  it('referrer armut.com → Armut', () => expect(kaynakBelirle('', 'armut.com')).toBe('Armut'));
  it('instagram → Instagram', () => expect(kaynakBelirle('ig', null)).toBe('Instagram'));
  it('diğer → Web Sitesi', () => expect(kaynakBelirle('', 'google.com')).toBe('Web Sitesi'));
});

describe('tanismaDogrula', () => {
  it('geçerli form → normalize edilmiş veri', () => {
    const { veri } = tanismaDogrula(gecerliGovde({ utm_source: 'armut', paket: 'aslan', kod: 'elsa10' }));
    expect(veri).toMatchObject({
      isim: 'Ayşe Yılmaz',
      telefon: '05551234567',
      email: null,
      sinif: '12. Sınıf',
      segment: 'yks',
      paket: 'aslan',
      indirimKodu: 'ELSA10',
      kaynak: 'Armut',
      utm: { source: 'armut' },
      not: 'Matematikte zorlanıyor',
    });
  });

  it('honeypot doluysa spam', () => {
    expect(tanismaDogrula(gecerliGovde({ website: 'http://spam' }))).toEqual({ spam: true });
  });

  it.each([
    [{ isim: 'A' }, /Ad soyad/],
    [{ telefon: '123' }, /cep telefonu/],
    [{ email: 'yanlis' }, /E-posta/],
    [{ sinif: '' }, /Sınıf/],
    [{ basvuran: '' }, /Veli mi öğrenci mi/],
    [{ kvkk: undefined }, /onay/],
    [{ acikRiza: 'off' }, /onay/],
    [{ veliOnayi: false }, /onay/],
  ])('hatalı alan %o', (ek, mesaj) => {
    expect(tanismaDogrula(gecerliGovde(ek)).hata).toMatch(mesaj);
  });

  it('HTML karakterleri temizlenir, uzun not kırpılır', () => {
    const { veri } = tanismaDogrula(gecerliGovde({ mesaj: `<script>x</script>${'a'.repeat(2000)}` }));
    expect(veri.not).not.toMatch(/[<>]/);
    expect(veri.not.length).toBeLessThanOrEqual(1000);
    expect(veri.not.length).toBeGreaterThan(990);
  });

  it('gövde yoksa hata döner, çökmez', () => {
    expect(tanismaDogrula(undefined).hata).toBeTruthy();
  });
});

describe('mukerrerLeadSec', () => {
  it('30 gün içindeki en yeni lead seçilir', () => {
    const l = mukerrerLeadSec(
      [
        { id: 'eski', olusturmaTarihi: gunOnce(40) },
        { id: 'a', olusturmaTarihi: gunOnce(10) },
        { id: 'b', olusturmaTarihi: { toDate: () => gunOnce(2) } },
      ],
      SIMDI
    );
    expect(l.id).toBe('b');
  });
  it('anonimleştirilmiş veya süresi geçmiş lead dikkate alınmaz', () => {
    expect(
      mukerrerLeadSec(
        [
          { id: 'x', olusturmaTarihi: gunOnce(1), anonimlestirildi: true },
          { id: 'y', olusturmaTarihi: gunOnce(31) },
        ],
        SIMDI
      )
    ).toBeNull();
  });
});

describe('lead ve başvuru verisi', () => {
  const { veri } = tanismaDogrula(gecerliGovde());
  it('yeni lead CRM alanlarıyla Yeni Talep aşamasında açılır', () => {
    expect(yeniLeadVerisi(veri)).toMatchObject({
      adSoyad: 'Ayşe Yılmaz',
      basvuran: 'Veli',
      kanal: 'web',
      kademe: 'Yeni Talep',
      durum: 'Aktif',
      kaynak: 'Web Sitesi',
      web: { segment: 'yks', basvuruSayisi: 1 },
    });
  });
  it('başvuru kaydı onayları içerir ve undefined alan taşımaz', () => {
    const b = basvuruVerisi(veri, false);
    expect(b.onaylar).toMatchObject({ kvkkAydinlatma: true, acikRizaIletisim: true, veliBeyani: true });
    expect(Object.values(b).includes(undefined)).toBe(false);
    expect(b).not.toHaveProperty('basvuruSayisi');
  });
  it('veli dolduruyorsa öğrenci adı ayrı alandan gelir; eski formda alan yoksa null', () => {
    const { veri: yeni } = tanismaDogrula(gecerliGovde({ ogrenciAdi: '  Can <b>Yılmaz</b> ' }));
    expect(yeni.ogrenciAdi).toBe('Can bYılmaz/b');
    expect(yeniLeadVerisi(yeni).ogrenciAdi).toBe('Can bYılmaz/b');
    expect(basvuruVerisi(yeni, false).ogrenciAdi).toBe('Can bYılmaz/b');
    expect(tanismaDogrula(gecerliGovde()).veri.ogrenciAdi).toBeNull();
    expect(tanismaDogrula(gecerliGovde({ ogrenciAdi: 'x'.repeat(150) })).veri.ogrenciAdi).toHaveLength(100);
  });
  it('öğrenci dolduruyorsa öğrenci adı başvuranın adıdır, ayrı alan yok sayılır', () => {
    const { veri: ogr } = tanismaDogrula(
      gecerliGovde({ basvuran: 'Öğrenci', isim: 'Can Demir', ogrenciAdi: 'Başka' })
    );
    expect(ogr.ogrenciAdi).toBe('Can Demir');
    expect(yeniLeadVerisi(ogr).ogrenciAdi).toBe('Can Demir');
  });
  it('öğrenci başvurusunda bildirim öğrencinin adını kullanır', () => {
    const { veri: ogr } = tanismaDogrula(gecerliGovde({ basvuran: 'Öğrenci', isim: 'Can Demir' }));
    expect(leadBildirimIcerigi(basvuruVerisi(ogr, false), false).mesaj).toMatch(/^Can Demir/);
  });
});

// ── Uç nokta (sahte db) ──────────────────────────────────────────────────────
function sahteDb({ leadler = [], limitDolu = false } = {}) {
  const batch = { set: vi.fn(), update: vi.fn(), commit: vi.fn(() => Promise.resolve()) };
  const ref = id => ({ id, collection: ad => ({ doc: () => ({ id: `${ad}-yeni`, ust: id }) }) });
  const db = {
    batch: () => batch,
    runTransaction: fn =>
      fn({
        get: () =>
          Promise.resolve({
            exists: limitDolu,
            data: () => ({ istekler: Array(5).fill(Date.now()) }),
          }),
        set: vi.fn(),
      }),
    collection: () => ({
      doc: id => ref(id || 'yeni-lead'),
      where: () => ({
        get: () => Promise.resolve({ docs: leadler.map(l => ({ id: l.id, data: () => l })) }),
      }),
    }),
  };
  return { db, batch };
}

const istek = (body, ek = {}) => ({ method: 'POST', body, headers: { 'x-forwarded-for': '1.2.3.4' }, ...ek });

describe('tanismaFormuIsle', () => {
  it('POST dışı istek → 405', async () => {
    const { db } = sahteDb();
    expect((await tanismaFormuIsle(db, istek({}, { method: 'GET' }), SIMDI)).durum).toBe(405);
  });

  it('geçersiz form → 400, hiçbir şey yazılmaz', async () => {
    const { db, batch } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde({ telefon: '1' })), SIMDI);
    expect(r.durum).toBe(400);
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('bot (honeypot) → 200 görünür ama yazılmaz', async () => {
    const { db, batch } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde({ website: 'x' })), SIMDI);
    expect(r).toEqual({ durum: 200, govde: { ok: true } });
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('hız sınırı aşılınca 429', async () => {
    const { db, batch } = sahteDb({ limitDolu: true });
    expect((await tanismaFormuIsle(db, istek(gecerliGovde()), SIMDI)).durum).toBe(429);
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('yeni telefon → yeni lead + başvuru kaydı', async () => {
    const { db, batch } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde()), SIMDI);
    expect(r.durum).toBe(200);
    expect(batch.set).toHaveBeenCalledTimes(2);
    expect(batch.set.mock.calls[0][1]).toMatchObject({ kanal: 'web', kademe: 'Yeni Talep' });
    expect(batch.set.mock.calls[1][1]).toMatchObject({ tekrar: false });
    expect(batch.update).not.toHaveBeenCalled();
  });

  it('30 gün içinde aynı telefon → mevcut lead güncellenir, kaybedildiyse yeniden açılır', async () => {
    const { db, batch } = sahteDb({
      leadler: [
        { id: 'L1', telefon: '05551234567', olusturmaTarihi: gunOnce(5), kademe: 'Kaybedildi', web: { basvuruSayisi: 2 } },
      ],
    });
    await tanismaFormuIsle(db, istek(gecerliGovde()), SIMDI);
    const [ref, guncelleme] = batch.update.mock.calls[0];
    expect(ref.id).toBe('L1');
    expect(guncelleme.kademe).toBe('Yeni Talep');
    expect(guncelleme.web.basvuruSayisi).toBe(3);
    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set.mock.calls[0][1].tekrar).toBe(true);
  });

  it('mükerrer başvuruda öğrenci adı yalnızca lead\'de yoksa eklenir', async () => {
    const lead = { telefon: '05551234567', olusturmaTarihi: gunOnce(2), web: { basvuruSayisi: 1 } };
    const bos = sahteDb({ leadler: [{ id: 'L2', ...lead, ogrenciAdi: null }] });
    await tanismaFormuIsle(bos.db, istek(gecerliGovde({ ogrenciAdi: 'Can' })), SIMDI);
    expect(bos.batch.update.mock.calls[0][1].ogrenciAdi).toBe('Can');

    const dolu = sahteDb({ leadler: [{ id: 'L3', ...lead, ogrenciAdi: 'Elif' }] });
    await tanismaFormuIsle(dolu.db, istek(gecerliGovde({ ogrenciAdi: 'Can' })), SIMDI);
    expect(dolu.batch.update.mock.calls[0][1]).not.toHaveProperty('ogrenciAdi');
  });
});

// ── helpers.rateLimitKontrol — dışarıdan verilen db ile ──────────────────────
describe('rateLimitKontrol (enjekte edilen db)', () => {
  const limitDb = istekler => {
    const tx = {
      get: () => Promise.resolve({ exists: istekler !== null, data: () => ({ istekler }) }),
      set: vi.fn(),
    };
    const db = {
      collection: vi.fn(() => ({ doc: id => ({ id }) })),
      runTransaction: fn => fn(tx),
    };
    return { db, tx };
  };

  it('ilk istekte sayaç verilen db üzerinde açılır', async () => {
    const { db, tx } = limitDb(null);
    await rateLimitKontrol('ipozet', 'tanisma', 5, 3600, db);
    expect(db.collection).toHaveBeenCalledWith('rateLimits');
    const [ref, veri] = tx.set.mock.calls[0];
    expect(ref.id).toBe('ipozet_tanisma');
    expect(veri.istekler).toHaveLength(1);
  });

  it('pencere dışındaki eski istekler sayılmaz', async () => {
    const ikiSaatOnce = Date.now() - 2 * 3600 * 1000;
    const { db, tx } = limitDb(Array(5).fill(ikiSaatOnce));
    await rateLimitKontrol('ipozet', 'tanisma', 5, 3600, db);
    expect(tx.set.mock.calls[0][1].istekler).toHaveLength(1);
  });

  it('pencere doluysa RATE_LIMIT_ASILDI fırlatır ve yazmaz', async () => {
    const { db, tx } = limitDb(Array(5).fill(Date.now()));
    await expect(rateLimitKontrol('ipozet', 'tanisma', 5, 3600, db)).rejects.toThrow(
      'RATE_LIMIT_ASILDI'
    );
    expect(tx.set).not.toHaveBeenCalled();
  });
});

describe('Elsa Bursu ve İYS (tanismaDogrula)', () => {
  it('İYS onayı isteğe bağlıdır; verilince kaydedilir', () => {
    expect(tanismaDogrula(gecerliGovde()).veri.ticariIleti).toBe(false);
    expect(tanismaDogrula(gecerliGovde({ iys: 'on' })).veri.ticariIleti).toBe(true);
  });

  it('İYS onayı başvuru onaylarına ve lead köküne yazılır', () => {
    const v = tanismaDogrula(gecerliGovde({ iys: true })).veri;
    expect(basvuruVerisi(v, false).onaylar.ticariIleti).toBe(true);
    expect(yeniLeadVerisi(v).ticariIletiOnayi).toBe(true);
  });

  it('burs başvurusu gerekçe olmadan reddedilir', () => {
    expect(tanismaDogrula(gecerliGovde({ tur: 'burs', bursGerekce: 'kısa' })).hata).toMatch(/açıklama/);
  });

  it('burs başvurusu burs alanlarını taşır, paket alınmaz', () => {
    const v = tanismaDogrula(
      gecerliGovde({
        tur: 'burs',
        paket: 'aslan',
        bursSehir: 'Van',
        bursOkul: 'Anadolu Lisesi',
        bursGerekce: 'Ailemizin koçluk ücretini karşılama imkânı şu an yok, destek istiyoruz.',
      })
    ).veri;
    expect(v.tur).toBe('burs');
    expect(v.paket).toBeNull();
    expect(basvuruVerisi(v, false).burs).toEqual({
      sehir: 'Van',
      okul: 'Anadolu Lisesi',
      gerekce: 'Ailemizin koçluk ücretini karşılama imkânı şu an yok, destek istiyoruz.',
    });
    expect(yeniLeadVerisi(v).web.basvuruTuru).toBe('burs');
  });

  it('burs bildirimi kendi başlığıyla gelir', () => {
    expect(leadBildirimIcerigi({ basvuruTuru: 'burs', veliAdi: 'Ayşe' }, false)).toMatchObject({
      tip: 'burs_basvurusu',
      baslik: 'Yeni Elsa Bursu başvurusu',
    });
  });
});

describe('tanismaFormuIsle — App Check', () => {
  const gecerli = vi.fn().mockResolvedValue({});
  const gecersiz = vi.fn().mockRejectedValue(new Error('geçersiz'));
  const yeniSite = (jeton) => ({
    'x-forwarded-for': '1.2.3.4',
    origin: 'https://elsway.com.tr',
    ...(jeton ? { 'x-firebase-appcheck': jeton } : {}),
  });

  it('yeni siteden jetonsuz istek → 401, yazılmaz', async () => {
    const { db, batch } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde(), { headers: yeniSite() }), SIMDI, gecerli);
    expect(r.durum).toBe(401);
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('yeni siteden geçersiz jeton → 401', async () => {
    const { db } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde(), { headers: yeniSite('j') }), SIMDI, gecersiz);
    expect(r.durum).toBe(401);
  });

  it('yeni siteden geçerli jeton → kayıt, durum başvuruya yazılır', async () => {
    const { db, batch } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(gecerliGovde(), { headers: yeniSite('j') }), SIMDI, gecerli);
    expect(r.durum).toBe(200);
    expect(batch.set.mock.calls[1][1].appCheck).toBe('gecerli');
  });

  it('eski siteden jetonsuz istek kabul edilir, "yok" olarak kaydedilir', async () => {
    const { db, batch } = sahteDb();
    const headers = { 'x-forwarded-for': '1.2.3.4', origin: 'https://elsway.web.app' };
    const r = await tanismaFormuIsle(db, istek(gecerliGovde(), { headers }), SIMDI, gecerli);
    expect(r.durum).toBe(200);
    expect(batch.set.mock.calls[1][1].appCheck).toBe('yok');
  });
});
