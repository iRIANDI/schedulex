/**
 * Global IANA Timezone Catalog + Astronomical Coordinates + DST-Aware Offset Engine.
 * Supports ALL world IANA timezones (UTC-12:00 through UTC+14:00, including :30 and :45 offsets
 * and automatic Daylight Saving Time transitions) plus curated Indonesia & regional city presets.
 */

export interface WorldTimezoneOption {
  id: string;
  label: string;
  cityTitle: string;
  region: string;
  timezone: string;
  tzOffsetHours: number;
  offsetLabel: string;
  latitude: number;
  longitude: number;
  featured?: boolean;
  searchText: string;
}

export interface CityCoordinatePreset {
  id: string;
  label: string;
  timezone: string;
  tzOffsetHours: number;
  latitude: number;
  longitude: number;
}

/** Curated Indonesian & regional presets (kept backward-compatible with saved learner_profiles). */
export const FEATURED_CITY_PRESETS: CityCoordinatePreset[] = [
  { id: "manado", label: "Manado (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: 1.4748, longitude: 124.8421 },
  { id: "denpasar", label: "Denpasar / Bali (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -8.6705, longitude: 115.2126 },
  { id: "makassar", label: "Makassar (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -5.1477, longitude: 119.4327 },
  { id: "balikpapan", label: "Balikpapan (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -1.2379, longitude: 116.8529 },
  { id: "samarinda", label: "Samarinda (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -0.5022, longitude: 117.1536 },
  { id: "mataram", label: "Mataram / Lombok (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -8.5833, longitude: 116.1167 },
  { id: "kupang", label: "Kupang (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -10.1772, longitude: 123.607 },
  { id: "jakarta", label: "Jakarta (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: -6.2088, longitude: 106.8456 },
  { id: "bandung", label: "Bandung (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: -6.9175, longitude: 107.6191 },
  { id: "surabaya", label: "Surabaya (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: -7.2575, longitude: 112.7521 },
  { id: "yogyakarta", label: "Yogyakarta (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: -7.7956, longitude: 110.3695 },
  { id: "medan", label: "Medan (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: 3.5952, longitude: 98.6722 },
  { id: "pontianak", label: "Pontianak (WIB)", timezone: "Asia/Pontianak", tzOffsetHours: 7, latitude: -0.0263, longitude: 109.3425 },
  { id: "ambon", label: "Ambon (WIT)", timezone: "Asia/Jayapura", tzOffsetHours: 9, latitude: -3.6954, longitude: 128.1814 },
  { id: "jayapura", label: "Jayapura (WIT)", timezone: "Asia/Jayapura", tzOffsetHours: 9, latitude: -2.5916, longitude: 140.669 },
  { id: "singapore", label: "Singapore (SGT / UTC+8)", timezone: "Asia/Singapore", tzOffsetHours: 8, latitude: 1.3521, longitude: 103.8198 },
];

/** Exact astronomical coordinates `[latitude, longitude]` for 145+ major world IANA timezones. */
const IANA_COORDINATES: Record<string, [number, number]> = {
  // Pacific & UTC-12 .. UTC-9
  "Pacific/Pago_Pago": [-14.2756, -170.702],
  "Pacific/Midway": [28.2072, -177.3735],
  "Pacific/Niue": [-19.0544, -169.8672],
  "Pacific/Apia": [-13.8333, -171.7667],
  "Pacific/Honolulu": [21.3069, -157.8583],
  "Pacific/Tahiti": [-17.5516, -149.5585],
  "Pacific/Rarotonga": [-21.207, -159.775],
  "Pacific/Marquesas": [-9.0, -139.5],
  "America/Adak": [51.88, -176.6581],
  "America/Anchorage": [61.2181, -149.9003],
  "America/Juneau": [58.3019, -134.4197],
  "Pacific/Gambier": [-23.1167, -134.9667],

  // Americas (UTC-8 .. UTC-2)
  "America/Los_Angeles": [34.0522, -118.2437],
  "America/Vancouver": [49.2827, -123.1207],
  "America/Tijuana": [32.5149, -117.0382],
  "America/Whitehorse": [60.7212, -135.0568],
  "America/Denver": [39.7392, -104.9903],
  "America/Phoenix": [33.4484, -112.074],
  "America/Edmonton": [53.5461, -113.4938],
  "America/Boise": [43.615, -116.2023],
  "America/Chihuahua": [28.633, -106.0691],
  "America/Chicago": [41.8781, -87.6298],
  "America/Mexico_City": [19.4326, -99.1332],
  "America/Monterrey": [25.6866, -100.3161],
  "America/Winnipeg": [49.8951, -97.1384],
  "America/Regina": [50.4452, -104.6189],
  "America/Guatemala": [14.6349, -90.5069],
  "America/Costa_Rica": [9.9281, -84.0907],
  "America/El_Salvador": [13.6929, -89.2182],
  "America/Managua": [12.115, -86.2362],
  "America/Tegucigalpa": [14.0723, -87.1921],
  "America/Belize": [17.4995, -88.1976],
  "Pacific/Galapagos": [-0.9538, -90.9656],
  "Pacific/Easter": [-27.1127, -109.3497],
  "America/New_York": [40.7128, -74.006],
  "America/Toronto": [43.6532, -79.3832],
  "America/Detroit": [42.3314, -83.0458],
  "America/Bogota": [4.711, -74.0721],
  "America/Lima": [-12.0464, -77.0428],
  "America/Guayaquil": [-2.171, -79.9224],
  "America/Panama": [8.9824, -79.5199],
  "America/Havana": [23.1136, -82.3666],
  "America/Jamaica": [17.9712, -76.7936],
  "America/Nassau": [25.0443, -77.3504],
  "America/Port-au-Prince": [18.5944, -72.3074],
  "America/Cancun": [21.1619, -86.8515],
  "America/Caracas": [10.4806, -66.9036],
  "America/Halifax": [44.6488, -63.5752],
  "America/Santiago": [-33.4489, -70.6693],
  "America/La_Paz": [-16.4897, -68.1193],
  "America/Asuncion": [-25.2637, -57.5759],
  "America/Manaus": [-3.119, -60.0217],
  "America/Puerto_Rico": [18.4655, -66.1057],
  "America/Santo_Domingo": [18.4861, -69.9312],
  "America/Barbados": [13.1939, -59.5432],
  "America/Guyana": [6.8013, -58.1551],
  "Atlantic/Bermuda": [32.3078, -64.7505],
  "America/St_Johns": [47.5615, -52.7126],
  "America/Sao_Paulo": [-23.5505, -46.6333],
  "America/Argentina/Buenos_Aires": [-34.6037, -58.3816],
  "America/Montevideo": [-34.9011, -56.1645],
  "America/Fortaleza": [-3.7319, -38.5267],
  "America/Recife": [-8.0476, -34.877],
  "America/Belem": [-1.4558, -48.4902],
  "America/Paramaribo": [5.852, -55.2038],
  "America/Cayenne": [4.9224, -52.3135],
  "America/Nuuk": [64.1814, -51.7216],
  "America/Noronha": [-3.8549, -32.4233],
  "Atlantic/Azores": [37.7412, -25.6756],
  "Atlantic/Cape_Verde": [14.9177, -23.5092],

  // Europe & Africa (UTC+0 .. UTC+3)
  "Europe/London": [51.5074, -0.1278],
  "Europe/Dublin": [53.3498, -6.2603],
  "Europe/Lisbon": [38.7223, -9.1393],
  "Atlantic/Reykjavik": [64.1466, -21.9426],
  "Atlantic/Canary": [28.1235, -15.4363],
  "Africa/Casablanca": [33.5731, -7.5898],
  "Africa/Accra": [5.6037, -0.187],
  "Africa/Dakar": [14.7167, -17.4677],
  "Africa/Abidjan": [5.36, -4.0083],
  "Europe/Paris": [48.8566, 2.3522],
  "Europe/Berlin": [52.52, 13.405],
  "Europe/Amsterdam": [52.3676, 4.9041],
  "Europe/Brussels": [50.8503, 4.3517],
  "Europe/Madrid": [40.4168, -3.7038],
  "Europe/Rome": [41.9028, 12.4964],
  "Europe/Zurich": [47.3769, 8.5417],
  "Europe/Vienna": [48.2082, 16.3738],
  "Europe/Prague": [50.0755, 14.4378],
  "Europe/Warsaw": [52.2297, 21.0122],
  "Europe/Stockholm": [59.3293, 18.0686],
  "Europe/Oslo": [59.9139, 10.7522],
  "Europe/Copenhagen": [55.6761, 12.5683],
  "Europe/Budapest": [47.4979, 19.0402],
  "Europe/Belgrade": [44.7866, 20.4489],
  "Europe/Zagreb": [45.815, 15.9819],
  "Africa/Lagos": [6.5244, 3.3792],
  "Africa/Algiers": [36.7538, 3.0588],
  "Africa/Tunis": [36.8065, 10.1815],
  "Africa/Kinshasa": [-4.4419, 15.2663],
  "Africa/Luanda": [-8.839, 13.2894],
  "Europe/Athens": [37.9838, 23.7275],
  "Europe/Helsinki": [60.1699, 24.9384],
  "Europe/Bucharest": [44.4268, 26.1025],
  "Europe/Sofia": [42.6977, 23.3219],
  "Europe/Kyiv": [50.4501, 30.5234],
  "Europe/Riga": [56.9496, 24.1052],
  "Europe/Tallinn": [59.437, 24.7536],
  "Europe/Vilnius": [54.6872, 25.2797],
  "Africa/Cairo": [30.0444, 31.2357],
  "Africa/Johannesburg": [-26.2041, 28.0473],
  "Africa/Harare": [-17.8252, 31.0335],
  "Africa/Tripoli": [32.8872, 13.1913],
  "Asia/Jerusalem": [31.7683, 35.2137],
  "Asia/Beirut": [33.8938, 35.5018],
  "Asia/Nicosia": [35.1856, 33.3823],
  "Europe/Istanbul": [41.0082, 28.9784],
  "Europe/Moscow": [55.7558, 37.6173],
  "Europe/Minsk": [53.9006, 27.559],
  "Asia/Riyadh": [24.7136, 46.6753],
  "Asia/Baghdad": [33.3152, 44.3661],
  "Asia/Kuwait": [29.3759, 47.9774],
  "Asia/Qatar": [25.2854, 51.531],
  "Asia/Bahrain": [26.2285, 50.586],
  "Asia/Amman": [31.9454, 35.9284],
  "Asia/Damascus": [33.5138, 36.2765],
  "Africa/Nairobi": [-1.2921, 36.8219],
  "Africa/Addis_Ababa": [9.03, 38.74],
  "Africa/Dar_es_Salaam": [-6.7924, 39.2083],
  "Africa/Kampala": [0.3476, 32.5825],
  "Indian/Antananarivo": [-18.8792, 47.5079],

  // Middle East, South, Central, SE & East Asia (UTC+3:30 .. UTC+9)
  "Asia/Tehran": [35.6892, 51.389],
  "Asia/Dubai": [25.2048, 55.2708],
  "Asia/Muscat": [23.588, 58.3829],
  "Asia/Baku": [40.4093, 49.8671],
  "Asia/Tbilisi": [41.7151, 44.8271],
  "Asia/Yerevan": [40.1792, 44.4991],
  "Indian/Mauritius": [-20.1609, 57.5012],
  "Asia/Kabul": [34.5553, 69.2075],
  "Asia/Karachi": [24.8607, 67.0011],
  "Asia/Tashkent": [41.2995, 69.2401],
  "Asia/Ashgabat": [37.9601, 58.3261],
  "Asia/Dushanbe": [38.5598, 68.787],
  "Asia/Yekaterinburg": [56.8389, 60.6057],
  "Indian/Maldives": [4.1755, 73.5093],
  "Asia/Kolkata": [22.5726, 88.3639],
  "Asia/Calcutta": [22.5726, 88.3639],
  "Asia/Colombo": [6.9271, 79.8612],
  "Asia/Kathmandu": [27.7172, 85.324],
  "Asia/Katmandu": [27.7172, 85.324],
  "Asia/Dhaka": [23.8103, 90.4125],
  "Asia/Almaty": [43.222, 76.8512],
  "Asia/Bishkek": [42.8746, 74.5698],
  "Asia/Thimphu": [27.4728, 89.639],
  "Asia/Omsk": [54.9885, 73.3242],
  "Asia/Yangon": [16.8661, 96.1951],
  "Asia/Rangoon": [16.8661, 96.1951],
  "Asia/Bangkok": [13.7563, 100.5018],
  "Asia/Ho_Chi_Minh": [10.8231, 106.6297],
  "Asia/Saigon": [10.8231, 106.6297],
  "Asia/Phnom_Penh": [11.5564, 104.9282],
  "Asia/Vientiane": [17.9757, 102.6331],
  "Asia/Jakarta": [-6.2088, 106.8456],
  "Asia/Pontianak": [-0.0263, 109.3425],
  "Asia/Novosibirsk": [55.0084, 82.9357],
  "Asia/Krasnoyarsk": [56.0153, 92.8932],
  "Asia/Singapore": [1.3521, 103.8198],
  "Asia/Kuala_Lumpur": [3.139, 101.6869],
  "Asia/Kuching": [1.5533, 110.3592],
  "Asia/Brunei": [4.9031, 114.9398],
  "Asia/Makassar": [-5.1477, 119.4327],
  "Asia/Manila": [14.5995, 120.9842],
  "Asia/Hong_Kong": [22.3193, 114.1694],
  "Asia/Macau": [22.1987, 113.5439],
  "Asia/Shanghai": [31.2304, 121.4737],
  "Asia/Taipei": [25.033, 121.5654],
  "Asia/Ulaanbaatar": [47.8864, 106.9057],
  "Asia/Irkutsk": [52.287, 104.305],
  "Australia/Perth": [-31.9505, 115.8605],
  "Asia/Tokyo": [35.6762, 139.6503],
  "Asia/Seoul": [37.5665, 126.978],
  "Asia/Pyongyang": [39.0392, 125.7625],
  "Asia/Dili": [-8.5569, 125.5603],
  "Asia/Jayapura": [-2.5916, 140.669],
  "Asia/Yakutsk": [62.0355, 129.6755],
  "Pacific/Palau": [7.515, 134.5825],

  // Australia & Pacific (UTC+9:30 .. UTC+14)
  "Australia/Adelaide": [-34.9285, 138.6007],
  "Australia/Darwin": [-12.4634, 130.8456],
  "Australia/Brisbane": [-27.4698, 153.0251],
  "Australia/Sydney": [-33.8688, 151.2093],
  "Australia/Melbourne": [-37.8136, 144.9631],
  "Australia/Hobart": [-42.8821, 147.3272],
  "Australia/Lord_Howe": [-31.5553, 159.0821],
  "Asia/Vladivostok": [43.1155, 131.8855],
  "Pacific/Guam": [13.4443, 144.7937],
  "Pacific/Port_Moresby": [-9.4438, 147.1803],
  "Pacific/Noumea": [-22.2758, 166.458],
  "Pacific/Guadalcanal": [-9.4456, 159.9729],
  "Pacific/Efate": [-17.7333, 168.3273],
  "Pacific/Norfolk": [-29.0408, 167.9547],
  "Asia/Magadan": [59.5667, 150.8],
  "Pacific/Auckland": [-36.8485, 174.7633],
  "Pacific/Fiji": [-18.1416, 178.4419],
  "Pacific/Majuro": [7.0897, 171.3803],
  "Pacific/Tarawa": [1.3291, 172.979],
  "Asia/Kamchatka": [53.0245, 158.6435],
  "Pacific/Chatham": [-43.9535, -176.5597],
  "Pacific/Tongatapu": [-21.1789, -175.1982],
  "Pacific/Kiritimati": [1.8721, -157.4278],
  "UTC": [0, 0],
};

/** Fallback IANA timezone list in case an older runtime lacks `Intl.supportedValuesOf`. */
const FALLBACK_IANA_ZONES: string[] = [
  "Etc/GMT+12",
  "Pacific/Pago_Pago",
  "Pacific/Honolulu",
  "Pacific/Marquesas",
  "America/Anchorage",
  "America/Los_Angeles",
  "America/Vancouver",
  "America/Denver",
  "America/Phoenix",
  "America/Chicago",
  "America/Mexico_City",
  "America/New_York",
  "America/Toronto",
  "America/Bogota",
  "America/Lima",
  "America/Halifax",
  "America/Santiago",
  "America/Caracas",
  "America/St_Johns",
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "Atlantic/Azores",
  "UTC",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Africa/Casablanca",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Zurich",
  "Africa/Lagos",
  "Europe/Athens",
  "Europe/Helsinki",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Europe/Istanbul",
  "Europe/Moscow",
  "Asia/Riyadh",
  "Africa/Nairobi",
  "Asia/Tehran",
  "Asia/Dubai",
  "Asia/Kabul",
  "Asia/Karachi",
  "Asia/Tashkent",
  "Asia/Kolkata",
  "Asia/Colombo",
  "Asia/Kathmandu",
  "Asia/Dhaka",
  "Asia/Yangon",
  "Asia/Bangkok",
  "Asia/Ho_Chi_Minh",
  "Asia/Jakarta",
  "Asia/Pontianak",
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Makassar",
  "Asia/Manila",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Taipei",
  "Australia/Perth",
  "Asia/Seoul",
  "Asia/Tokyo",
  "Asia/Jayapura",
  "Australia/Adelaide",
  "Australia/Darwin",
  "Australia/Brisbane",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Australia/Lord_Howe",
  "Pacific/Noumea",
  "Pacific/Norfolk",
  "Pacific/Auckland",
  "Pacific/Fiji",
  "Pacific/Chatham",
  "Pacific/Tongatapu",
  "Pacific/Kiritimati",
];

const REGION_FALLBACK_LAT: Record<string, number> = {
  Africa: 0,
  America: 18,
  Antarctica: -66,
  Arctic: 70,
  Asia: 24,
  Atlantic: 28,
  Australia: -28,
  Europe: 48,
  Indian: -14,
  Pacific: -8,
  Etc: 0,
};

/**
 * Computes the exact UTC offset in hours (supports half/quarter-hour offsets & live DST!)
 * for any valid IANA timezone at a given date.
 */
export function getTimezoneOffsetHoursForDate(
  timezone?: string | null,
  date: Date = new Date(),
  fallbackOffset: number = 8
): number {
  const tz = (timezone || "").trim();
  if (!tz) return fallbackOffset;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
    }).formatToParts(date);
    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (raw === "GMT" || raw === "UTC") return 0;
    const match = raw.match(/^(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (!match) return fallbackOffset;
    const sign = match[1] === "-" ? -1 : 1;
    const hours = Number(match[2]);
    const mins = Number(match[3] || 0);
    return sign * (hours + mins / 60);
  } catch {
    return fallbackOffset;
  }
}

/**
 * Formats a float UTC offset (e.g. `8`, `5.5`, `5.75`, `-3.5`, `0`) into crisp `UTC±HH:MM`.
 */
export function formatUtcOffsetLabel(offsetHours: number): string {
  const safe = Number.isFinite(offsetHours) ? offsetHours : 0;
  const totalMins = Math.round(safe * 60);
  const sign = totalMins >= 0 ? "+" : "-";
  const absMins = Math.abs(totalMins);
  const h = String(Math.floor(absMins / 60)).padStart(2, "0");
  const m = String(absMins % 60).padStart(2, "0");
  return `UTC${sign}${h}:${m}`;
}

/**
 * Resolves exact or regionally-accurate `(latitude, longitude)` for any IANA timezone ID
 * so astronomical solar sunset calculation works accurately worldwide.
 */
export function resolveCoordinatesForTimezone(
  timezone: string,
  offsetHours: number
): { latitude: number; longitude: number } {
  const exact = IANA_COORDINATES[timezone];
  if (exact) {
    return { latitude: exact[0], longitude: exact[1] };
  }
  const region = timezone.split("/")[0] || "Etc";
  const latitude = REGION_FALLBACK_LAT[region] ?? 0;
  // Approximate central meridian: 15° east per UTC hour, wrapped to [-180, 180]
  let lon = offsetHours * 15;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  return {
    latitude,
    longitude: Math.round(lon * 100) / 100,
  };
}

function getAllSupportedIanaIds(): string[] {
  try {
    const intlAny = Intl as unknown as {
      supportedValuesOf?: (key: string) => string[];
    };
    if (typeof intlAny.supportedValuesOf === "function") {
      const supported = intlAny.supportedValuesOf("timeZone");
      const set = new Set<string>(supported);
      set.add("UTC");
      set.add("Etc/GMT+12");
      return Array.from(set);
    }
  } catch {
    // Fallback below
  }
  return FALLBACK_IANA_ZONES;
}

/**
 * Friendly modern city labels & bilingual (ID/EN) country search aliases for key global IANA zones.
 * Handles ICU canonical legacy names (e.g. `Asia/Calcutta` -> Kolkata, `Asia/Saigon` -> Ho Chi Minh).
 */
const CITY_DISPLAY_AND_ALIASES: Record<string, { display?: string; aliases: string }> = {
  "Asia/Calcutta": { display: "Kolkata / India", aliases: "kolkata calcutta mumbai delhi india ist" },
  "Asia/Kolkata": { display: "Kolkata / India", aliases: "kolkata calcutta mumbai delhi india ist" },
  "Asia/Katmandu": { display: "Kathmandu / Nepal", aliases: "kathmandu katmandu nepal" },
  "Asia/Kathmandu": { display: "Kathmandu / Nepal", aliases: "kathmandu katmandu nepal" },
  "Asia/Saigon": { display: "Ho Chi Minh / Vietnam", aliases: "ho chi minh saigon hanoi vietnam" },
  "Asia/Ho_Chi_Minh": { display: "Ho Chi Minh / Vietnam", aliases: "ho chi minh saigon hanoi vietnam" },
  "Asia/Rangoon": { display: "Yangon / Myanmar", aliases: "yangon rangoon myanmar burma" },
  "Asia/Yangon": { display: "Yangon / Myanmar", aliases: "yangon rangoon myanmar burma" },
  "Europe/Kiev": { display: "Kyiv / Ukraine", aliases: "kyiv kiev ukraine ukraina" },
  "Europe/Kyiv": { display: "Kyiv / Ukraine", aliases: "kyiv kiev ukraine ukraina" },
  "Asia/Tokyo": { aliases: "japan jepang osaka jst" },
  "Asia/Seoul": { aliases: "south korea selatan kst" },
  "Asia/Singapore": { aliases: "singapura sgt" },
  "Asia/Kuala_Lumpur": { aliases: "malaysia myt" },
  "Asia/Bangkok": { aliases: "thailand ict" },
  "Asia/Manila": { aliases: "philippines filipina pht" },
  "Asia/Shanghai": { aliases: "beijing china tiongkok cst" },
  "Asia/Hong_Kong": { aliases: "hong kong hkt china" },
  "Asia/Taipei": { aliases: "taiwan" },
  "Asia/Dubai": { aliases: "uae uni emirat arab abu dhabi gst" },
  "Asia/Riyadh": { aliases: "saudi arabia mekah madinah ast" },
  "Asia/Jerusalem": { aliases: "israel tel aviv" },
  "Europe/London": { aliases: "uk united kingdom england inggris gmt bst" },
  "Europe/Paris": { aliases: "france prancis cet cest" },
  "Europe/Berlin": { aliases: "germany jerman cet cest" },
  "Europe/Amsterdam": { aliases: "netherlands belanda holland cet" },
  "Europe/Rome": { aliases: "italy italia cet" },
  "Europe/Madrid": { aliases: "spain spanyol cet" },
  "Europe/Zurich": { aliases: "switzerland swiss cet" },
  "Europe/Moscow": { aliases: "russia rusia msk" },
  "Europe/Istanbul": { aliases: "turkey turki trt" },
  "America/New_York": { aliases: "usa united states amerika serikat est edt" },
  "America/Chicago": { aliases: "usa amerika central cst cdt" },
  "America/Denver": { aliases: "usa amerika mountain mst mdt" },
  "America/Los_Angeles": { aliases: "usa california san francisco seattle amerika pst pdt" },
  "America/Toronto": { aliases: "canada kanada est edt" },
  "America/Vancouver": { aliases: "canada kanada pst pdt" },
  "America/Sao_Paulo": { aliases: "brazil brasil brt" },
  "Australia/Sydney": { aliases: "australia melbourne aest aedt" },
  "Australia/Melbourne": { aliases: "australia aest aedt" },
  "Australia/Perth": { aliases: "australia awst" },
  "Pacific/Auckland": { aliases: "new zealand selandia baru nzst nzdt" },
  "Pacific/Honolulu": { aliases: "hawaii usa hst" },
  "Africa/Cairo": { aliases: "egypt mesir eet" },
  "Africa/Johannesburg": { aliases: "south africa afrika selatan sast" },
};

function humanizeIanaCity(iana: string): { cityTitle: string; region: string; extraAliases: string } {
  if (iana === "UTC") {
    return {
      cityTitle: "UTC (Coordinated Universal Time)",
      region: "Etc",
      extraAliases: "utc gmt greenwich universal",
    };
  }
  if (iana.startsWith("Etc/GMT")) {
    return { cityTitle: iana.replace("Etc/", ""), region: "Etc", extraAliases: "gmt utc" };
  }
  const segments = iana.split("/");
  const region = segments[0] || "Etc";
  const leaf = segments[segments.length - 1] || iana;
  const sub = segments.length > 2 ? segments.slice(1, -1).join(" / ") : "";
  const cleanLeaf = leaf.replace(/_/g, " ");
  const cleanSub = sub.replace(/_/g, " ");
  const meta = CITY_DISPLAY_AND_ALIASES[iana];
  return {
    cityTitle: meta?.display || (cleanSub ? `${cleanLeaf}, ${cleanSub}` : cleanLeaf),
    region,
    extraAliases: meta?.aliases || "",
  };
}

let cachedCatalog: { dayKey: string; items: WorldTimezoneOption[] } | null = null;

/**
 * Builds the complete searchable global timezone catalog (all 400+ official IANA timezones
 * from UTC-12:00 to UTC+14:00 + 16 featured Indonesian/regional presets), cached per local day.
 */
export function getAllWorldTimezones(referenceDate: Date = new Date()): WorldTimezoneOption[] {
  const dayKey = `${referenceDate.getFullYear()}-${referenceDate.getMonth()}-${referenceDate.getDate()}`;
  if (cachedCatalog && cachedCatalog.dayKey === dayKey) {
    return cachedCatalog.items;
  }

  const featuredOptions: WorldTimezoneOption[] = FEATURED_CITY_PRESETS.map((c) => {
    const off = getTimezoneOffsetHoursForDate(c.timezone, referenceDate, c.tzOffsetHours);
    const offsetLabel = formatUtcOffsetLabel(off);
    const shortCity = c.label.replace(/\s*\([^)]*\)\s*$/, "");
    const region = c.id === "singapore" ? "Asia" : "Indonesia";
    return {
      id: c.id,
      label: c.label,
      cityTitle: shortCity,
      region,
      timezone: c.timezone,
      tzOffsetHours: off,
      offsetLabel,
      latitude: c.latitude,
      longitude: c.longitude,
      featured: true,
      searchText: `${c.label} ${c.id} ${c.timezone} ${offsetLabel} ${offsetLabel.replace("UTC", "GMT")} ${region}`.toLowerCase(),
    };
  });

  const ianaIds = getAllSupportedIanaIds();
  const worldOptions: WorldTimezoneOption[] = [];

  for (const tz of ianaIds) {
    const off = getTimezoneOffsetHoursForDate(tz, referenceDate, 0);
    const offsetLabel = formatUtcOffsetLabel(off);
    const { cityTitle, region, extraAliases } = humanizeIanaCity(tz);
    const coords = resolveCoordinatesForTimezone(tz, off);

    let shortAbbr = "";
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        timeZoneName: "short",
      }).formatToParts(referenceDate);
      shortAbbr = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    } catch {
      shortAbbr = "";
    }

    const label = `${cityTitle} (${offsetLabel})`;
    worldOptions.push({
      id: `tz:${tz}`,
      label,
      cityTitle,
      region,
      timezone: tz,
      tzOffsetHours: off,
      offsetLabel,
      latitude: coords.latitude,
      longitude: coords.longitude,
      featured: false,
      searchText: `${cityTitle} ${tz} ${region} ${offsetLabel} ${offsetLabel.replace("UTC", "GMT")} ${shortAbbr} ${extraAliases}`.toLowerCase(),
    });
  }

  worldOptions.sort(
    (a, b) => a.tzOffsetHours - b.tzOffsetHours || a.cityTitle.localeCompare(b.cityTitle)
  );

  const items = [...featuredOptions, ...worldOptions];
  cachedCatalog = { dayKey, items };
  return items;
}

/**
 * Finds the best matching `WorldTimezoneOption` for an existing profile's `cityName` and `timezone`.
 */
export function findWorldTimezoneForProfile(
  profile: { cityName?: string; timezone?: string; tzOffsetHours?: number },
  referenceDate: Date = new Date()
): WorldTimezoneOption {
  const all = getAllWorldTimezones(referenceDate);
  const normCity = (profile.cityName || "").trim().toLowerCase();
  const normTz = (profile.timezone || "").trim();

  // 1. Exact label match (preserves Indonesia featured presets like "Denpasar / Bali (WITA)")
  if (normCity) {
    const exactLabel = all.find((o) => o.label.toLowerCase() === normCity);
    if (exactLabel) return exactLabel;
  }

  // 2. Featured preset prefix match (e.g. "Manado" -> "Manado (WITA)")
  if (normCity) {
    const featuredHit = all.find(
      (o) => o.featured && (normCity.startsWith(o.id) || o.cityTitle.toLowerCase() === normCity)
    );
    if (featuredHit) return featuredHit;
  }

  // 3. Exact IANA timezone match (prefers non-featured canonical IANA entry unless city matches featured)
  if (normTz) {
    const ianaHit = all.find((o) => !o.featured && o.timezone === normTz);
    if (ianaHit) return ianaHit;
    const anyTzHit = all.find((o) => o.timezone === normTz);
    if (anyTzHit) return anyTzHit;
  }

  return all[0];
}

/**
 * Detects the current browser/device IANA timezone and returns its matching `WorldTimezoneOption`.
 */
export function detectDeviceTimezoneOption(referenceDate: Date = new Date()): WorldTimezoneOption | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return null;
    const all = getAllWorldTimezones(referenceDate);
    // For Indonesian IANA zones, pick the matching curated Indonesia default first
    if (tz === "Asia/Jakarta") return all.find((o) => o.id === "jakarta") ?? null;
    if (tz === "Asia/Pontianak") return all.find((o) => o.id === "pontianak") ?? null;
    if (tz === "Asia/Makassar" || tz === "Asia/Ujung_Pandang") {
      return all.find((o) => o.id === "makassar") ?? all.find((o) => o.id === "denpasar") ?? null;
    }
    if (tz === "Asia/Jayapura") return all.find((o) => o.id === "jayapura") ?? null;
    if (tz === "Asia/Singapore") return all.find((o) => o.id === "singapore") ?? null;
    return all.find((o) => !o.featured && o.timezone === tz) ?? all.find((o) => o.timezone === tz) ?? null;
  } catch {
    return null;
  }
}
