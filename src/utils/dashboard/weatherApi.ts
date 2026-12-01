import { debugConsole } from '@/utils/debugConsole';

export interface WeatherData {
  temperature: number;
  condition: string;
  icon: string;
}

interface BrightSkyResponse {
  weather: {
    temperature: number;
    condition: string;
    icon: string;
  };
}

const CACHE_DURATION = 5 * 60 * 1000;
const weatherCache = new Map<string, { data: WeatherData; timestamp: number }>();

export const LOCATIONS = {
  karlsruhe: { lat: 49.0069, lon: 8.4037, name: 'Karlsruhe' },
  stuttgart: { lat: 48.7758, lon: 9.1829, name: 'Stuttgart' }
} as const;

export const getWeather = async (lat: number, lon: number): Promise<WeatherData | null> => {
  const cacheKey = `${lat},${lon}`;
  const cached = weatherCache.get(cacheKey);
  
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.data;
  }
  
  try {
    const response = await fetch(
      `https://api.brightsky.dev/current_weather?lat=${lat}&lon=${lon}`
    );
    
    if (!response.ok) {
      debugConsole.error('Weather API error:', response.statusText);
      return null;
    }
    
    const data: BrightSkyResponse = await response.json();
    
    const weatherData: WeatherData = {
      temperature: Math.round(data.weather.temperature),
      condition: data.weather.condition,
      icon: data.weather.icon
    };
    
    weatherCache.set(cacheKey, { data: weatherData, timestamp: Date.now() });
    
    return weatherData;
  } catch (error) {
    debugConsole.error('Failed to fetch weather:', error);
    return null;
  }
};

export interface WeatherAtData extends WeatherData {
  /** Zeitpunkt der Prognose (stündlich) bzw. der Messung. */
  at: Date;
  kind: "forecast" | "current";
}

interface BrightSkyForecastEntry {
  timestamp: string;
  temperature: number;
  condition: string;
  icon: string;
}

interface BrightSkyForecastResponse {
  weather: BrightSkyForecastEntry[];
}

const forecastCache = new Map<string, { data: WeatherAtData; timestamp: number }>();

/** Bright Sky prognostiziert stündlich nur wenige Tage im Voraus. */
export const FORECAST_HORIZON_HOURS = 7 * 24;

/**
 * Höchstabstand zwischen Terminbeginn und gewählter Prognosestunde.
 * Bei stündlichen Werten liegt der nächste Eintrag höchstens 30 Minuten entfernt;
 * alles darüber stammt nicht aus dem Zeitfenster des Termins.
 */
export const FORECAST_MAX_DISTANCE_MINUTES = 90;

/** Liegt der Terminbeginn noch im Prognosehorizont? */
export function isWithinForecastHorizon(at: Date | string, now: Date | number = Date.now()): boolean {
  const target = new Date(at).getTime();
  const reference = typeof now === "number" ? now : now.getTime();
  if (!Number.isFinite(target) || !Number.isFinite(reference)) return false;
  return target <= reference + FORECAST_HORIZON_HOURS * 60 * 60 * 1000;
}

/**
 * Wählt die stündliche Prognose, die dem Terminbeginn am nächsten liegt.
 * Einträge außerhalb des zulässigen Abstands (z. B. die nächstgelegene Stunde
 * eines anderen Tages) werden verworfen, statt als Prognose zu gelten.
 */
export function pickForecastEntry(
  entries: ReadonlyArray<BrightSkyForecastEntry>, at: Date,
  maxDistanceMinutes: number = FORECAST_MAX_DISTANCE_MINUTES,
): BrightSkyForecastEntry | null {
  const target = at.getTime();
  if (!Number.isFinite(target) || entries.length === 0) return null;
  const maxDistance = maxDistanceMinutes * 60 * 1000;
  let best: BrightSkyForecastEntry | null = null;
  let bestDistance = Infinity;
  for (const entry of entries) {
    const time = Date.parse(entry.timestamp);
    if (!Number.isFinite(time)) continue;
    const distance = Math.abs(time - target);
    if (distance > maxDistance) continue;
    if (distance < bestDistance) { best = entry; bestDistance = distance; }
  }
  return best;
}

