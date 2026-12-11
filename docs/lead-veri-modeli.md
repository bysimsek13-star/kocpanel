# Lead Veri Modeli — Web Sitesi ↔ kocpanel CRM Sözleşmesi

Bu belge, ElsWay web sitesinin (`elsway.com.tr`, ayrı repo) tanışma formundan gelen
talepleri `kocpaneli` Firebase projesindeki **`leads`** koleksiyonuna nasıl yazdığını
ve kocpanel CRM'inin bunları nasıl okuduğunu tanımlar. Web sitesi reposundaki
`docs/data-model.md` bu belgeyle aynı kalmalıdır.

---

## 1. Akış

```
Veli /tanisma formunu doldurur
  → Web sunucusu (Next.js Route Handler, Admin SDK)
      - App Check + honeypot + hız sınırı (IP ve telefon) + zod doğrulama
      - Aynı telefonla son 30 günde lead var mı?
          hayır → leads/{yeniId} oluştur + leads/{id}/basvurular/{bid} (tekrar: false)
          evet  → mevcut lead'i güncelle + basvurular/{bid} (tekrar: true)
  → CF leadBasvuruBildirim (basvurular onCreate)
      - aktif admin + finans kullanıcılarına `bildirimler` kaydı
      - bildirimPushGonder push'u gönderir (telefon/e-posta push'a yazılmaz)
  → CRM'de lead "Yeni Talep" aşamasında, "🌐 Web formu" etiketiyle görünür
      - 2 saat içinde aranmazsa kartta "⏱ X saattir aranmadı" uyarısı
```

İstemci (tarayıcı) `leads` koleksiyonuna **hiçbir koşulda** yazamaz veya okuyamaz.
Yazma yalnızca web sunucusunun servis hesabıyla (Admin SDK) yapılır; okuma yalnızca
kocpanel'deki `admin` ve `finans` rolleri içindir (`firestore.rules`).

---

## 2. `leads/{leadId}` — kök doküman

CRM'in elle girilen lead'lerle aynı alanları kullanır; web'e özgü bilgiler `web` altında.

