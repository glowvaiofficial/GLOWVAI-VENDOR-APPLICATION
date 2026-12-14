/** The road a delivery partner takes to this store. Pure. The server sends a Google encoded polyline (precision 5). */
export interface LatLng {
  latitude: number;
  longitude: number;
}

export function decodePolyline(encoded: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      if (i >= encoded.length) return null;
      b = encoded.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat === null || dLng === null) return [];
    lat += dLat;
    lng += dLng;
    out.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return out;
}

export interface ApproachLine {
  points: LatLng[];
  rider: LatLng;
  store: LatLng;
}

/** Reads the server's `line` object; null when anything is missing or malformed (the card then shows only the minutes). */
export function readApproachLine(raw: unknown): ApproachLine | null {
  const l = raw as { polyline?: unknown; rider?: { lat?: unknown; lng?: unknown }; store?: { lat?: unknown; lng?: unknown } } | null | undefined;
  if (!l || typeof l.polyline !== 'string') return null;
  const rLat = Number(l.rider?.lat), rLng = Number(l.rider?.lng), sLat = Number(l.store?.lat), sLng = Number(l.store?.lng);
  if (![rLat, rLng, sLat, sLng].every(Number.isFinite)) return null;
  const points = decodePolyline(l.polyline);
  if (points.length < 2) return null;
  return { points, rider: { latitude: rLat, longitude: rLng }, store: { latitude: sLat, longitude: sLng } };
}
