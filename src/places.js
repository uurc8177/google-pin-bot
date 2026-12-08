// Google Places API (New) istemcisi: Text Search ve Place Details.
// Belgeler: https://developers.google.com/maps/documentation/places/web-service/text-search

const BASE = 'https://places.googleapis.com/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class PlacesClient {
  constructor({ apiKey, language = 'tr', region = 'TR' }) {
    if (!apiKey) throw new Error('GOOGLE_MAPS_API_KEY tanımlı değil');
    this.apiKey = apiKey;
    this.language = language;
    this.region = region;
    this.requestCount = 0;
  }

  async #request(url, { method = 'GET', fieldMask, body } = {}) {
    for (let attempt = 1; ; attempt++) {
      this.requestCount++;
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.apiKey,
          'X-Goog-FieldMask': fieldMask,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return res.json();

      const text = await res.text();
      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt < 4) {
        await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }
      let msg = text;
      try { msg = JSON.parse(text).error?.message ?? text; } catch {}
      throw new Error(`Places API HTTP ${res.status}: ${msg}`);
    }
  }

  // center verilirse sonuçlar o noktaya göre önceliklendirilir (o noktada arama yapan kullanıcıyı taklit eder).
  async searchText({ query, center, radius = 1000, fields = ['id'], pageSize = 20 }) {
    const body = { textQuery: query, pageSize, languageCode: this.language, regionCode: this.region };
    if (center) {
      body.locationBias = { circle: { center: { latitude: center.lat, longitude: center.lng }, radius } };
    }
    const data = await this.#request(`${BASE}/places:searchText`, {
      method: 'POST',
      fieldMask: fields.map((f) => `places.${f}`).join(','),
      body,
    });
    return data.places ?? [];
  }

  async details(placeId, fields = ['id', 'displayName']) {
    return this.#request(`${BASE}/places/${encodeURIComponent(placeId)}?languageCode=${this.language}`, {
      fieldMask: fields.join(','),
    });
  }
}

export const placeName = (p) => p?.displayName?.text ?? p?.displayName ?? '';
export const placeLocation = (p) => p?.location ? { lat: p.location.latitude, lng: p.location.longitude } : null;
