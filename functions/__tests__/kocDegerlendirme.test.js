/**
 * kocDegerlendirme.test.js — Koç adayı çalışması: doğrulama, e-posta ve uç nokta
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { kocDegerlendirmeDogrula, kocDegerlendirmeEpostasi } = require('../kocDegerlendirme.js');
const { tanismaFormuIsle } = require('../tanisma.js');

const program = () => [
  [
    { ders: 'Matematik', dakika: 90, not: 'Problemler' },
    { ders: 'Türkçe', dakika: 60, not: '' },
  ],
  [],
  [],
  [],
  [],
  [{ ders: 'Deneme', dakika: 120, not: 'TYT' }],
  [],
];
const govde = (ek = {}) => ({
  tur: 'koc-degerlendirme',
  isim: 'Örnek Aday',
  email: 'Ornek@Example.com',
  ogrenci: 'deniz',
  program: program(),
  veliMesaji: 'Merhaba. Bu hafta programı yeniledik.',
  ogrenciMesaji: 'Bugün bir saatle başlayalım.',
  sureler: { toplam: 1620, program: 900, veli: 480, mesaj: 40 },
  ...ek,
});

describe('kocDegerlendirmeDogrula', () => {
  it('geçerli çalışma → sınırlanmış veri', () => {
    const { veri } = kocDegerlendirmeDogrula(govde({ veliMesaji: 'a'.repeat(5000) }));
    expect(veri).toMatchObject({
      isim: 'Örnek Aday',
      email: 'ornek@example.com',
      ogrenci: 'deniz',
    });
    expect(veri.veliMesaji).toHaveLength(2000);
  });

  it('honeypot doluysa spam', () => {
    expect(kocDegerlendirmeDogrula(govde({ website: 'x' }))).toEqual({ spam: true });
  });

  it.each([
    [{ isim: 'A' }, /Adını/],
    [{ email: 'yanlis' }, /e-posta/],
    [{ email: 'a@b.co,c@d.co' }, /e-posta/],
    [{ ogrenci: 'toString' }, /öğrenci seç/],
    [{ program: undefined }, /Programa/],
    [{ program: [[], [], [], [], [], [], []] }, /Programa/],
    [{ program: [[{ ders: 'Bilinmeyen', dakika: 60 }], [], [], [], [], [], []] }, /Programa/],
    [{ veliMesaji: ' ' }, /Veliye/],
    [{ ogrenciMesaji: { a: 1 } }, /Öğrencine/],
  ])('hatalı alan %o', (ek, mesaj) => {
    expect(kocDegerlendirmeDogrula(govde(ek)).hata).toMatch(mesaj);
  });

  it('gövde yoksa hata döner, çökmez', () => {
    expect(kocDegerlendirmeDogrula(undefined).hata).toBeTruthy();
  });
});

describe('kocDegerlendirmeEpostasi', () => {
  const belge = ek => kocDegerlendirmeEpostasi(kocDegerlendirmeDogrula(govde(ek)).veri);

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
      'Pazartesi (2 sa 30 dk / 3 sa): Matematik 1 sa 30 dk: Problemler; Türkçe 1 sa'
    );
    expect(text).toContain('Salı (0 dk / 3 sa): boş');
    expect(text).toContain('Haftalık toplam: 4 sa 30 dk / 27 sa');
    expect(text).toContain('Derslere göre: Türkçe 1 sa, Matematik 1 sa 30 dk, Deneme 2 sa');
    expect(text).toContain('Veliye mesaj (2 cümle, sınır 5)');
    expect(text).toContain("öğrenci 1 dk'dan az");
  });

  it('HTML kaçırılır', () => {
    const { html } = belge({ isim: '<b>Ad</b>', ogrenciMesaji: '<script>x</script>' }).message;
    expect(html).not.toMatch(/<script>|<b>Ad/);
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('tanismaFormuIsle: koç çalışması', () => {
  function sahteDb(limitDolu = false) {
    const batch = { set: vi.fn(), commit: vi.fn(() => Promise.resolve()) };
    const collection = vi.fn(() => ({ doc: () => ({ id: 'yeni' }) }));
    const runTransaction = fn =>
      fn({
        get: () =>
          Promise.resolve({
            exists: limitDolu,
            data: () => ({ istekler: Array(5).fill(Date.now()) }),
          }),
        set: vi.fn(),
      });
    return { db: { batch: () => batch, collection, runTransaction }, batch, collection };
  }
  const istek = (body, headers = {}) => ({ method: 'POST', body, headers });

  it('yalnızca mail belgesi yazar, lead açmaz', async () => {
    const { db, batch, collection } = sahteDb();
    const r = await tanismaFormuIsle(db, istek(govde()));
    expect(r).toEqual({ durum: 200, govde: { ok: true } });
    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set.mock.calls[0][1]).toMatchObject({ to: 'info@elsway.com.tr' });
    expect(collection).not.toHaveBeenCalledWith('leads');
  });

  it('eksik çalışma 400, limit 429, jetonsuz site isteği 401; hiçbiri yazmaz', async () => {
    const bos = sahteDb();
    expect((await tanismaFormuIsle(bos.db, istek(govde({ veliMesaji: '' })))).durum).toBe(400);
    const siteden = istek(govde(), { origin: 'https://elsway.com.tr' });
    expect((await tanismaFormuIsle(bos.db, siteden)).durum).toBe(401);
    const dolu = sahteDb(true);
    expect((await tanismaFormuIsle(dolu.db, istek(govde()))).durum).toBe(429);
    expect(bos.batch.commit).not.toHaveBeenCalled();
    expect(dolu.batch.commit).not.toHaveBeenCalled();
  });
});
