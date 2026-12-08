// Sıralama ızgarası sonucunu tek dosyalık HTML ısı haritası raporuna çevirir.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function rankColor(rank) {
  if (rank == null) return '#c62828';
  if (rank <= 3) return '#2e7d32';
  if (rank <= 10) return '#f9a825';
  return '#ef6c00';
}

export function toGridHtml(result) {
  const { target, keyword, stats, points, competitors, settings, demo, date } = result;
  const dateText = new Date(date).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' });
  const compRows = competitors.slice(0, 8).map((c, i) => `
      <tr><td>${i + 1}</td><td>${esc(c.name)}</td><td>${c.top3}</td><td>${c.rating ? `${c.rating} ★ (${c.reviews ?? 0})` : '–'}</td></tr>`).join('');

  const data = {
    target: { name: target.name, lat: target.lat, lng: target.lng, address: target.address },
    points: points.map((p) => ({ lat: p.lat, lng: p.lng, rank: p.rank, color: rankColor(p.rank), top3: p.top3Names })),
  };

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sıralama Izgarası: ${esc(target.name)} – ${esc(keyword)}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1f2328; background: #f6f7f9; }
  .wrap { display: grid; grid-template-columns: 360px 1fr; height: 100vh; }
  aside { padding: 20px; overflow-y: auto; background: #fff; border-right: 1px solid #e3e6ea; }
  #map { height: 100%; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .sub { color: #59636e; font-size: 13px; margin-bottom: 16px; }
  .kw { display: inline-block; background: #eef2ff; color: #3730a3; padding: 3px 9px; border-radius: 999px; font-size: 13px; font-weight: 600; }
  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 16px 0; }
  .stat { background: #f6f7f9; border-radius: 10px; padding: 12px; }
  .stat b { display: block; font-size: 24px; font-variant-numeric: tabular-nums; }
  .stat span { font-size: 12px; color: #59636e; }
  h2 { font-size: 14px; margin: 20px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td, th { text-align: left; padding: 6px 4px; border-bottom: 1px solid #eef0f2; }
  th { color: #59636e; font-weight: 500; font-size: 12px; }
  .legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; color: #59636e; }
  .legend i { display: inline-block; width: 11px; height: 11px; border-radius: 50%; margin-right: 4px; vertical-align: -1px; }
  .meta { font-size: 12px; color: #59636e; margin-top: 18px; line-height: 1.6; }
  .demo { background: #fff4e5; border: 1px solid #f9a825; color: #8a5300; padding: 10px; border-radius: 8px; font-size: 13px; margin-bottom: 14px; font-weight: 600; }
  .rank-pin { display: flex; align-items: center; justify-content: center; border-radius: 50%; color: #fff; font-weight: 700;
              font-size: 13px; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35); }
  @media (max-width: 800px) { .wrap { grid-template-columns: 1fr; grid-template-rows: auto 60vh; height: auto; } }
  @media print { .wrap { grid-template-columns: 300px 1fr; } }
</style>
</head>
<body>
<div class="wrap">
<aside>
  ${demo ? '<div class="demo">⚠ ÖRNEK VERİ: Bu rapor demo modunda üretildi, gerçek Google sonuçları değildir.</div>' : ''}
  <h1>${esc(target.name)}</h1>
  <div class="sub">${esc(target.address)}</div>
  <span class="kw">“${esc(keyword)}”</span>

  <div class="stats">
    <div class="stat"><b>${stats.avgRank}</b><span>Ortalama sıra*</span></div>
    <div class="stat"><b>%${stats.top3Share}</b><span>İlk 3 payı</span></div>
    <div class="stat"><b>%${stats.top10Share}</b><span>İlk 10 payı</span></div>
    <div class="stat"><b>%${stats.foundShare}</b><span>Görünürlük (ilk ${settings.depth})</span></div>
  </div>

  <div class="legend">
    <span><i style="background:#2e7d32"></i>1–3</span>
    <span><i style="background:#f9a825"></i>4–10</span>
    <span><i style="background:#ef6c00"></i>11–${settings.depth}</span>
    <span><i style="background:#c62828"></i>${settings.depth}+</span>
  </div>

  <h2>En güçlü rakipler</h2>
  ${competitors.length ? `<table><tr><th>#</th><th>İşletme</th><th>İlk 3'te</th><th>Puan</th></tr>${compRows}</table>`
    : '<div class="sub">Rakip verisi yok.</div>'}
  <div class="sub" style="margin-top:6px">“İlk 3'te”: ${stats.total} noktanın kaçında ilk 3'te çıktığı.</div>

  <div class="meta">
    Izgara: ${settings.size}×${settings.size} (${stats.total} nokta), aralık ${settings.spacingKm} km<br>
    Tarih: ${esc(dateText)}<br>
    Kaynak: ${demo ? 'Demo (rastgele)' : 'Google Places API'}<br>
    * Listede çıkmayan noktalar ${settings.depth + 1}. sıra sayılır.
  </div>
</aside>
<div id="map"></div>
</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const data = ${JSON.stringify(data).replace(/</g, '\\u003c')};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const map = L.map('map');
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
  maxZoom: 20, subdomains: 'abcd', attribution: '&copy; OpenStreetMap katkıda bulunanlar &copy; CARTO'
}).addTo(map);
const group = L.featureGroup().addTo(map);
for (const p of data.points) {
  const icon = L.divIcon({ className: '', iconSize: [32, 32],
    html: '<div class="rank-pin" style="width:32px;height:32px;background:' + p.color + '">' + (p.rank ?? '${settings.depth}+') + '</div>' });
  const top = (p.top3 || []).map((n, i) => (i + 1) + '. ' + esc(n)).join('<br>');
  L.marker([p.lat, p.lng], { icon }).bindPopup('<b>Sıra: ' + (p.rank ?? 'ilk ${settings.depth} dışında') + '</b>' +
    (top ? '<br><br><small>Bu noktada ilk 3:</small><br>' + top : '')).addTo(group);
}
L.marker([data.target.lat, data.target.lng], {
  // Merkezdeki sıra dairesini kapatmasın diye sağ üst köşeye kaydırılır ve tıklamayı engellemez.
  icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [-8, 30],
    html: '<div title="' + esc(data.target.name) + '" style="font-size:18px;line-height:18px">⭐</div>' }),
  zIndexOffset: 1000, interactive: false,
}).addTo(map);
map.fitBounds(group.getBounds().pad(0.1));
</script>
</body>
</html>
`;
}
