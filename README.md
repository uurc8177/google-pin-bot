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
