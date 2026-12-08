#!/usr/bin/env node
// Sıralama ızgarası (local rank grid): bir işletmenin, bir anahtar kelimede, şehrin farklı noktalarında
// Google sonuçlarında kaçıncı sırada çıktığını ölçer ve HTML ısı haritası raporu üretir.

import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { PlacesClient, placeName, placeLocation } from './places.js';
import { toGridHtml } from './report.js';

const HELP = `
Kullanım:
  node src/grid.js --isletme "<işletme adı>" --kelime "<anahtar kelime>" [seçenekler]

Seçenekler:
  -i, --isletme <ad>     Ölçülecek işletmenin adı (ilçe/şehir eklemek eşleşmeyi kolaylaştırır)
      --place-id <id>    İşletmenin Google Place ID'si (--isletme yerine, en kesin yöntem)
  -k, --kelime <liste>   Anahtar kelime(ler), virgülle: "diş kliniği,implant"
  -m, --merkez <yer>     Izgara merkezi: "40.99,29.03" ya da yer adı (varsayılan: işletmenin konumu)
  -g, --izgara <n>       Izgara boyu, tek sayı: 3, 5, 7, 9, 11, 13 (varsayılan: 7 → 49 nokta)
  -a, --aralik <mesafe>  Noktalar arası mesafe: 500m, 1km, 2.5km (varsayılan: 1km)
  -o, --cikti <klasör>   Çıktı klasörü (varsayılan: cikti)
      --demo             API anahtarı olmadan, RASTGELE örnek veriyle rapor üretir
  -h, --help             Bu yardımı göster

Ortam değişkeni:
  GOOGLE_MAPS_API_KEY    Google Cloud'da "Places API (New)" etkinleştirilmiş anahtar

Maliyet: tarama başına (ızgara × ızgara × kelime sayısı) Text Search isteği yapılır.
Izgara noktalarında sadece yer kimliği (ID) istenir; isim/puan yalnızca ilk 3 rakipler için alınır.
`;

const DEPTH = 20; // Text Search tek sayfada en fazla 20 sonuç döner

function parseDistanceKm(s) {
  const m = String(s).trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(km|m)?$/);
  if (!m) throw new Error(`Geçersiz mesafe: ${s} (örnek: 500m, 1km)`);
  return m[2] === 'm' ? Number(m[1]) / 1000 : Number(m[1]);
}

function parseLatLng(s) {
  const m = String(s).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

export function makeGrid(center, size, spacingKm) {
  const half = (size - 1) / 2;
  const dLat = spacingKm / 110.574;
  const dLng = spacingKm / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const points = [];
  for (let row = half; row >= -half; row--) {
    for (let col = -half; col <= half; col++) {
      points.push({ lat: +(center.lat + row * dLat).toFixed(6), lng: +(center.lng + col * dLng).toFixed(6) });
    }
  }
  return points;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

export function computeStats(points) {
  const total = points.length;
  const pct = (n) => Math.round((n / total) * 100);
  const ranks = points.map((p) => p.rank ?? DEPTH + 1);
  return {
    total,
    avgRank: (ranks.reduce((a, b) => a + b, 0) / total).toFixed(1),
    top3Share: pct(points.filter((p) => p.rank && p.rank <= 3).length),
    top10Share: pct(points.filter((p) => p.rank && p.rank <= 10).length),
    foundShare: pct(points.filter((p) => p.rank).length),
  };
}

const slug = (s) => s.toLowerCase()
  .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c])
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// ---------- Gerçek tarama (Google Places API) ----------

async function resolveTarget(client, { isletme, placeId, centerHint }) {
  const fields = ['id', 'displayName', 'formattedAddress', 'location'];
  let p;
  if (placeId) {
    p = await client.details(placeId, fields);
  } else {
    const found = await client.searchText({ query: isletme, center: centerHint, radius: 20000, fields, pageSize: 5 });
    if (!found.length) throw new Error(`"${isletme}" bulunamadı. Adı ilçe/şehirle birlikte yazın ya da --place-id kullanın.`);
    p = found[0];
  }
  return { id: p.id, name: placeName(p), address: p.formattedAddress ?? '', ...placeLocation(p) };
}

async function scanKeyword(client, { target, keyword, points, radiusM }) {
  let done = 0;
  const scanned = await mapLimit(points, 4, async (pt) => {
    const places = await client.searchText({ query: keyword, center: pt, radius: radiusM, fields: ['id'] });
    const ids = places.map((p) => p.id);
    const idx = ids.indexOf(target.id);
    done++;
    process.stdout.write(`\r    ${done}/${points.length} nokta tarandı`);
    return { ...pt, rank: idx >= 0 ? idx + 1 : null, top3: ids.slice(0, 3) };
  });
  process.stdout.write('\n');
  return scanned;
}

async function competitorsFrom(client, scanned, targetId) {
  const counts = new Map();
  for (const p of scanned) for (const id of p.top3) if (id !== targetId) counts.set(id, (counts.get(id) ?? 0) + 1);

  // İsim ve puan sadece ilk 3'te görünen işletmeler için çekilir (en fazla 40 istek).
  const ids = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a)).slice(0, 40);
  const info = new Map();
  await mapLimit(ids, 4, async (id) => {
    try {
      const d = await client.details(id, ['id', 'displayName', 'rating', 'userRatingCount']);
      info.set(id, { name: placeName(d), rating: d.rating, reviews: d.userRatingCount });
    } catch { info.set(id, { name: id }); }
  });
  return { counts, info };
}