const toWeatherAt = (entry: BrightSkyForecastEntry, kind: WeatherAtData["kind"]): WeatherAtData => ({
  temperature: Math.round(entry.temperature),
  condition: entry.condition,
  icon: entry.icon,
  at: new Date(entry.timestamp),
  kind,
});

/**
 * Wetter zum Terminzeitpunkt: stündliche Bright-Sky-Prognose für den Termintag.
 * Liegt der Termin in der Vergangenheit oder in der nächsten halben Stunde,
 * wird die aktuelle Messung als „current“ zurückgegeben. Liegt er außerhalb des
 * Prognosehorizonts, gibt es bewusst keine Prognose (`null`): die API würde
 * sonst die letzte verfügbare Stunde eines anderen Tages liefern.
 */
export const getWeatherForecast = async (lat: number, lon: number, at: Date | string): Promise<WeatherAtData | null> => {
  const target = new Date(at);
  if (!Number.isFinite(target.getTime())) return null;
  const now = Date.now();
  if (target.getTime() - now < 30 * 60 * 1000) {
    const current = await getWeather(lat, lon);
    return current ? { ...current, at: new Date(now), kind: "current" } : null;
  }
  if (!isWithinForecastHorizon(target, now)) return null;
  const day = target.toISOString().slice(0, 10);
  // Der Cache hält die gewählte Prognosestunde, nicht nur den Tag: zwei Termine
  // am selben Tag dürfen nicht die Stunde des jeweils anderen erhalten.
  const cacheKey = `${lat},${lon},${day},${Math.round(target.getTime() / (60 * 60 * 1000))}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && now - cached.timestamp < CACHE_DURATION) return cached.data;
  try {
    const response = await fetch(
      `https://api.brightsky.dev/weather?lat=${lat}&lon=${lon}&date=${day}&last_date=${day}`,
    );
    if (!response.ok) {
      debugConsole.error("Weather forecast API error:", response.statusText);
      return null;
    }
    const data: BrightSkyForecastResponse = await response.json();
    const entry = pickForecastEntry(data.weather ?? [], target);
    if (!entry) return null;
    const forecast = toWeatherAt(entry, "forecast");
    forecastCache.set(cacheKey, { data: forecast, timestamp: now });
    return forecast;
  } catch (error) {
    debugConsole.error("Failed to fetch weather forecast:", error);
    return null;
  }
};

export const getWeatherIcon = (condition: string): string => {
  const iconMap: Record<string, string> = {
    'clear-day': '☀️',
    'clear-night': '🌙',
    'partly-cloudy-day': '🌤️',
    'partly-cloudy-night': '☁️',
    'cloudy': '☁️',
    'fog': '🌫️',
    'wind': '💨',
    'rain': '🌧️',
    'sleet': '🌨️',
    'snow': '❄️',
    'hail': '🌨️',
    'thunderstorm': '⛈️'
  };
  
  return iconMap[condition] || '🌤️';
};

export const translateCondition = (condition: string): string => {
  const translations: Record<string, string> = {
    'clear-day': 'Sonnig',
    'clear-night': 'Klar',
    'partly-cloudy-day': 'Teilweise bewölkt',
    'partly-cloudy-night': 'Teilweise bewölkt',
    'cloudy': 'Bewölkt',
    'dry': 'Trocken',
    'fog': 'Nebel',
    'wind': 'Windig',
    'rain': 'Regen',
    'sleet': 'Schneeregen',
    'snow': 'Schnee',
    'hail': 'Hagel',
    'thunderstorm': 'Gewitter',
    'mist': 'Nebel',
    'drizzle': 'Nieselregen',
    'showers': 'Schauer',
    'heavy-rain': 'Starkregen',
    'freezing-rain': 'Gefrierender Regen',
    'light-snow': 'Leichter Schneefall',
    'heavy-snow': 'Starker Schneefall',
    'blizzard': 'Schneesturm',
  };
  
  const normalizedCondition = condition.toLowerCase().trim();
  return translations[normalizedCondition] || 'Unbekannt';
};
