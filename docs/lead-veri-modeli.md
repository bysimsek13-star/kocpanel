# Lead Veri Modeli — Web Sitesi ↔ kocpanel CRM Sözleşmesi

Bu belge, ElsWay web sitesinin (`elsway.com.tr`, ayrı repo) tanışma formundan gelen
talepleri `kocpaneli` Firebase projesindeki **`leads`** koleksiyonuna nasıl yazdığını
ve kocpanel CRM'inin bunları nasıl okuduğunu tanımlar. Web sitesi reposundaki
`docs/data-model.md` bu belgeyle aynı kalmalıdır.

---

## 1. Akış

```
Veli tanışma formunu doldurur (eski site: elsway.com.tr ana sayfa; yeni site: /tanisma)
  → CF tanismaFormu (HTTP POST, europe-west1) — functions/tanisma.js
      - CORS: yalnızca elsway.com.tr, www., elsway.web.app, elsway.firebaseapp.com
      - honeypot (`website`) + IP özeti başına saatte 5 istek + alan doğrulaması
      - zorunlu onaylar: kvkk, acikRiza, veliOnayi
      - Aynı telefonla son 30 günde lead var mı?
          hayır → leads/{yeniId} oluştur + leads/{id}/basvurular/{bid} (tekrar: false)
          evet  → mevcut lead'i güncelle + basvurular/{bid} (tekrar: true)
  → CF leadBasvuruBildirim (basvurular onCreate)
      - info@elsway.com.tr'ye e-posta: `mail` koleksiyonuna belge yazılır, Firebase
        "Trigger Email from Firestore" uzantısı SMTP ile gönderir (functions/leadEposta.js).
        Yanıt adresi başvuranın e-postası. Kuyruk belgeleri 30 gün sonra gece silinir.
      - aktif admin + finans kullanıcılarına `bildirimler` kaydı
      - bildirimPushGonder push'u gönderir (telefon/e-posta push'a yazılmaz)
  → CRM'de lead "Yeni Talep" aşamasında, "🌐 Web formu" etiketiyle görünür
      - 2 saat içinde aranmazsa kartta "⏱ X saattir aranmadı" uyarısı
```

İstemci (tarayıcı) `leads` koleksiyonuna **hiçbir koşulda** yazamaz veya okuyamaz.
Yazma yalnızca `tanismaFormu` Cloud Function'ı tarafından (Admin SDK) yapılır; okuma yalnızca
kocpanel'deki `admin` ve `finans` rolleri içindir (`firestore.rules`).

---

## 2. `leads/{leadId}` — kök doküman

CRM'in elle girilen lead'lerle aynı alanları kullanır; web'e özgü bilgiler `web` altında.

| Alan | Tip | Web formunda değer | Not |
|---|---|---|---|
| `adSoyad` | string | Başvuranın adı soyadı (veli veya öğrenci) | CRM listesinde görünen isim |
| `telefon` | string | `05XXXXXXXXX` (11 hane, normalize) | Mükerrer kontrolün anahtarı |
| `email` | string \| null | Opsiyonel | |
| `basvuran` | `'Veli' \| 'Öğrenci'` | Formda seçilir | CRM `BASVURAN_TIPLERI` |
| `ogrenciAdi` | string \| null | Başvuran öğrenciyse adı; veli dolduruysa formdaki öğrenci adı (eski formda yoksa `null`) | Mükerrer başvuruda boşsa doldurulur |
| `ticariIletiOnayi` | bool | Son başvurudaki ticari elektronik ileti (İYS) onayı; isteğe bağlı | |
| `sinif` | string | CRM `SINIFLAR` değerlerinden biri | `8. Sınıf`, `11. Sınıf`, `12. Sınıf`, `Mezun` … |
| `sinavTipi` | string | 7–8. sınıf `LGS`, 9–10. sınıf `Maarif`, 11/12/Mezun `Bilinmiyor` (YKS alanı formda sorulmuyor) | CRM `SINAV_TIPLERI` |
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
| `basvuruTuru` | string | `tanisma` veya `burs` (Elsa Bursu) |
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
| `burs` | map \| null | Burs başvurusunda `{ sehir, okul, gerekce }`; tanışmada `null`. Özel nitelikli veri istenmez |
| `appCheck` | string | `gecerli` · `gecersiz` · `yok` (eski site jeton göndermez) |
| `olusturma` | Timestamp | |
| `onayZamani` | Timestamp | Onayların verildiği sunucu zamanı |

### `onaylar`

| Alan | Tip | Açıklama |
|---|---|---|
| `kvkkAydinlatma` | `true` | Aydınlatma metnini okudum |
| `acikRizaIletisim` | `true` | İletişim için açık rıza |
| `veliBeyani` | `true` | 18 yaş altı öğrenci için veli onayı beyanı |
| `ticariIleti` | bool | Ticari elektronik ileti (İYS) onayı; isteğe bağlı |
| `metinSurumu` | string | Onaylanan metinlerin sürümü (ör. `2026-12-kvkk-v1`) |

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

