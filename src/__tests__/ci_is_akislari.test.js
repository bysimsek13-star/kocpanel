/**
 * ci_is_akislari.test.js — GitHub Actions iş akışı sözleşme testleri
 *
 * - "Fonksiyon ve Kural Yayını": production'a fonksiyon/kural yayınlayan iş akışının
 *   yanlışlıkla otomatik tetiklenmesini veya main dışındaki kodu yayınlamasını engeller.
 * - Deploy / E2E: Playwright'ın desteklemediği bir çalıştırıcıya düşülmesini engeller.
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

  const yayinIsi = yml.split(/\n {2}yayin:\n/)[1]?.split(/\n {2}kural-derleme-testi:\n/)[0] ?? '';
  const derlemeIsi = yml.split(/\n {2}kural-derleme-testi:\n/)[1] ?? '';

  it('yalnızca main dalındaki kodu yayınlar (derleme testi modunda yayın işi çalışmaz)', () => {
    expect(yayinIsi).toContain(
      "if: github.ref == 'refs/heads/main' && inputs.hedef != 'kural-derleme-testi'"
    );
  });

  it('kural derleme testi hiçbir şey yayınlamaz ve oluşturduğu ruleset’i siler', () => {
    expect(derlemeIsi).toContain("if: inputs.hedef == 'kural-derleme-testi'");
    expect(derlemeIsi).toContain('firebaserules.googleapis.com/v1/projects/kocpaneli/rulesets');
    expect(derlemeIsi).toContain('-X DELETE');
    expect(derlemeIsi).not.toContain('firebase-tools');
    expect(derlemeIsi).not.toContain('/releases');
  });

  it('yetki kontrolü fonksiyon yayınının gerektirdiği Extensions ve veritabanı izinlerini de sorar', () => {
    expect(yml).toContain('firebaseextensions.instances.list');
    expect(yml).toContain('datastore.databases.getMetadata');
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

describe('Deploy iş akışı — E2E çalıştırıcısı', () => {
  const deployYml = readFileSync(resolve(process.cwd(), '.github/workflows/deploy.yml'), 'utf8');
  const e2eCalistirici = deployYml.split(/\n {2}e2e:\n/)[1]?.match(/runs-on:\s*(\S+)/)?.[1];
  const playwrightSurumu = JSON.parse(
    readFileSync(resolve(process.cwd(), 'node_modules/@playwright/test/package.json'), 'utf8')
  ).version;
  const [ana, ara] = playwrightSurumu.split('.').map(Number);

  it("Playwright 1.63'ten eskiyken E2E işi Ubuntu 24.04'te çalışır (26.04'te Chromium kurulamıyor)", () => {
    expect(e2eCalistirici).toBeTruthy();
    const eskiPlaywright = ana === 1 && ara < 63;
    expect(eskiPlaywright && e2eCalistirici !== 'ubuntu-24.04').toBe(false);
  });
});
