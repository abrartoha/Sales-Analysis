// Weather module — uses native fetch (no axios) with Open-Meteo free API
// Melbourne CBD coordinates
const MELBOURNE_LAT = -37.8136;
const MELBOURNE_LNG = 144.9631;

// WMO weather code descriptions (subset)
const weatherDescriptions = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Foggy", 48: "Depositing rime fog",
  51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
  61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
  71: "Slight snow", 73: "Moderate snow", 75: "Heavy snow",
  80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
  95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
};

export async function fetchWeather() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${MELBOURNE_LAT}&longitude=${MELBOURNE_LNG}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Australia%2FMelbourne&forecast_days=2`;

    const res = await fetch(url);
    if (!res.ok) {
      console.error(`[Weather] API returned ${res.status}`);
      return null;
    }

    const data = await res.json();
    const code = data.current.weather_code;
    const isRaining = code >= 51 && code <= 82;
    const temp = Math.round(data.current.temperature_2m);

    return {
      current: {
        temperature: temp,
        humidity: data.current.relative_humidity_2m,
        windSpeed: Math.round(data.current.wind_speed_10m),
        weatherCode: code,
        condition: weatherDescriptions[code] || "Unknown",
        isRaining,
        isCold: temp < 15,
        isHot: temp > 28,
      },
      tomorrow: {
        maxTemp: Math.round(data.daily.temperature_2m_max[1]),
        minTemp: Math.round(data.daily.temperature_2m_min[1]),
        precipitationProbability: data.daily.precipitation_probability_max[1],
        weatherCode: data.daily.weather_code[1],
        condition: weatherDescriptions[data.daily.weather_code[1]] || "Unknown",
      },
    };
  } catch (err) {
    console.error("[Weather] Fetch failed:", err.message);
    return null;
  }
}
