/**
 * Melbourne weather from Open-Meteo (free, no API key). Weather shifts cafe
 * trade noticeably, so it is offered as context to the suggestion engine.
 * Entirely optional: any failure returns null and nothing depends on it.
 */
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

const LATITUDE = -37.8136;
const LONGITUDE = 144.9631;
const CACHE_MS = 30 * 60_000;
const TIMEOUT_MS = 4000;

/** WMO weather interpretation codes. */
const CONDITIONS = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  80: "Light showers",
  81: "Showers",
  82: "Heavy showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Severe thunderstorm with hail",
};

let cached = null;
let cachedAt = 0;

/**
 * @returns {Promise<null | { current: object, tomorrow: object }>}
 */
export async function fetchWeather() {
  if (!config.ai.weatherEnabled) return null;
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(LATITUDE),
    longitude: String(LONGITUDE),
    current: "temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    timezone: config.business.timezone,
    forecast_days: "2",
  }).toString();

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    const code = data.current.weather_code;
    const temperature = Math.round(data.current.temperature_2m);
    cached = {
      current: {
        temperature,
        humidity: data.current.relative_humidity_2m,
        windSpeed: Math.round(data.current.wind_speed_10m),
        condition: CONDITIONS[code] ?? "Unknown",
        isRaining: code >= 51 && code <= 82,
        isCold: temperature < 15,
        isHot: temperature > 28,
      },
      tomorrow: {
        maxTemp: Math.round(data.daily.temperature_2m_max[1]),
        minTemp: Math.round(data.daily.temperature_2m_min[1]),
        precipitationProbability: data.daily.precipitation_probability_max[1],
        condition: CONDITIONS[data.daily.weather_code[1]] ?? "Unknown",
      },
    };
    cachedAt = Date.now();
    return cached;
  } catch (err) {
    logger.debug({ err: err.message }, "Weather lookup failed");
    return null;
  }
}

/** One-line description for prompts and suggestions. */
export function describeWeather(weather) {
  if (!weather) return null;
  const { current } = weather;
  const notes = [current.isRaining && "raining", current.isCold && "cold", current.isHot && "hot"].filter(
    Boolean,
  );
  return `${current.condition}, ${current.temperature}°C${notes.length ? ` (${notes.join(", ")})` : ""}`;
}
