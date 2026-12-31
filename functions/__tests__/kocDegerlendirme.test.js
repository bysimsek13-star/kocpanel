/**
 * kocDegerlendirme.test.js — Koç adayı çalışması: doğrulama, e-posta ve uç nokta
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { kocDegerlendirmeDogrula, kocDegerlendirmeEpostasi } = require('../kocDegerlendirme.js');
const { adCoz, adSifrele, kodCoz, kodOzeti } = require('../kocDegerlendirmeKaydi.js');
const { tanismaFormuIsle } = require('../tanisma.js');

const KOD = '7K3MZ9QW2XHB4TNV8RCD';

const slot = (tip, baslangic, bitis, ders = '', icerik = '') => ({
  tip,
  baslangic,
  bitis,
  ders,
  icerik,
});
const program = () => [
  [
    slot('soru', '19:30', '21:00', 'Temel Matematik', 'Problemler'),
    slot('tekrar', '21:00', '22:00', 'Türkçe'),
  ],
  [],
  [],
  [],
  [],
  [slot('deneme', '10:00', '12:00', '', 'TYT'), slot('diger', '', '')],
  [],
];
const govde = (ek = {}) => ({
  tur: 'koc-degerlendirme',
  isim: 'Örnek Aday',
  email: 'Ornek@Example.com',
  ogrenci: 'deniz',
  program: program(),
  veliMesajlari: ['Merhaba. Bu hafta programı yeniledik.', 'Üç saat yeterli.'],
  ogrenciMesajlari: ['Selam Deniz.', 'Anladım.', 'Bugün bir saatle başlayalım.'],
  sureler: { toplam: 1620, program: 900, veli: 480, mesaj: 40 },
  ...ek,
});

const BOS_CALISMA = {
  program: [[], [], [], [], [], [], []],
  veliMesajlari: [],
  ogrenciMesajlari: [],
  sureler: {},
};

describe('kocDegerlendirmeDogrula', () => {
  it('geçerli çalışma → sınırlanmış veri', () => {
    const { veri } = kocDegerlendirmeDogrula(
      govde({ veliMesajlari: ['a'.repeat(5000), 'b', 'fazla'] })
    );
    expect(veri).toMatchObject({
      isim: 'Örnek Aday',
      email: 'ornek@example.com',
      ogrenci: 'deniz',
    });
    expect(veri.veliMesajlari.map(m => m.length)).toEqual([1000, 1]);
  });

  it('listede olmayan ders ve bozuk saat boş yazılır, etüt kalır', () => {
    const gun = [slot('konu', '9:5', '25:00', 'Matematik', 'a\nb'), { tip: 'toString' }, null];
    const { veri } = kocDegerlendirmeDogrula(govde({ program: [gun, [], [], [], [], [], []] }));
    expect(veri.program[0]).toEqual([slot('konu', '', '', '', 'a b')]);
  });

  it('honeypot doluysa spam', () => {
    expect(kocDegerlendirmeDogrula(govde({ website: 'x' }))).toEqual({ spam: true });
  });

  it.each([
    [{ isim: 'A' }, /Adını/],
    [{ email: 'yanlis' }, /e-posta/],
    [{ email: 'a@b.co,c@d.co' }, /e-posta/],
    [{ ogrenci: 'toString' }, /öğrenci seç/],
    [{ program: undefined }, /Program okunamadı/],
    [{ program: [[], []] }, /Program okunamadı/],
    [{ veliMesajlari: undefined }, /Veli yazışması/],
    [{ ogrenciMesajlari: { a: 1 } }, /Öğrenci yazışması/],
  ])('hatalı alan %o', (ek, mesaj) => {
    expect(kocDegerlendirmeDogrula(govde(ek)).hata).toMatch(mesaj);
  });

  it('boş ve yarım çalışma kabul edilir, cevaplanmayan tur boş kalır', () => {
    expect(kocDegerlendirmeDogrula(govde(BOS_CALISMA)).veri).toMatchObject({
      program: BOS_CALISMA.program,
      veliMesajlari: ['', ''],
      ogrenciMesajlari: ['', '', ''],
    });
    const { veri } = kocDegerlendirmeDogrula(govde({ ogrenciMesajlari: ['Bir', ' '] }));
    expect(veri.ogrenciMesajlari).toEqual(['Bir', '', '']);
  });

  it('gövde yoksa hata döner, çökmez', () => {
    expect(kocDegerlendirmeDogrula(undefined).hata).toBeTruthy();
  });
});

describe('kocDegerlendirmeEpostasi', () => {
  const belge = (ek, ad = 'Örnek Aday') =>
    kocDegerlendirmeEpostasi({ ...kocDegerlendirmeDogrula(govde(ek)).veri, ad });

  it("info@'ya gider, yanıt adaya; başlıkta aday, öğrenci ve süre var", () => {
    expect(belge()).toMatchObject({
      to: 'info@elsway.com.tr',
      replyTo: 'ornek@example.com',
      message: { subject: 'Koç değerlendirmesi: Örnek Aday (Deniz, 27 dk)' },
    });
  });

  it('gün, hafta ve ders toplamlarını yazar', () => {
    const { text } = belge().message;
    expect(text).toContain(
      'Pazartesi (2 sa 30 dk / 3 sa): 19:30-21:00, Temel Matematik, Soru Çözümü, Problemler; 21:00-22:00, Türkçe, Tekrar'
    );
    expect(text).toContain('Salı (0 dk / 3 sa): boş');
    expect(text).toContain('Haftalık toplam: 4 sa 30 dk / 27 sa');
    expect(text).toContain('Etüt sayısı: 4 (1 tanesi saatsiz)');
    expect(text).toContain(
      'Derslere göre: Türkçe 1 sa, Temel Matematik 1 sa 30 dk, Ders seçilmemiş 2 sa'
    );
    expect(text).toContain('Türlere göre: Soru Çözümü 1 sa 30 dk, Tekrar 1 sa, Deneme 2 sa');
    expect(text).toContain("öğrenci 1 dk'dan az");
  });

  it('her cevap, cevapladığı mesajın altında durur', () => {
    const { text } = belge().message;
    expect(text).toContain(
      '> Netleri neden düşüyor? (cevap 2 cümle, sınır 5)\nMerhaba. Bu hafta programı yeniledik.'
    );
    expect(text).toContain('> Akşam telefona dalıyor\nAnladım.');
  });

  it('boş bölümler “Boş bırakıldı” diye görünür, dolu çalışmada geçmez', () => {
    const { text, html } = belge(BOS_CALISMA).message;
    expect(text).toContain(
      'Boş bırakılan: Haftalık program, Veliyle yazışma, Öğrenciyle yazışma\n'
    );
    expect(text).toContain('1) Haftalık program\nBoş bırakıldı\n');
    expect(text).toContain('> Netleri neden düşüyor?\nBoş bırakıldı');
    expect(html.match(/<p[^>]*>Boş bırakıldı/g)).toHaveLength(6);
    const yarim = belge({ veliMesajlari: ['Merhaba.'] }).message.text;
    expect(yarim).toContain('Boş bırakılan: Veliyle yazışma (2 cevaptan 1 tanesi)\n');
    expect(belge().message.text).not.toContain('Boş bırakıl');
  });

  it('ad koddan gelir; forma başka ad yazıldıysa o da görünür', () => {
    expect(belge({ isim: 'örnek aday' }).message.text).not.toContain('Forma yazdığı');
    const { subject, text } = belge({ isim: 'Başka Biri' }).message;
    expect(subject).toContain('Örnek Aday');
    expect(text).toContain('Aday: Örnek Aday\nForma yazdığı ad: Başka Biri');
  });

  it('HTML kaçırılır', () => {
    const { html } = belge(
      { isim: '<b>Ad</b>', ogrenciMesajlari: ['<script>x</script>', 'a', 'b'] },
      '<b>Ad</b>'
    ).message;
    expect(html).not.toMatch(/<script>|<b>Ad/);
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('kişiye özel kod', () => {
  it('biçimi bozuk kod reddedilir, küçük harf kabul edilir', () => {
    expect(kodCoz(` ${KOD.toLowerCase()} `)).toBe(KOD);
    for (const k of [undefined, {}, '', 'KISA', `${KOD}A`, 'I'.repeat(20)])
      expect(kodCoz(k)).toBe('');
  });

  it('ad yalnızca kendi koduyla açılır, uzunluğu belli olmaz', () => {
    const sifreli = adSifrele('Çağrı Şükrüoğlu', KOD);
    expect(adCoz(sifreli, KOD)).toBe('Çağrı Şükrüoğlu');
    expect(sifreli).toHaveLength(adSifrele('Ad', KOD).length);
    expect(() => adCoz(sifreli, 'Z'.repeat(20))).toThrow();
  });
});

describe('tanismaFormuIsle: koç çalışması', () => {
  // Bellekte küçük bir Firestore: koleksiyon/kimlik → belge
  function sahteDb({ limitDolu = false, gonderildi = false } = {}) {
    const kayitlar = new Map([
      [
        `kocDegerlendirmeKodlari/${kodOzeti(KOD)}`,
        { adSifreli: adSifrele('Örnek Aday', KOD), ...(gonderildi ? { gonderildi } : {}) },
      ],
    ]);
    const oku = ref => {
      const limit = ref.yol.startsWith('rateLimits/');
      if (limit && limitDolu) {
        return { exists: true, data: () => ({ istekler: Array(60).fill(Date.now()) }) };
      }
      return { exists: kayitlar.has(ref.yol), data: () => kayitlar.get(ref.yol) };
    };
    const collection = ad => ({
      doc: (kimlik = 'yeni') => {
        const ref = { yol: `${ad}/${kimlik}` };
        return { ...ref, get: () => Promise.resolve(oku(ref)) };
      },
    });
    const runTransaction = fn =>
      fn({
        get: ref => Promise.resolve(oku(ref)),
        set: (ref, veri) => void kayitlar.set(ref.yol, veri),
        update: (ref, veri) => void kayitlar.set(ref.yol, { ...kayitlar.get(ref.yol), ...veri }),
      });
    const oku1 = ad => [...kayitlar].filter(([yol]) => yol.startsWith(`${ad}/`)).map(([, v]) => v);
    return { db: { collection, runTransaction }, belgeler: oku1 };
  }
  const istek = (body, headers = {}) => ({ method: 'POST', body, headers });
  const calisma = ek => istek(govde({ kod: KOD, ...ek }));

  it('e-postayı ve ikinci kaydı birlikte yazar, lead açmaz', async () => {
    const { db, belgeler } = sahteDb();
    const r = await tanismaFormuIsle(db, calisma());
    expect(r).toEqual({ durum: 200, govde: { ok: true } });
    expect(belgeler('mail')).toHaveLength(1);
    expect(belgeler('mail')[0]).toMatchObject({ to: 'info@elsway.com.tr' });
    const [kayit] = belgeler('kocDegerlendirmeleri');
    expect(kayit).toMatchObject({ ad: 'Örnek Aday', email: 'ornek@example.com' });
    expect(kayit.program[0]).toMatchObject({ gun: 'Pazartesi', etutler: [{ tip: 'soru' }, {}] });
    expect(kayit.ozet).toBe(belgeler('mail')[0].message.text);
    expect(JSON.stringify([kayit, belgeler('mail')])).not.toContain(KOD);
    expect(belgeler('leads')).toHaveLength(0);
  });

  it('boş çalışma da kaydedilir, neyin boş olduğu kayıtta yazar', async () => {
    const { db, belgeler } = sahteDb();
    expect((await tanismaFormuIsle(db, calisma(BOS_CALISMA))).durum).toBe(200);
    expect(belgeler('mail')).toHaveLength(1);
    expect(belgeler('kocDegerlendirmeleri')[0].bosBolumler).toEqual([
      'Haftalık program',
      'Veliyle yazışma',
      'Öğrenciyle yazışma',
    ]);
  });

  it('kod bir kez kullanılır: ikinci gönderim 409, yeni kayıt yok', async () => {
    const { db, belgeler } = sahteDb();
    await tanismaFormuIsle(db, calisma());
    const ilk = belgeler('kocDegerlendirmeleri')[0];
    const r = await tanismaFormuIsle(db, calisma({ isim: 'Başka Biri' }));
    expect(r).toMatchObject({ durum: 409, govde: { kod: 'kullanildi' } });
    expect(belgeler('kocDegerlendirmeleri')).toEqual([ilk]);
  });

  it.each([undefined, 'YANLIS', 'Z'.repeat(20)])('geçersiz kod %s → 403, yazmaz', async kod => {
    const { db, belgeler } = sahteDb();
    const r = await tanismaFormuIsle(db, calisma({ kod }));
    expect(r).toMatchObject({ durum: 403, govde: { kod: 'gecersiz' } });
    expect(belgeler('mail')).toHaveLength(0);
  });

  it('kod sorgusu durumu söyler, adı söylemez', async () => {
    const sor = (db, kod) => tanismaFormuIsle(db, istek({ tur: 'koc-degerlendirme-kod', kod }));
    expect(await sor(sahteDb().db, KOD)).toEqual({ durum: 200, govde: { kod: 'acik' } });
    expect(await sor(sahteDb().db, 'x')).toEqual({ durum: 200, govde: { kod: 'gecersiz' } });
    expect(await sor(sahteDb({ gonderildi: true }).db, KOD)).toEqual({
      durum: 200,
      govde: { kod: 'kullanildi' },
    });
    expect((await sor(sahteDb({ limitDolu: true }).db, KOD)).durum).toBe(429);
  });

  it('okunamayan çalışma 400, limit 429, jetonsuz site isteği 401; hiçbiri yazmaz', async () => {
    const bos = sahteDb();
    expect((await tanismaFormuIsle(bos.db, calisma({ veliMesajlari: 'x' }))).durum).toBe(400);
    const siteden = istek(govde({ kod: KOD }), { origin: 'https://elsway.com.tr' });
    expect((await tanismaFormuIsle(bos.db, siteden)).durum).toBe(401);
    const dolu = sahteDb({ limitDolu: true });
    expect((await tanismaFormuIsle(dolu.db, calisma())).durum).toBe(429);
    expect(bos.belgeler('mail')).toHaveLength(0);
    expect(dolu.belgeler('mail')).toHaveLength(0);
  });
});
