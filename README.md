# Google Pin Botu 📍

Adres veya koordinat listeni (CSV/JSON) alır, adresleri koordinata çevirir ve
**Google Haritalar'a aktarılabilir pinler** üretir. Ek paket gerektirmez (Node.js 18+).

## Hızlı başlangıç

```bash
node src/index.js ornek.csv
```

`cikti/` klasöründe şunlar oluşur:

| Dosya | Ne işe yarar |
|---|---|
| `ornek.kml` | **Google My Maps**'e içe aktarılır, pinler Google Haritalar'da görünür |
| `ornek.html` | Tarayıcıda açılan interaktif harita (renkli pinler, "Google Haritalar'da aç" ve "Yol tarifi" linkleri) |
| `ornek-linkler.csv` | Her pin için Google Haritalar ve yol tarifi linki (Excel'de açılır) |
| `ornek.geojson` | GIS araçları ve diğer haritalar için |

### Pinleri Google Haritalar'a ekleme
1. https://www.google.com/maps/d/ → **Yeni harita oluştur**
2. Katman altında **İçe aktar** → `cikti/ornek.kml` dosyasını seç
3. Harita Google hesabına kaydedilir; telefondaki Google Haritalar'da
   *Kaydedilenler → Haritalar* altında görünür.

## Girdi dosyası

```csv
ad,adres,lat,lng,aciklama,kategori
Galata Kulesi,,41.025631,28.974173,Tarihi kule,Tarihi
Anıtkabir,"Anıttepe, Ankara",,,Anıt mezar,Tarihi
```

- Koordinat varsa doğrudan kullanılır, yoksa **adres** koordinata çevrilir.
- `koordinat` sütunu (`41.02, 28.97` ya da `41,02 28,97`) ve
  `link` sütunu (Google Haritalar linki) da desteklenir.
- Her **kategori** ayrı renk ve KML'de ayrı klasör olur.
- Ayırıcı olarak `,` veya `;` kullanılabilir (Excel'in Türkçe CSV'si de okunur).
- İngilizce sütun adları da çalışır: `name, address, lat, lng, description, category`.

## Seçenekler

```bash
node src/index.js magazalar.csv -o cikti -b "Mağazalarımız" -f kml,html
```

| Seçenek | Açıklama |
|---|---|
| `-o, --cikti` | Çıktı klasörü (varsayılan `cikti`) |
| `-b, --baslik` | Harita başlığı |
| `-f, --format` | `kml,html,geojson,csv` (varsayılan: hepsi) |
| `--dil` | Geocoding dili (varsayılan `tr`) |

## Adres → koordinat (geocoding)

- **Varsayılan:** OpenStreetMap Nominatim. Ücretsizdir, anahtar gerekmez ama
  saniyede 1 adres sorgular. Bot bu sınırı kendiliğinden uygular.
- **Google ile (daha isabetli):** Google Cloud'da *Geocoding API*'yi açıp anahtar al:
  ```bash
  GOOGLE_MAPS_API_KEY=AIza... node src/index.js liste.csv
  ```
- Sonuçlar `cikti/.geocode-cache.json` dosyasında saklanır, aynı adres tekrar sorgulanmaz.
- Bulunamayan satırlar ekranda `✘` ile gösterilir. Bu durumda çıkış kodu `2` olur.

---

# Sıralama Izgarası (Local Rank Grid) 🗺️

Bir işletmenin bir anahtar kelimede, şehrin farklı noktalarında Google sonuçlarında
**kaçıncı sırada** çıktığını ölçer ve müşteriye gönderilebilir bir HTML ısı haritası raporu üretir.

```bash
node src/grid.js --isletme "X Diş Kliniği Kadıköy" --kelime "diş kliniği,implant" --izgara 7 --aralik 1km
```

Çıktı: `cikti/izgara-<işletme>-<kelime>-<tarih>.html` (rapor) ve `.json` (ham veri, sonra karşılaştırma için).

**Raporda:** her noktada sıra numarası (yeşil 1–3, sarı 4–10, turuncu 11–20, kırmızı 20+),
ortalama sıra, ilk 3 / ilk 10 payı, görünürlük ve en güçlü rakipler (puan ve yorum sayısıyla).

### API anahtarı olmadan denemek
```bash
node src/grid.js -i "Örnek Diş Kliniği" -k "diş kliniği" --demo
```
Demo modu **rastgele örnek veri** üretir ve raporda bunu açıkça yazar. Sadece görünümü denemek içindir.

### Google API anahtarı alma
1. https://console.cloud.google.com → yeni proje oluştur, faturalandırmayı aç
   (Google her ay belli bir ücretsiz kullanım kotası verir).
2. **APIs & Services → Library → "Places API (New)"** → Enable.
3. **Credentials → Create credentials → API key**. Anahtarı kısıtla: *API restrictions → Places API (New)*.
4. PowerShell'de:
   ```powershell
   $env:GOOGLE_MAPS_API_KEY="AIza..."
   node src/grid.js -i "X Diş Kliniği Kadıköy" -k "diş kliniği"
   ```

### Seçenekler
| Seçenek | Açıklama |
|---|---|
| `-i, --isletme` | İşletme adı (ilçe/şehir eklemek doğru eşleşmeyi kolaylaştırır) |
| `--place-id` | İşletmenin Google Place ID'si (en kesin yöntem) |
| `-k, --kelime` | Anahtar kelime(ler), virgülle ayrılmış. Her kelime ayrı rapor olur |
| `-m, --merkez` | Izgara merkezi: `40.99,29.03` ya da yer adı (varsayılan: işletmenin konumu) |
| `-g, --izgara` | 3, 5, 7, 9, 11, 13, 15 (varsayılan 7 → 49 nokta) |
| `-a, --aralik` | Noktalar arası mesafe: `500m`, `1km`, `2km` (varsayılan 1km) |

### Maliyet ve doğruluk
- Bir tarama = ızgara² × kelime sayısı istek. 7×7 ve bir kelime için 49 istek, ayrıca rakip isimleri için en fazla 40 istek.
- Izgara noktalarında sadece yer kimliği istenir; bu, Places API'nin en ucuz kademesidir.
  Güncel fiyatlar: https://developers.google.com/maps/billing-and-pricing/pricing
- Sonuçlar Google Places API'den gelir. Google Haritalar uygulamasındaki sıralamaya çok yakındır
  ama kişiselleştirme yüzünden birebir aynı olmayabilir. Raporlarda bunu belirtmek dürüst olur.
