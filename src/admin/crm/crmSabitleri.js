// Satış aşamaları (kanal bilgisi görüşme kayıtlarında tutulur, burada değil)
export const KADEMELER = [
  'Yeni Talep',
  'Arandı',
  'Tanışma Planlandı',
  'Tanışma Yapıldı',
  'Teklif Verildi',
  'Kazanıldı',
  'Kaybedildi',
];

// Eski kademe değerleri — okurken yeni listeye eşlenir (veri taşıma yok)
export const ESKI_KADEME_ESLESME = {
  'Dönüş Yapıldı': 'Arandı',
  'Mesaj Gönderildi': 'Arandı',
  WhatsApp: 'Arandı',
  'Telefon Görüşmesi': 'Tanışma Yapıldı',
};

// Yeni talebe dönüş hedefi (saat) — aşılırsa kartta uyarı görünür
export const YANIT_HEDEF_SAAT = 2;

export const DURUMLAR = ['Aktif', 'Bekliyor', 'Soğuk', 'Kazanıldı', 'Kaybedildi'];

export const KAYNAKLAR = ['Armut', 'Instagram', 'Referans', 'Okul Ziyareti', 'Web Sitesi', 'Diğer'];

export const GORUSME_KANALLARI = ['Telefon', 'WhatsApp', 'Yüz yüze', 'Mesaj', 'E-posta'];

export const BASVURAN_TIPLERI = ['Veli', 'Öğrenci'];

export const SINAV_TIPLERI = [
  'LGS',
  'TYT',
  'Sayısal',
  'EA',
  'Sözel',
  'Dil',
  'Maarif',
  'Bilinmiyor',
];

export const SINIFLAR = [
  '5. Sınıf',
  '6. Sınıf',
  '7. Sınıf',
  '8. Sınıf',
  '9. Sınıf',
  '10. Sınıf',
  '11. Sınıf',
  '12. Sınıf',
  'Mezun',
];

export const KOMISYONLU_KAYNAKLAR = { Armut: true };

export const KADEME_RENK = {
  'Yeni Talep': '#0ea5e9',
  Arandı: '#6366f1',
  'Tanışma Planlandı': '#8b5cf6',
  'Tanışma Yapıldı': '#f59e0b',
  'Teklif Verildi': '#ef4444',
  Kazanıldı: '#22c55e',
  Kaybedildi: '#6b7280',
};

export const DURUM_RENK = {
  Aktif: '#22c55e',
  Bekliyor: '#f59e0b',
  Soğuk: '#94a3b8',
  Kazanıldı: '#22c55e',
  Kaybedildi: '#ef4444',
};