// ---------- Demo (rastgele örnek veri) ----------

function demoScan(target, points) {
  const rivals = ['Rakip A', 'Rakip B', 'Rakip C', 'Rakip D', 'Rakip E', 'Rakip F'];
  return points.map((pt) => {
    const km = Math.hypot((pt.lat - target.lat) * 110.574, (pt.lng - target.lng) * 85);
    const raw = Math.round(1 + km * 1.6 + Math.random() * 4 - 1.5);
    const rank = raw > DEPTH ? null : Math.max(1, raw);
    const pool = [...rivals].sort(() => Math.random() - 0.5);
    const top3 = rank && rank <= 3 ? pool.slice(0, 3).map((n, i) => (i === rank - 1 ? target.id : n)) : pool.slice(0, 3);
    return { ...pt, rank, top3 };
  });
}

// ---------- Ana akış ----------

async function main() {
  const { values } = parseArgs({
    options: {
      isletme: { type: 'string', short: 'i' },
      'place-id': { type: 'string' },
      kelime: { type: 'string', short: 'k' },
      merkez: { type: 'string', short: 'm' },
      izgara: { type: 'string', short: 'g', default: '7' },
      aralik: { type: 'string', short: 'a', default: '1km' },
      cikti: { type: 'string', short: 'o', default: 'cikti' },
      demo: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help || !values.kelime || (!values.isletme && !values['place-id'])) {
    console.log(HELP);
    process.exit(values.help ? 0 : 1);
  }

  const size = Number(values.izgara);
  if (!Number.isInteger(size) || size < 3 || size > 15 || size % 2 === 0) throw new Error('--izgara 3 ile 15 arasında tek sayı olmalı');
  const spacingKm = parseDistanceKm(values.aralik);
  const radiusM = Math.max(100, Math.round((spacingKm * 1000) / 2));
  const keywords = values.kelime.split(',').map((s) => s.trim()).filter(Boolean);
  const demo = Boolean(values.demo);

  let client = null;
  let target;
  let center = values.merkez ? parseLatLng(values.merkez) : null;

  if (demo) {
    console.log('⚠ DEMO MODU: rastgele örnek veri üretilecek, gerçek Google sonucu DEĞİLDİR.');
    center ??= { lat: 40.9903, lng: 29.029 };
    target = { id: '__demo__', name: values.isletme ?? 'Örnek İşletme', address: 'Örnek adres', ...center };
  } else {
    client = new PlacesClient({ apiKey: process.env.GOOGLE_MAPS_API_KEY });
    if (values.merkez && !center) {
      const [p] = await client.searchText({ query: values.merkez, fields: ['location'], pageSize: 1 });
      if (!p) throw new Error(`Merkez bulunamadı: ${values.merkez}`);
      center = placeLocation(p);
    }
    target = await resolveTarget(client, { isletme: values.isletme, placeId: values['place-id'], centerHint: center });
    center ??= { lat: target.lat, lng: target.lng };
    console.log(`🎯 İşletme: ${target.name} — ${target.address}`);
    console.log(`   Place ID: ${target.id}  (yanlış işletmeyse --place-id ile belirtin)`);
  }

  const points = makeGrid(center, size, spacingKm);
  await mkdir(values.cikti, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);

  for (const keyword of keywords) {
    console.log(`🔎 "${keyword}" — ${size}×${size} ızgara, ${spacingKm} km aralık`);
    let scanned, competitors;

    if (demo) {
      scanned = demoScan(target, points);
      const counts = new Map();
      for (const p of scanned) for (const id of p.top3) if (id !== target.id) counts.set(id, (counts.get(id) ?? 0) + 1);
      competitors = [...counts].sort((a, b) => b[1] - a[1]).map(([name, top3]) => ({ name, top3 }));
      scanned = scanned.map((p) => ({ ...p, top3Names: p.top3.map((id) => (id === target.id ? target.name : id)) }));
    } else {
      scanned = await scanKeyword(client, { target, keyword, points, radiusM });
      const { counts, info } = await competitorsFrom(client, scanned, target.id);
      const nameOf = (id) => (id === target.id ? target.name : info.get(id)?.name ?? '');
      competitors = [...counts].sort((a, b) => b[1] - a[1])
        .map(([id, top3]) => ({ id, top3, ...info.get(id) }))
        .filter((c) => c.name);
      scanned = scanned.map((p) => ({ ...p, top3Names: p.top3.map(nameOf).filter(Boolean) }));
    }

    const stats = computeStats(scanned);
    const result = {
      demo, date: new Date().toISOString(), keyword, target, stats, competitors,
      settings: { size, spacingKm, radiusM, depth: DEPTH },
      points: scanned,
    };

    const base = path.join(values.cikti, `izgara-${slug(target.name)}-${slug(keyword)}-${stamp}${demo ? '-demo' : ''}`);
    await writeFile(`${base}.json`, JSON.stringify(result, null, 2));
    await writeFile(`${base}.html`, toGridHtml(result));
    console.log(`   Ortalama sıra ${stats.avgRank} · İlk 3 %${stats.top3Share} · İlk 10 %${stats.top10Share} · Görünürlük %${stats.foundShare}`);
    console.log(`   → ${base}.html`);
  }

  if (client) console.log(`\nToplam API isteği: ${client.requestCount}`);
}

main().catch((err) => {
  console.error('\nHata:', err.message);
  process.exit(1);
});
