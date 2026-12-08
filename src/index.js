#!/usr/bin/env node
// Google Pin Botu: CSV/JSON'daki konumları koordinata çevirir ve Google Haritalar pinleri üretir.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseCsv } from './csv.js';
import { Geocoder } from './geocode.js';
import { toKml, toGeoJson, toHtml, toLinksCsv } from './exporters.js';

const HELP = `
Kullanım: node src/index.js <girdi.csv|girdi.json> [seçenekler]

Seçenekler:
  -o, --cikti <klasör>   Çıktı klasörü (varsayılan: cikti)
  -b, --baslik <metin>   Harita başlığı (varsayılan: girdi dosyasının adı)
  -f, --format <liste>   Virgülle: kml,html,geojson,csv (varsayılan: hepsi)
      --dil <kod>        Geocoding dili (varsayılan: tr)
  -h, --help             Bu yardımı göster

Girdi sütunları (Türkçe ya da İngilizce):
  ad | name             Pinin adı (zorunlu)
  adres | address       Adres (lat/lng yoksa koordinata çevrilir)
  lat, lng              Koordinatlar (varsa adres sorgulanmaz)
  koordinat             "41.02,28.97" biçiminde tek sütun
  link                  Google Haritalar linki (içindeki koordinat alınır)
  aciklama | açıklama   Açıklama
  kategori | category   Kategori (her kategori ayrı renk/klasör olur)

Ortam değişkeni:
  GOOGLE_MAPS_API_KEY   Tanımlıysa adresler Google Geocoding API ile, yoksa
                        ücretsiz OpenStreetMap Nominatim ile çözülür.
`;

const pick = (row, ...keys) => {
  for (const k of keys) if (row[k] != null && String(row[k]).trim() !== '') return String(row[k]).trim();
  return '';
};

const num = (s) => {
  if (s === '' || s == null) return NaN;
  return Number(String(s).replace(',', '.'));
};

const validCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// Google Haritalar linklerinden koordinat çıkarır: .../@41.02,28.97,15z  |  ?query=41.02,28.97  |  !3d41.02!4d28.97
export function coordsFromLink(link) {
  const patterns = [/!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/, /@(-?\d+\.?\d*),(-?\d+\.?\d*)/, /[?&](?:q|query|ll|destination)=(-?\d+\.?\d*),\s*(-?\d+\.?\d*)/];
  for (const re of patterns) {
    const m = link.match(re);
    if (m) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return null;
}

function normalize(row) {
  let lat = num(pick(row, 'lat', 'enlem', 'latitude'));
  let lng = num(pick(row, 'lng', 'lon', 'long', 'boylam', 'longitude'));

  const combined = pick(row, 'koordinat', 'konum', 'coordinates');
  if (!validCoord(lat, lng) && combined) {
    // "41.02, 28.97" (nokta ondalık) ya da "41,02 28,97" / "41,02;28,97" (Türkçe virgül ondalık)
    const tr = combined.match(/^\s*(-?\d+(?:,\d+)?)\s*[;\s]\s*(-?\d+(?:,\d+)?)\s*$/);
    const parts = tr ? [tr[1], tr[2]] : combined.split(/[,;\s]+/);
    lat = num(parts[0]); lng = num(parts[1]);
  }
  const link = pick(row, 'link', 'url', 'google_maps');
  if (!validCoord(lat, lng) && link) {
    const c = coordsFromLink(link);
    if (c) ({ lat, lng } = c);
  }

  return {
    ad: pick(row, 'ad', 'isim', 'name', 'title', 'baslik', 'başlık'),
    adres: pick(row, 'adres', 'address'),
    aciklama: pick(row, 'aciklama', 'açıklama', 'description', 'not'),
    kategori: pick(row, 'kategori', 'category', 'tur', 'tür') || 'Genel',
    lat, lng,
  };
}

async function readInput(file) {
  const text = await readFile(file, 'utf8');
  if (file.toLowerCase().endsWith('.json')) {
    const data = JSON.parse(text);
    const rows = Array.isArray(data) ? data : data.pins ?? [];
    return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase(), v])));
  }
  return parseCsv(text);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      cikti: { type: 'string', short: 'o', default: 'cikti' },
      baslik: { type: 'string', short: 'b' },
      format: { type: 'string', short: 'f', default: 'kml,html,geojson,csv' },
      dil: { type: 'string', default: 'tr' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help || positionals.length === 0) {
    console.log(HELP);
    process.exit(values.help ? 0 : 1);
  }

  const input = positionals[0];
  const baseName = path.basename(input, path.extname(input));
  const title = values.baslik ?? baseName;
  const formats = new Set(values.format.split(',').map((s) => s.trim().toLowerCase()));
  const outDir = values.cikti;
  await mkdir(outDir, { recursive: true });

  const rows = (await readInput(input)).map(normalize);
  const geocoder = new Geocoder({
    apiKey: process.env.GOOGLE_MAPS_API_KEY,
    cacheFile: path.join(outDir, '.geocode-cache.json'),
    language: values.dil,
  });
  await geocoder.load();

  console.log(`📍 ${rows.length} satır okundu (${input}). Geocoding: ${geocoder.provider}`);

  const pins = [];
  const failed = [];
  for (const [i, r] of rows.entries()) {
    const label = r.ad || `satır ${i + 2}`;
    if (!r.ad) r.ad = r.adres || `Pin ${i + 1}`;

    if (validCoord(r.lat, r.lng)) {
      pins.push(r);
      console.log(`  ✔ ${label}  (${r.lat}, ${r.lng})`);
      continue;
    }
    if (!r.adres) {
      failed.push({ label, sebep: 'koordinat ya da adres yok' });
      console.log(`  ✘ ${label}  koordinat ya da adres yok`);
      continue;
    }
    try {
      const g = await geocoder.geocode(r.adres);
      if (!g) {
        failed.push({ label, sebep: 'adres bulunamadı' });
        console.log(`  ✘ ${label}  adres bulunamadı: "${r.adres}"`);
        continue;
      }
      pins.push({ ...r, lat: g.lat, lng: g.lng });
      console.log(`  ✔ ${label}  (${g.lat.toFixed(6)}, ${g.lng.toFixed(6)})  ← ${r.adres}`);
    } catch (err) {
      const msg = err.cause?.message ? `${err.message} (${err.cause.message})` : err.message;
      failed.push({ label, sebep: msg });
      console.log(`  ✘ ${label}  hata: ${msg}`);
    }
  }
  await geocoder.save();

  const written = [];
  const out = async (name, content) => {
    const p = path.join(outDir, name);
    await writeFile(p, content);
    written.push(p);
  };
  if (formats.has('kml')) await out(`${baseName}.kml`, toKml(pins, title));
  if (formats.has('html')) await out(`${baseName}.html`, toHtml(pins, title));
  if (formats.has('geojson')) await out(`${baseName}.geojson`, toGeoJson(pins));
  if (formats.has('csv')) await out(`${baseName}-linkler.csv`, toLinksCsv(pins));

  console.log(`\n✅ ${pins.length} pin hazır, ${failed.length} başarısız.`);
  for (const w of written) console.log(`   → ${w}`);
  if (formats.has('kml')) {
    console.log(`\nGoogle Haritalar'a eklemek için: https://www.google.com/maps/d/ → "Yeni harita oluştur"`);
    console.log(`→ "İçe aktar" → ${baseName}.kml dosyasını seç.`);
  }
  if (failed.length) process.exitCode = 2;
}

main().catch((err) => {
  console.error('Hata:', err.message);
  process.exit(1);
});
