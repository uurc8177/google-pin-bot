// Adres -> koordinat (geocoding).
// GOOGLE_MAPS_API_KEY tanımlıysa Google Geocoding API, değilse ücretsiz OpenStreetMap Nominatim kullanılır.
// Sonuçlar diskte önbelleğe alınır; aynı adres ikinci kez sorgulanmaz.

import { readFile, writeFile } from 'node:fs/promises';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const USER_AGENT = 'google-pin-bot/1.0';

export class Geocoder {
  constructor({ apiKey, cacheFile, language = 'tr', region = 'tr' } = {}) {
    this.apiKey = apiKey;
    this.cacheFile = cacheFile;
    this.language = language;
    this.region = region;
    this.cache = {};
    this.lastRequest = 0;
    this.provider = apiKey ? 'google' : 'nominatim';
  }

  async load() {
    if (!this.cacheFile) return;
    try { this.cache = JSON.parse(await readFile(this.cacheFile, 'utf8')); } catch { this.cache = {}; }
  }

  async save() {
    if (!this.cacheFile) return;
    await writeFile(this.cacheFile, JSON.stringify(this.cache, null, 2));
  }

  async geocode(address) {
    const key = `${this.provider}:${address.toLowerCase()}`;
    if (key in this.cache) return this.cache[key];

    // Nominatim kullanım kuralı: saniyede en fazla 1 istek. Google için de nazik bir aralık.
    const minGap = this.provider === 'nominatim' ? 1100 : 100;
    const wait = this.lastRequest + minGap - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastRequest = Date.now();

    const result = this.provider === 'google' ? await this.#google(address) : await this.#nominatim(address);
    if (result) this.cache[key] = result; // başarısızları önbelleğe alma, sonra tekrar denensin
    return result;
  }

  async #google(address) {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', address);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('language', this.language);
    url.searchParams.set('region', this.region);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Google Geocoding HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'ZERO_RESULTS') return null;
    if (data.status !== 'OK') throw new Error(`Google Geocoding: ${data.status} ${data.error_message ?? ''}`.trim());
    const r = data.results[0];
    return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, formatted: r.formatted_address };
  }

  async #nominatim(address) {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', address);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '1');
    url.searchParams.set('accept-language', this.language);
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const data = await res.json();
    if (!data.length) return null;
    return { lat: Number(data[0].lat), lng: Number(data[0].lon), formatted: data[0].display_name };
  }
}
