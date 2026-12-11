/**
 * Decodes a Google encoded polyline string into an array of [latitude, longitude] pairs.
 * 
 * @param {string} encoded
 * @returns {Array<[number, number]>}
 */
export function decodePolyline(encoded) {
  if (!encoded || typeof encoded !== 'string') {
    return [];
  }

  const points = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = ((result & 1) ? ~(result >> 1) : (result >> 1));
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = ((result & 1) ? ~(result >> 1) : (result >> 1));
    lng += dlng;

    const latVal = lat / 1e5;
    const lngVal = lng / 1e5;
    if (
      Number.isFinite(latVal) &&
      Number.isFinite(lngVal) &&
      latVal >= -90 &&
      latVal <= 90 &&
      lngVal >= -180 &&
      lngVal <= 180
    ) {
      points.push([latVal, lngVal]);
    }
  }

  return points.length >= 2 ? points : [];
}
