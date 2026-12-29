/**
 * kocDegerlendirme.test.js — Koç adayı çalışması: doğrulama, e-posta ve uç nokta
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { kocDegerlendirmeDogrula, kocDegerlendirmeEpostasi } = require('../kocDegerlendirme.js');
const { tanismaFormuIsle } = require('../tanisma.js');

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
    [{ program: undefined }, /Programa/],
    [{ program: [[], [], [], [], [], [], []] }, /Programa/],
    [{ program: [[{ tip: 'bilinmeyen' }], [], [], [], [], [], []] }, /Programa/],
    [{ veliMesajlari: ['Merhaba.', ' '] }, /Velinin/],
    [{ ogrenciMesajlari: { a: 1 } }, /Öğrencinin/],
    [{ ogrenciMesajlari: ['Bir', 'İki'] }, /Öğrencinin/],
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

  it('HTML kaçırılır', () => {
    const { html } = belge({
      isim: '<b>Ad</b>',
      ogrenciMesajlari: ['<script>x</script>', 'a', 'b'],
    }).message;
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
    expect((await tanismaFormuIsle(bos.db, istek(govde({ veliMesajlari: [] })))).durum).toBe(400);
    const siteden = istek(govde(), { origin: 'https://elsway.com.tr' });
    expect((await tanismaFormuIsle(bos.db, siteden)).durum).toBe(401);
    const dolu = sahteDb(true);
    expect((await tanismaFormuIsle(dolu.db, istek(govde()))).durum).toBe(429);
    expect(bos.batch.commit).not.toHaveBeenCalled();
    expect(dolu.batch.commit).not.toHaveBeenCalled();
  });
});