## 8. `tanismaFormu` istek sözleşmesi

`POST https://europe-west1-kocpaneli.cloudfunctions.net/tanismaFormu`, `Content-Type: application/json`

| Alan | Zorunlu | Not |
|---|---|---|
| `isim` | ✓ | 3–100 karakter |
| `telefon` | ✓ | TR cep; `0555…`, `555…`, `+90 555…` kabul edilir |
| `email` | | |
| `sinif` | ✓ | `7. Sınıf` … `12. Sınıf`, `Mezun` (sonuna `— LGS` vb. eklenebilir) |
| `basvuran` | ✓ | `Veli` veya `Öğrenci` |
| `ogrenciAdi` | | Veli dolduruyorsa öğrencinin adı (en fazla 100 karakter); öğrenci dolduruyorsa yok sayılır |
| `kvkk`, `acikRiza`, `veliOnayi` | ✓ | `true` veya `"on"` (HTML checkbox) |
| `mesaj`, `uygunZaman` | | serbest metin |
| `segment`, `paket`, `kod` | | URL'den (`?paket=aslan&segment=yks&kod=...`) |
| `utm_source` … `utm_content`, `sayfa`, `referrer` | | kaynak takibi |
| `metinSurumu` | | onaylanan metinlerin sürümü |
| `iys` | | ticari elektronik ileti onayı (isteğe bağlı) |
| `tur` | | `tanisma` (varsayılan) veya `burs` |
| `bursGerekce` | burs için ✓ | en az 30 karakter; `bursSehir`, `bursOkul` isteğe bağlı |
| `website` | | **honeypot** — gerçek kullanıcıda boş kalır; doluysa kayıt yazılmaz |

Başlık: `X-Firebase-AppCheck` — elsway.com.tr ve önizleme adresinden gelen isteklerde zorunlu.

Yanıtlar: `200 {ok:true}` · `400 {hata}` (kullanıcıya gösterilebilir Türkçe mesaj) · `401 {hata}` (App Check) · `405` · `429 {hata}` · `500 {hata}`.

## 9. Koç adayı çalışması (`tur: 'koc-degerlendirme'`)

`elsway.com.tr/koc-degerlendirme?davet=...` sayfası aynı uç noktaya gönderir. **Lead açılmaz**,
CRM'e yazılmaz. Kod: `functions/kocDegerlendirme.js`, `functions/kocDegerlendirmeKaydi.js`.

Her adayın linkinde kişiye özel, tek kullanımlık bir kod vardır. Gönderimde tek işlemde üç şey
yazılır (ya hepsi ya hiçbiri):

- `mail`: info@elsway.com.tr için e-posta (yanıt adresi adayın e-postası, 30 gün sonra silinir)
- `kocDegerlendirmeleri/{kodun özeti}`: çalışmanın ikinci kaydı (`ad`, cevaplar, süreler, `ozet`:
  e-posta metni, `bosBolumler`)
- `kocDegerlendirmeKodlari/{kodun özeti}`: `gonderildi: true`, `gonderimTarihi`

Kod kaydında kod ya da ad açık durmaz: belge kimliği kodun SHA-256 özeti, `adSifreli` adın kodla
şifrelenmiş hâlidir. İki koleksiyon da güvenlik kurallarındaki genel redle istemcilere kapalıdır;
Firebase Console'dan yalnızca proje sahibi okur.

| Alan | Zorunlu | Not |
|---|---|---|
| `kod` | ✓ | linkteki kod |
| `isim`, `email` | ✓ | |
| `ogrenci` | ✓ | `deniz` (YKS) veya `ela` (LGS); ikisi de kurgu |
| `program` | ✓ | 7 günlük dizi (pazartesiden); her gün en fazla 10 `{ tip, baslangic, bitis, ders, icerik }`, hepsi boş olabilir. `tip` paneldeki etüt tipleri, saat `HH:MM` ya da boş, `ders` öğrencinin ders listesinden ya da boş |
| `veliMesajlari` | ✓ | velinin mesajlarına en fazla 2 cevap, sırayla; her biri en fazla 1000 karakter |
| `ogrenciMesajlari` | ✓ | öğrencinin mesajlarına en fazla 3 cevap, sırayla; her biri en fazla 1000 karakter |
| `sureler` | | `{ toplam, program, veli, mesaj }`, etkin geçirilen saniye |
| `website` | | honeypot |

Aday boş ya da yarım çalışmayı onaylayarak gönderebilir; boş bölümler e-postada “Boş bırakıldı”
diye yazar.

Hız sınırı: IP özeti başına saatte 5 (tanışma formundan ayrı sayılır). App Check aynı şekilde zorunlu.
Ek yanıtlar: `403 {hata, kod: 'gecersiz'}` · `409 {hata, kod: 'kullanildi'}`.

Sayfa açılınca `{ tur: 'koc-degerlendirme-kod', kod }` sorar → `200 {kod: 'acik' | 'gecersiz' |
'kullanildi'}`; aday adı dönmez (saatte 60 istek).