| Alan | Tip | Web formunda değer | Not |
|---|---|---|---|
| `adSoyad` | string | Veli adı soyadı | CRM listesinde görünen isim |
| `telefon` | string | `05XXXXXXXXX` (11 hane, normalize) | Mükerrer kontrolün anahtarı |
| `email` | string \| null | Opsiyonel | |
| `basvuran` | `'Veli'` | Sabit | CRM `BASVURAN_TIPLERI` |
| `ogrenciAdi` | string | Öğrenci adı | |
| `sinif` | string | CRM `SINIFLAR` değerlerinden biri | `8. Sınıf`, `11. Sınıf`, `12. Sınıf`, `Mezun` … |
| `sinavTipi` | string | `LGS` / `Maarif` / `Bilinmiyor` (YKS'de alan bilinmiyorsa) | CRM `SINAV_TIPLERI` |
| `kaynak` | string | `Armut` / `Instagram` / `Web Sitesi` | `utm_source` ve referrer'dan türetilir |
| `kanal` | `'web'` | Sabit | Elle girilenlerde alan yok. Bildirim ve etiket buna bakar |
| `kademe` | string | `'Yeni Talep'` | Bkz. §4 |
| `durum` | string | `'Aktif'` | CRM `DURUMLAR` |
| `sorumlu` | string | `''` | CRM'de atanır |
| `ogrenciyeDonusturuldu` | bool | `false` | |
| `olusturmaTarihi` | Timestamp | sunucu zamanı | |
| `guncellenmeTarihi` | Timestamp | sunucu zamanı | CRM bu alana göre sıralar |
| `sonAktiviteTarihi` | Timestamp | sunucu zamanı | KVKK saklama süresi buna göre |
| `web` | map | Bkz. aşağı | Son başvurunun özeti |

### `web` alt nesnesi

| Alan | Tip | Açıklama |
|---|---|---|
| `segment` | `'yks' \| 'lgs' \| 'maarif'` | |
| `paket` | `'kedi' \| 'aslan' \| null` | URL'den `?paket=` veya formdan |
| `uygunZaman` | string \| null | Veli'nin uygun arama zamanı |
| `not` | string \| null | Serbest metin (max 1000 karakter) |
| `indirimKodu` | string \| null | URL'den `?kod=`; yalnızca kaydedilir, doğrulama Faz 4'te |
| `utm` | map | `source`, `medium`, `campaign`, `term`, `content` (yoksa alan yok) |
| `landingPage` | string | İlk girilen sayfa yolu |
| `referrer` | string \| null | `document.referrer` alan adı |
| `basvuruSayisi` | number | Bu lead'e bağlı toplam web başvurusu |

---

## 3. `leads/{leadId}/basvurular/{basvuruId}` — başvuru geçmişi

Her form gönderimi bir doküman; lead kökü yalnızca son özeti tutar. Yazma yalnızca
web sunucusu; okuma admin/finans. Bu dokümanın oluşması bildirimi tetikler.

| Alan | Tip | Açıklama |
|---|---|---|
| `veliAdi`, `ogrenciAdi`, `telefon`, `email`, `sinif` | | Gönderilen hâliyle |
| `segment`, `paket`, `uygunZaman`, `not`, `indirimKodu`, `utm`, `landingPage`, `referrer` | | `web` ile aynı anlam |
| `tekrar` | bool | 30 gün içinde aynı telefonla ikinci+ başvuru mu |
| `onaylar` | map | **KVKK ispatı** — aşağıda |
| `olusturma` | Timestamp | |

### `onaylar`

| Alan | Tip | Açıklama |
|---|---|---|
| `kvkkAydinlatma` | `true` | Aydınlatma metnini okudum |
| `acikRizaIletisim` | `true` | İletişim için açık rıza |
| `veliBeyani` | `true` | 18 yaş altı öğrenci için veli onayı beyanı |
| `metinSurumu` | string | Onaylanan metinlerin sürümü (ör. `2026-12-kvkk-v1`) |
| `zaman` | Timestamp | Sunucu zamanı |

Üç onay da `true` değilse sunucu kaydı reddeder. Formda kutular önceden işaretli değildir.
IP adresi saklanmaz (veri minimizasyonu); hız sınırı için yalnızca IP'nin tuzlu özeti
`rateLimits` koleksiyonunda kısa süreli tutulur.

---

## 4. Satış aşamaları (`kademe`)

```
Yeni Talep → Arandı → Tanışma Planlandı → Tanışma Yapıldı → Teklif Verildi → Kazanıldı
                                                                           ↘ Kaybedildi
```

- Kanal bilgisi (telefon, WhatsApp, mesaj) aşama değildir; `gorusmeler` alt koleksiyonunda tutulur.
- Eski kayıtlardaki değerler okunurken eşlenir (`src/admin/crm/crmUtils.js → kademeNormalize`),
  veri taşıma yapılmaz:
  `Dönüş Yapıldı`, `Mesaj Gönderildi`, `WhatsApp` → `Arandı`; `Telefon Görüşmesi` → `Tanışma Yapıldı`.
- Faz 4 (ödeme): `Teklif Verildi` ile `Kazanıldı` arasına `Ödeme Linki Gönderildi` eklenecek;
  PayTR başarılı callback'i lead'i otomatik `Kazanıldı` yapacak (`onboardingApplications.leadId`).

## 5. Mükerrer başvuru kuralı

- Aynı `telefon` ile **son 30 gün** içinde oluşturulmuş, anonimleştirilmemiş bir lead varsa yeni
  lead açılmaz: `basvurular`'a `tekrar: true` kaydı eklenir, kökte `web` özeti,
  `guncellenmeTarihi`, `sonAktiviteTarihi` ve `web.basvuruSayisi` güncellenir.
- O lead `Kaybedildi` aşamasındaysa `Yeni Talep`'e geri alınır (yeniden ilgi).
- 30 günden eskiyse yeni lead açılır.

## 6. KVKK saklama

- CF `leadSaklamaTemizligi` her gece 04:30'da çalışır.
- `kademe == 'Kaybedildi'` ve `sonAktiviteTarihi` **12 aydan** eski lead'lerin kişisel verileri
  silinir (`adSoyad: 'Anonim'`, telefon/e-posta/not vb. `null`), alt koleksiyonları silinir;
  istatistik alanları (kaynak, kademe, tarihler) kalır.
- **Varsayılan olarak kapalıdır.** Açmak için Firestore'da `featureFlags/leadSaklama`
  dokümanı: `{ aktif: true, ay: 12 }`. Süre avukat onayından sonra kesinleştirilmelidir.

## 7. Bildirim

- Tip: `yeni_lead` veya `lead_tekrar`; `route: '/crm'`; `entityId: leadId`.
- Alıcılar: `rol` `admin` veya `finans` olan ve `aktif !== false` kullanıcılar.
- Push metni yalnızca veli adı + segment + paket içerir (kilit ekranında telefon/e-posta görünmez).
