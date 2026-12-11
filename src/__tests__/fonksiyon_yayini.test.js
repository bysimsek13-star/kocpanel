/**
 * fonksiyon_yayini.test.js — "Fonksiyon ve Kural Yayını" iş akışı sözleşme testi
 *
 * Production'a fonksiyon/kural yayınlayan iş akışının yanlışlıkla otomatik
 * tetiklenmesini veya main dışındaki kodu yayınlamasını engeller.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const yml = readFileSync(resolve(process.cwd(), '.github/workflows/fonksiyon-yayini.yml'), 'utf8');

describe('Fonksiyon ve Kural Yayını iş akışı', () => {
  it('yalnızca elle tetiklenir, push/PR/zamanlama ile çalışmaz', () => {
    expect(yml).toMatch(/^\s*workflow_dispatch:/m);
    expect(yml).not.toMatch(/^\s*(push|pull_request|pull_request_target|schedule):/m);
  });

  it('yalnızca main dalındaki kodu yayınlar', () => {
    expect(yml).toContain("if: github.ref == 'refs/heads/main'");
  });

  it('lead hedefi Firestore kurallarını ve üç lead fonksiyonunu yayınlar', () => {
    [
      'firestore:rules',
      'functions:tanismaFormu',
      'functions:leadBasvuruBildirim',
      'functions:leadSaklamaTemizligi',
    ].forEach(hedef => expect(yml).toContain(hedef));
  });

  it('etkileşimsiz yayınlar ve sonunda tanismaFormu canlılığını doğrular', () => {
    expect(yml).toContain('--non-interactive');
    expect(yml).toContain('europe-west1-kocpaneli.cloudfunctions.net/tanismaFormu');
    expect(yml).toContain('test "$kod" = "405"');
  });
});
