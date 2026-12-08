// Pin listesini farklı formatlara dönüştürür.
// pin = { ad, aciklama, kategori, adres, lat, lng }

import { toCsv } from './csv.js';

const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'ltblue'];
const HEX = { red: '#e53935', blue: '#1e88e5', green: '#43a047', yellow: '#fdd835', purple: '#8e24aa', orange: '#fb8c00', pink: '#d81b60', ltblue: '#4fc3f7' };

export const googleMapsLink = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
export const directionsLink = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

const xml = (s) => String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

function categoryColors(pins) {
  const cats = [...new Set(pins.map((p) => p.kategori || 'Genel'))];
  return new Map(cats.map((c, i) => [c, COLORS[i % COLORS.length]]));
}

// KML: Google My Maps (mymaps.google.com) ve Google Earth'e doğrudan içe aktarılabilir.
export function toKml(pins, title = 'Pinlerim') {
  const colors = categoryColors(pins);
  const styles = [...colors.values()].map((color) => `
    <Style id="pin-${color}">
      <IconStyle><Icon><href>https://maps.google.com/mapfiles/ms/icons/${color}-dot.png</href></Icon></IconStyle>
    </Style>`).join('');

  const folders = [...colors.keys()].map((cat) => {
    const placemarks = pins.filter((p) => (p.kategori || 'Genel') === cat).map((p) => `
      <Placemark>
        <name>${xml(p.ad)}</name>
        <description>${xml([p.aciklama, p.adres].filter(Boolean).join('\n'))}</description>
        <styleUrl>#pin-${colors.get(cat)}</styleUrl>
        <Point><coordinates>${p.lng},${p.lat},0</coordinates></Point>
      </Placemark>`).join('');
    return `
    <Folder>
      <name>${xml(cat)}</name>${placemarks}
    </Folder>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${xml(title)}</name>${styles}${folders}
  </Document>
</kml>
`;
}

export function toGeoJson(pins) {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: pins.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { ad: p.ad, aciklama: p.aciklama, kategori: p.kategori, adres: p.adres, google_maps: googleMapsLink(p) },
    })),
  }, null, 2);
}

export function toLinksCsv(pins) {
  const headers = ['ad', 'kategori', 'adres', 'lat', 'lng', 'google_maps', 'yol_tarifi'];
  return toCsv(headers, pins.map((p) => ({ ...p, google_maps: googleMapsLink(p), yol_tarifi: directionsLink(p) })));
}

// Tek dosyalık, tarayıcıda açılan interaktif harita (Leaflet + OpenStreetMap, API anahtarı gerekmez).
export function toHtml(pins, title = 'Pinlerim') {
  const colors = categoryColors(pins);
  const data = pins.map((p) => ({
    ad: p.ad, aciklama: p.aciklama, adres: p.adres, kategori: p.kategori || 'Genel',
    lat: p.lat, lng: p.lng, renk: HEX[colors.get(p.kategori || 'Genel')],
    gmaps: googleMapsLink(p), yol: directionsLink(p),
  }));
  const legend = [...colors].map(([c, col]) => `<span><i style="background:${HEX[col]}"></i>${xml(c)}</span>`).join('');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xml(title)}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>
  html, body { margin: 0; height: 100%; font-family: system-ui, sans-serif; }
  #map { position: absolute; inset: 0; }
  .panel { position: absolute; z-index: 1000; top: 10px; right: 10px; background: #fff; padding: 10px 12px;
           border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.2); font-size: 13px; max-width: 220px; }
  .panel h1 { font-size: 15px; margin: 0 0 6px; }
  .panel span { display: flex; align-items: center; gap: 6px; margin: 3px 0; }
  .panel i { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  .popup b { font-size: 14px; } .popup p { margin: 4px 0; } .popup a { margin-right: 8px; }
</style>
</head>
<body>
<div id="map"></div>
<div class="panel"><h1>${xml(title)}</h1><div>${data.length} pin</div>${legend}</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const pins = ${JSON.stringify(data).replace(/</g, '\\u003c')};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const map = L.map('map');
// Not: tile.openstreetmap.org, dosyadan (file://) açılan sayfaları engelliyor (403); bu yüzden CARTO ve Esri kullanılıyor.
const harita = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
  maxZoom: 20, subdomains: 'abcd',
  attribution: '&copy; OpenStreetMap katkıda bulunanlar &copy; CARTO'
}).addTo(map);
const uydu = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19, attribution: 'Görüntü &copy; Esri, Maxar, Earthstar Geographics'
});
L.control.layers({ 'Harita': harita, 'Uydu': uydu }, null, { position: 'topleft' }).addTo(map);
const group = L.featureGroup().addTo(map);
for (const p of pins) {
  L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', weight: 2, fillColor: p.renk, fillOpacity: 1 })
    .bindPopup('<div class="popup"><b>' + esc(p.ad) + '</b>' +
      (p.aciklama ? '<p>' + esc(p.aciklama) + '</p>' : '') +
      (p.adres ? '<p style="color:#666">' + esc(p.adres) + '</p>' : '') +
      '<p><a href="' + p.gmaps + '" target="_blank" rel="noopener">Google Haritalar\\'da aç</a>' +
      '<a href="' + p.yol + '" target="_blank" rel="noopener">Yol tarifi</a></p></div>')
    .addTo(group);
}
if (pins.length) map.fitBounds(group.getBounds().pad(0.2), { maxZoom: 15 }); else map.setView([39, 35], 6);
</script>
</body>
</html>
`;
}
