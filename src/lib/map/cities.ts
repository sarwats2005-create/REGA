// Where to open the map when a school has no home pins yet (from the school's city).

export interface LatLng {
  lat: number;
  lng: number;
}

export const ERBIL: LatLng = { lat: 36.1912, lng: 44.0092 };

const CITIES: { names: string[]; center: LatLng }[] = [
  { names: ['erbil', 'arbil', 'irbil', 'hawler', 'hewler', 'hewlêr', 'هەولێر', 'أربيل', 'اربيل'], center: ERBIL },
  { names: ['sulaymaniyah', 'sulaimani', 'sulaymaniya', 'slemani', 'silêmanî', 'süleymaniye', 'سلێمانی', 'السليمانية'], center: { lat: 35.5613, lng: 45.4373 } },
  { names: ['duhok', 'dohuk', 'dahuk', 'دهۆک', 'دهوك'], center: { lat: 36.8669, lng: 42.9503 } },
  { names: ['kirkuk', 'kerkük', 'کەرکووک', 'كركوك'], center: { lat: 35.4681, lng: 44.3922 } },
  { names: ['halabja', 'هەڵەبجە', 'حلبجة'], center: { lat: 35.1778, lng: 45.9861 } },
  { names: ['zakho', 'zaxo', 'زاخۆ', 'زاخو'], center: { lat: 37.1436, lng: 42.6819 } },
  { names: ['soran', 'سۆران', 'سوران'], center: { lat: 36.6528, lng: 44.5456 } },
  { names: ['ranya', 'raniya', 'ڕانیە', 'رانية'], center: { lat: 36.255, lng: 44.8831 } },
  { names: ['baghdad', 'bağdat', 'بەغدا', 'بغداد'], center: { lat: 33.3152, lng: 44.3661 } },
  { names: ['mosul', 'musul', 'موسڵ', 'الموصل'], center: { lat: 36.335, lng: 43.1189 } },
  { names: ['basra', 'basra', 'بەسرە', 'البصرة'], center: { lat: 30.5085, lng: 47.7804 } },
];

export function cityCenter(city: string): LatLng {
  const key = city.trim().toLowerCase();
  if (!key) return ERBIL;
  return CITIES.find((c) => c.names.some((n) => key.includes(n)))?.center ?? ERBIL;
}

/** The middle of the homes we already know, so new pins start near them. */
export function middleOf(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}
