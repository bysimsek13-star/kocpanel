// CRM lead test verisi — yalnızca farkı override et
export function makeLead(overrides = {}) {
  return {
    id: 'lead1',
    adSoyad: 'Test Veli',
    telefon: '05550000000',
    email: '',
    basvuran: 'Veli',
    sinavTipi: 'TYT',
    sinif: '12. Sınıf',
    kaynak: 'Web Sitesi',
    kademe: 'Arandı',
    durum: 'Aktif',
    sorumlu: '',
    ogrenciyeDonusturuldu: false,
    olusturmaTarihi: new Date('2026-12-11T08:00:00+03:00'),
    guncellenmeTarihi: new Date('2026-12-11T08:00:00+03:00'),
    ...overrides,
  };
}
