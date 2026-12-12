import { describe, it, expect } from 'vitest';

const { leadEpostaVerisi, htmlKacir, BILDIRIM_EPOSTA } = require('../leadEposta.js');

const simdi = new Date('2026-12-12T10:30:00Z');
const tanisma = {
  basvuran: 'Veli',
  veliAdi: 'Ayşe Yılmaz',
  ogrenciAdi: 'Can Yılmaz',
  telefon: '05321234567',
  email: 'ayse@ornek.com',
  sinif: '12. Sınıf',
  segment: 'yks',
  paket: 'kedi',
  uygunZaman: 'Hafta içi akşam',
  not: 'Sayısal öğrencisi',
  landingPage: '/yks',
  utm: { source: 'instagram' },
  basvuruTuru: 'tanisma',
  tekrar: false,
  onaylar: { ticariIleti: true },
};

describe('leadEpostaVerisi', () => {
  it('tanışma talebi: alıcı info@, yanıt adresi başvuran, konu özetli', () => {
    const belge = leadEpostaVerisi(tanisma, simdi);
    expect(BILDIRIM_EPOSTA).toBe('info@elsway.com.tr');
    expect(belge.to).toBe('info@elsway.com.tr');
    expect(belge.replyTo).toBe('ayse@ornek.com');
    expect(belge.message.subject).toBe('Yeni tanışma talebi: Ayşe Yılmaz (12. Sınıf, YKS, Kedi)');
  });

  it('metin tüm dolu alanları içerir; Türkiye saatiyle tarih; İYS onayı yazılır', () => {
    const { text } = leadEpostaVerisi(tanisma, simdi).message;
    expect(text).toContain('Telefon: 05321234567');
    expect(text).toContain('Öğrenci adı: Can Yılmaz');
    expect(text).toContain('Paket: Kedi');
    expect(text).toContain('Kampanya (UTM): source=instagram');
    expect(text).toContain('Kampanya mesajı onayı (İYS): Evet');
    expect(text).toContain('13:30');
    expect(text).not.toContain('Burs');
  });

  it('Elsa Bursu başvurusu: burs başlığı ve burs alanları', () => {
    const belge = leadEpostaVerisi(
      {
        ...tanisma,
        basvuruTuru: 'burs',
        paket: null,
        burs: { sehir: 'Van', okul: 'Van Lisesi', gerekce: 'Gelir yetersiz.' },
      },
      simdi
    );
    expect(belge.message.subject.startsWith('Yeni Elsa Bursu başvurusu: Ayşe Yılmaz')).toBe(true);
    expect(belge.message.text).toContain('Burs: gerekçe: Gelir yetersiz.');
  });

  it('tekrar başvuru başlığı', () => {
    expect(leadEpostaVerisi({ ...tanisma, tekrar: true }, simdi).message.subject).toMatch(
      /^Tekrar tanışma talebi/
    );
  });

  it('HTML kaçırılır: formdan gelen metin e-postada etiket olarak çalışmaz', () => {
    const belge = leadEpostaVerisi({ ...tanisma, not: '<script>alert(1)</script>' }, simdi);
    expect(belge.message.html).not.toContain('<script>');
    expect(belge.message.html).toContain('&lt;script&gt;');
    expect(htmlKacir(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });

  it('geçersiz e-postada yanıt adresi eklenmez; başvuru yoksa null', () => {
    expect(leadEpostaVerisi({ ...tanisma, email: 'gecersiz' }, simdi)).not.toHaveProperty('replyTo');
    expect(leadEpostaVerisi(null, simdi)).toBeNull();
  });
});
