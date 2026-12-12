/**
 * firestore_rules_yapi.test.js — Firestore kural dosyasının derleme karmaşıklığı regresyon testi
 *
 * 2026-12-11: firestore.rules üretimde "Ruleset is too complex to compile. Reduce the number
 * of functions declared in the same scope ... or move helper functions into the match blocks
 * that use them." hatasıyla reddedildi. Firebase, bir kapsamda tanımlanan her fonksiyonu
 * altındaki her match bloğu için ayrıca derliyor; bu test o "fonksiyon kopyası" sayısını ölçer.
 *
 * Emülatör bu sınırı uygulamaz. Kural değişikliğini üretim derleyicisinde denemek için:
 * Actions → "Fonksiyon ve Kural Yayını" → Run workflow → kural-derleme-testi.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const kurallar = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

function enYakinMatch(yigin) {
  for (let i = yigin.length - 1; i >= 0; i--) {
    if (yigin[i].tur === 'match') return yigin[i].dugum;
  }
  return null;
}

// Yorumları atar; match bloklarını ve içlerinde tanımlanan fonksiyonları ağaç olarak çıkarır
function kapsamAgaci(metin) {
  const temiz = metin.replace(/\/\/[^\n]*/g, '');
  const belirtec = /(match\s+\S+\s*\{|function\s+(\w+)\s*\([^)]*\)\s*\{|\{|\})/g;
  const kok = { yol: '(kök)', fonksiyonlar: [], altlar: [] };
  const yigin = [{ tur: 'match', dugum: kok }];
  let eslesme;
  while ((eslesme = belirtec.exec(temiz))) {
    const parca = eslesme[1];
    if (parca.startsWith('match')) {
      const dugum = { yol: parca.replace(/^match\s+|\s*\{$/g, ''), fonksiyonlar: [], altlar: [] };
      enYakinMatch(yigin).altlar.push(dugum);
      yigin.push({ tur: 'match', dugum });
    } else if (parca.startsWith('function')) {
      enYakinMatch(yigin).fonksiyonlar.push(eslesme[2]);
      yigin.push({ tur: 'fonksiyon' });
    } else if (parca === '{') {
      yigin.push({ tur: 'diger' });
    } else {
      yigin.pop();
    }
  }
  return kok;
}

// Her match bloğu, kendisinde ve üst bloklarında tanımlı tüm fonksiyonları derler
function fonksiyonKopyasi(dugum, gorunen = 0) {
  const burada = gorunen + dugum.fonksiyonlar.length;
  const kendisi = dugum.yol === '(kök)' ? 0 : burada;
  return kendisi + dugum.altlar.reduce((top, alt) => top + fonksiyonKopyasi(alt, burada), 0);
}

function blokBul(dugum, yol) {
  if (dugum.yol === yol) return dugum;
  for (const alt of dugum.altlar) {
    const bulunan = blokBul(alt, yol);
    if (bulunan) return bulunan;
  }
  return null;
}

describe('kural dosyası ölçümü (ölçüm aracının kendisi)', () => {
  it('fonksiyon kopyalarını iç içe bloklara göre doğru sayar', () => {
    const ornek = `
      service cloud.firestore {
        match /databases/{database}/documents {
          function a() { return true; }
          function b() { return true; }
          match /x/{id} {
            function c() { return true; }
            match /y/{id2} { allow read: if a(); }
          }
          match /z/{id} { allow read: if b(); }
        }
      }`;
    // databases: 2, x: 3, y: 3, z: 2
    expect(fonksiyonKopyasi(kapsamAgaci(ornek))).toBe(10);
  });
});

describe('firestore.rules — derleme karmaşıklığı sınırı', () => {
  const agac = kapsamAgaci(kurallar);
  const veritabani = blokBul(agac, '/databases/{database}/documents');
  const ogrenciler = blokBul(agac, '/ogrenciler/{ogrenciId}');

  it('veritabanı ve /ogrenciler blokları bulunur (ölçüm boşa çalışmıyor)', () => {
    expect(veritabani).not.toBeNull();
    expect(ogrenciler).not.toBeNull();
    expect(veritabani.altlar.length).toBeGreaterThan(30);
  });

  it('veritabanı düzeyinde en fazla 6 yardımcı fonksiyon tanımlıdır', () => {
    expect(veritabani.fonksiyonlar.length).toBeLessThanOrEqual(6);
  });

  it('yalnızca /ogrenciler altında kullanılan yardımcılar /ogrenciler bloğunda tanımlıdır', () => {
    ['isVeli', 'isKendisi', 'isOgrencininKocu', 'isVelininOgrencisi'].forEach(ad => {
      expect(ogrenciler.fonksiyonlar).toContain(ad);
      expect(veritabani.fonksiyonlar).not.toContain(ad);
    });
  });

  it('toplam fonksiyon kopyası, üretimde reddedilen sürümün (672) çok altında kalır', () => {
    expect(fonksiyonKopyasi(agac)).toBeLessThanOrEqual(450);
  });
});
