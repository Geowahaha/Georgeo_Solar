/**
 * Distance helpers for matching customers with nearby installers.
 * Province centres (provincial capitals, approximate) are the fallback location when
 * an installer or a lead has no exact pin.
 */
export const PROVINCE_CENTER: Record<string, [number, number]> = {
  กรุงเทพมหานคร: [13.7563, 100.5018],
  กระบี่: [8.0863, 98.9063],
  กาญจนบุรี: [14.0228, 99.5328],
  กาฬสินธุ์: [16.4322, 103.5061],
  กำแพงเพชร: [16.4828, 99.5227],
  ขอนแก่น: [16.4419, 102.836],
  จันทบุรี: [12.6114, 102.1039],
  ฉะเชิงเทรา: [13.6904, 101.0779],
  ชลบุรี: [13.3611, 100.9847],
  ชัยนาท: [15.1851, 100.1251],
  ชัยภูมิ: [15.8068, 102.0315],
  ชุมพร: [10.493, 99.18],
  เชียงราย: [19.9105, 99.8406],
  เชียงใหม่: [18.7883, 98.9853],
  ตรัง: [7.5563, 99.6114],
  ตราด: [12.2428, 102.5175],
  ตาก: [16.8798, 99.1258],
  นครนายก: [14.2069, 101.2131],
  นครปฐม: [13.8199, 100.0622],
  นครพนม: [17.392, 104.7697],
  นครราชสีมา: [14.9799, 102.0978],
  นครศรีธรรมราช: [8.4304, 99.9631],
  นครสวรรค์: [15.7047, 100.1372],
  นนทบุรี: [13.8591, 100.5217],
  นราธิวาส: [6.4255, 101.8253],
  น่าน: [18.7756, 100.773],
  บึงกาฬ: [18.3609, 103.6464],
  บุรีรัมย์: [14.993, 103.1029],
  ปทุมธานี: [14.0208, 100.525],
  ประจวบคีรีขันธ์: [11.812, 99.7973],
  ปราจีนบุรี: [14.0509, 101.3717],
  ปัตตานี: [6.8695, 101.2505],
  พระนครศรีอยุธยา: [14.3532, 100.5689],
  พะเยา: [19.1665, 99.9019],
  พังงา: [8.4501, 98.5255],
  พัทลุง: [7.6167, 100.0743],
  พิจิตร: [16.4429, 100.3487],
  พิษณุโลก: [16.8211, 100.2659],
  เพชรบุรี: [13.1119, 99.9447],
  เพชรบูรณ์: [16.419, 101.1606],
  แพร่: [18.1446, 100.1403],
  ภูเก็ต: [7.8804, 98.3923],
  มหาสารคาม: [16.1851, 103.3026],
  มุกดาหาร: [16.5453, 104.7235],
  แม่ฮ่องสอน: [19.3013, 97.9654],
  ยโสธร: [15.7944, 104.1453],
  ยะลา: [6.5411, 101.2804],
  ร้อยเอ็ด: [16.0538, 103.652],
  ระนอง: [9.9529, 98.6085],
  ระยอง: [12.6814, 101.2816],
  ราชบุรี: [13.5283, 99.8134],
  ลพบุรี: [14.7995, 100.6534],
  ลำปาง: [18.2888, 99.4909],
  ลำพูน: [18.5745, 99.0087],
  เลย: [17.4860, 101.7223],
  ศรีสะเกษ: [15.1186, 104.322],
  สกลนคร: [17.1545, 104.1348],
  สงขลา: [7.1898, 100.5954],
  สตูล: [6.6238, 100.0674],
  สมุทรปราการ: [13.5991, 100.5998],
  สมุทรสงคราม: [13.4098, 100.002],
  สมุทรสาคร: [13.5475, 100.2744],
  สระแก้ว: [13.824, 102.0646],
  สระบุรี: [14.5289, 100.9101],
  สิงห์บุรี: [14.8936, 100.3967],
  สุโขทัย: [17.0056, 99.8264],
  สุพรรณบุรี: [14.4745, 100.1177],
  สุราษฎร์ธานี: [9.1382, 99.3217],
  สุรินทร์: [14.8818, 103.4936],
  หนองคาย: [17.8783, 102.742],
  หนองบัวลำภู: [17.2218, 102.4260],
  อ่างทอง: [14.5896, 100.455],
  อำนาจเจริญ: [15.8656, 104.6258],
  อุดรธานี: [17.4138, 102.787],
  อุตรดิตถ์: [17.6201, 100.0993],
  อุทัยธานี: [15.3835, 100.0246],
  อุบลราชธานี: [15.2287, 104.8564],
};

export type LatLng = { lat: number; lng: number };

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Exact pin if known, otherwise the province centre, otherwise null. */
export function pointOf(lat: number | null | undefined, lng: number | null | undefined, province?: string | null): LatLng | null {
  if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return { lat: Number(lat), lng: Number(lng) };
  }
  const c = province ? PROVINCE_CENTER[province] : undefined;
  return c ? { lat: c[0], lng: c[1] } : null;
}

/** Province whose centre is closest to a pin (used when the address text has no province). */
export function nearestProvince(p: LatLng): string | null {
  let best: string | null = null;
  let bestKm = Infinity;
  for (const [name, [lat, lng]] of Object.entries(PROVINCE_CENTER)) {
    const d = haversineKm(p, { lat, lng });
    if (d < bestKm) {
      bestKm = d;
      best = name;
    }
  }
  // Outside Thailand: no guess.
  return bestKm < 250 ? best : null;
}

export const roundKm = (km: number) => (km < 10 ? Math.round(km * 10) / 10 : Math.round(km));
