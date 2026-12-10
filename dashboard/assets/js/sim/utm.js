// WGS84 -> UTM zone 32N (EPSG:25832, ETRS89 ~ WGS84 at this precision).
// Krueger series as in pyproj/PROJ "etmerc"; accuracy < 1 mm in the region.
const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, lon0 = 9 * Math.PI / 180, E0 = 500000;
const n = f / (2 - f), A = (a / (1 + n)) * (1 + n * n / 4 + n ** 4 / 64);
const al = [n / 2 - (2 / 3) * n * n + (5 / 16) * n ** 3 + (41 / 180) * n ** 4,
  (13 / 48) * n * n - (3 / 5) * n ** 3 + (557 / 1440) * n ** 4,
  (61 / 240) * n ** 3 - (103 / 140) * n ** 4, (49561 / 161280) * n ** 4];
const e2 = 2 * Math.sqrt(n) / (1 + n);
export function toUtm32(lat, lon) {
  const phi = lat * Math.PI / 180, lam = lon * Math.PI / 180 - lon0;
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2 * Math.atanh(e2 * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 4; j++) { x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return { x: E0 + k0 * A * x, y: k0 * A * y };
}
