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

/** Wählt die stündliche Prognose, die dem Terminbeginn am nächsten liegt. */
export function pickForecastEntry(
  entries: ReadonlyArray<BrightSkyForecastEntry>, at: Date,
): BrightSkyForecastEntry | null {
  const target = at.getTime();
  if (!Number.isFinite(target) || entries.length === 0) return null;
  let best: BrightSkyForecastEntry | null = null;
  let bestDistance = Infinity;
  for (const entry of entries) {
    const time = Date.parse(entry.timestamp);
    if (!Number.isFinite(time)) continue;
    const distance = Math.abs(time - target);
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
 * wird die aktuelle Messung als „current“ zurückgegeben; ohne Daten `null`.
 */
export const getWeatherForecast = async (lat: number, lon: number, at: Date | string): Promise<WeatherAtData | null> => {
  const target = new Date(at);
  if (!Number.isFinite(target.getTime())) return null;
  const now = Date.now();
  if (target.getTime() - now < 30 * 60 * 1000) {
    const current = await getWeather(lat, lon);
    return current ? { ...current, at: new Date(now), kind: "current" } : null;
  }
  const day = target.toISOString().slice(0, 10);
  const cacheKey = `${lat},${lon},${day}`;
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
