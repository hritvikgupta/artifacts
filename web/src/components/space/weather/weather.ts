/** A weather map's places and settings, the forecasts the server gives, units, and the heat maps' colours. */

export type Layer = 'temperature' | 'rain' | 'wind' | 'clouds' | 'pressure' | 'none'
export type Units = 'metric' | 'imperial'
export type WeatherPlace = {
  id: string
  name: string
  kind: 'city' | 'state' | 'country' | 'spot'
  place?: string
  region?: string
  country?: string
  lat: number
  lng: number
  tz: string
  altitude?: number
  note?: string
}
export type WeatherData = { subtitle?: string; layer: Layer; units: Units; area?: { name: string; bounds: [number, number, number, number] }; places: WeatherPlace[] }

/** One moment of a forecast: °C, m/s, mm over `rain_hours` from `time`. */
export type Moment = {
  time: string
  temp: number | null
  feels: number | null
  symbol: string | null
  rain: number | null
  rain_hours: 1 | 6 | null
  wind: number | null
  wind_dir: number | null
  gust: number | null
  humidity: number | null
  pressure: number | null
  clouds: number | null
  uv: number | null
}
export type Day = { date: string; high: number | null; low: number | null; symbol: string | null; rain: number; wind: number | null }
export type Forecast = { updated: string; tz: string; now: Moment; hours: Moment[]; days: Day[]; series: Moment[]; near?: { name: string; label: string } }
export type FoundPlace = { id: string; kind: 'city' | 'state' | 'country'; name: string; label: string; lat: number; lng: number; bounds?: [number, number, number, number] }

export const LAYERS: Array<{ id: Layer; label: string }> = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'rain', label: 'Rain' },
  { id: 'wind', label: 'Wind' },
  { id: 'clouds', label: 'Clouds' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'none', label: 'None' },
]

export const forecastUrl = (p: { lat: number; lng: number; altitude?: number; tz?: string }) =>
  `/weather/forecast?lat=${p.lat}&lng=${p.lng}${p.altitude !== undefined ? `&alt=${p.altitude}` : ''}${p.tz ? `&tz=${encodeURIComponent(p.tz)}` : ''}`

// ---- symbols ----

/** MET Norway's names for its symbols (weathericons' legend.csv). */
const SYMBOLS: Record<string, string> = {
  clearsky: 'Clear sky', fair: 'Fair', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog',
  lightrainshowers: 'Light rain showers', rainshowers: 'Rain showers', heavyrainshowers: 'Heavy rain showers',
  lightrainshowersandthunder: 'Light rain showers and thunder', rainshowersandthunder: 'Rain showers and thunder', heavyrainshowersandthunder: 'Heavy rain showers and thunder',
  lightsleetshowers: 'Light sleet showers', sleetshowers: 'Sleet showers', heavysleetshowers: 'Heavy sleet showers',
  lightssleetshowersandthunder: 'Light sleet showers and thunder', sleetshowersandthunder: 'Sleet showers and thunder', heavysleetshowersandthunder: 'Heavy sleet showers and thunder',
  lightsnowshowers: 'Light snow showers', snowshowers: 'Snow showers', heavysnowshowers: 'Heavy snow showers',
  lightssnowshowersandthunder: 'Light snow showers and thunder', snowshowersandthunder: 'Snow showers and thunder', heavysnowshowersandthunder: 'Heavy snow showers and thunder',
  lightrain: 'Light rain', rain: 'Rain', heavyrain: 'Heavy rain', lightrainandthunder: 'Light rain and thunder', rainandthunder: 'Rain and thunder', heavyrainandthunder: 'Heavy rain and thunder',
  lightsleet: 'Light sleet', sleet: 'Sleet', heavysleet: 'Heavy sleet', lightsleetandthunder: 'Light sleet and thunder', sleetandthunder: 'Sleet and thunder', heavysleetandthunder: 'Heavy sleet and thunder',
  lightsnow: 'Light snow', snow: 'Snow', heavysnow: 'Heavy snow', lightsnowandthunder: 'Light snow and thunder', snowandthunder: 'Snow and thunder', heavysnowandthunder: 'Heavy snow and thunder',
}
export const symbolName = (code: string | null) => (code ? (SYMBOLS[code.replace(/_(day|night|polartwilight)$/, '')] ?? code) : '')
/** MET Norway's own icon for a symbol (MIT, from metno/weathericons). */
export const iconUrl = (code: string) => `/weather-icons/${code}.svg`

// ---- units ----

export const temp = (c: number | null, u: Units) => (c === null ? null : u === 'imperial' ? c * 1.8 + 32 : c)
export const tempText = (c: number | null, u: Units) => (c === null ? '–' : `${Math.round(temp(c, u)!)}°`)
export const windText = (ms: number | null, u: Units) => (ms === null ? '–' : u === 'imperial' ? `${Math.round(ms * 2.23694)} mph` : `${Math.round(ms * 3.6)} km/h`)
export const rainText = (mm: number | null, u: Units) => {
  if (mm === null) return '–'
  if (u === 'imperial') return `${(mm / 25.4).toFixed(mm > 0 && mm < 2.54 ? 2 : 1)} in`
  return `${mm < 10 ? Math.round(mm * 10) / 10 : Math.round(mm)} mm`
}
export const pressureText = (hpa: number | null, u: Units) => (hpa === null ? '–' : u === 'imperial' ? `${(hpa * 0.02953).toFixed(2)} inHg` : `${Math.round(hpa)} hPa`)
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
/** Where the wind comes from, as a compass point. */
export const compass = (deg: number | null) => (deg === null ? '' : COMPASS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16])

// ---- heat map colours ----

type Stop = [value: number, color: string, alpha?: number]
/**
 * Each heat map's colours by value (metric), as weather maps draw them: temperature from purple (bitter cold)
 * through blue, green and yellow to red; rain from pale blue to magenta; wind from calm to storm; cloud as grey.
 */
export const SCALES: Record<Exclude<Layer, 'none' | 'pressure'>, { stops: Stop[]; unit: (u: Units) => string; ticks: (u: Units) => number[]; show: (v: number, u: Units) => number }> = {
  temperature: {
    stops: [
      [-40, '#4a1486'], [-30, '#6a51a3'], [-20, '#3f4fbf'], [-10, '#2b7bba'], [0, '#64c3e8'], [5, '#8fd9c4'],
      [10, '#bde69a'], [15, '#f2e27a'], [20, '#f8c14b'], [25, '#f6922c'], [30, '#ec6424'], [35, '#d7301f'], [40, '#a50f15'], [45, '#67000d'],
    ],
    unit: (u) => (u === 'imperial' ? '°F' : '°C'),
    ticks: (u) => (u === 'imperial' ? [-40, -20, 0, 20, 32, 50, 70, 90, 110] : [-40, -30, -20, -10, 0, 10, 20, 30, 40]),
    show: (v, u) => (u === 'imperial' ? (v - 32) / 1.8 : v),
  },
  rain: {
    stops: [[0.1, '#9ecae1', 0], [0.3, '#9ecae1', 0.6], [1, '#4292c6', 0.8], [3, '#2166ac', 0.85], [6, '#31a354', 0.9], [12, '#fdd835', 0.92], [25, '#fb8c00', 0.95], [50, '#e53935', 0.95], [100, '#8e24aa', 0.95]],
    unit: (u) => (u === 'imperial' ? 'in / 6 h' : 'mm / 6 h'),
    ticks: (u) => (u === 'imperial' ? [0.01, 0.1, 0.25, 0.5, 1, 2] : [0.3, 1, 3, 6, 12, 25, 50]),
    show: (v, u) => (u === 'imperial' ? v * 25.4 : v),
  },
  wind: {
    stops: [[0, '#f1f5f9', 0.2], [3, '#bfe3c0', 0.6], [6, '#7fcdbb', 0.75], [9, '#41b6c4', 0.8], [12, '#fde047', 0.85], [16, '#fb923c', 0.9], [20, '#ef4444', 0.92], [26, '#b91c1c', 0.95], [33, '#7e22ce', 0.95]],
    unit: (u) => (u === 'imperial' ? 'mph' : 'km/h'),
    ticks: (u) => (u === 'imperial' ? [0, 10, 20, 30, 45, 60] : [0, 20, 40, 60, 80, 100]),
    show: (v, u) => (u === 'imperial' ? v / 2.23694 : v / 3.6),
  },
  clouds: {
    stops: [[10, '#475569', 0], [40, '#475569', 0.25], [70, '#334155', 0.45], [100, '#1e293b', 0.6]],
    unit: () => '% cover',
    ticks: () => [0, 25, 50, 75, 100],
    show: (v) => v,
  },
}

const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
/** The colour at a value: between the two stops around it, in RGBA 0–255. */
export function colorAt(stops: Stop[], v: number): [number, number, number, number] {
  if (v <= stops[0][0]) return [...hex(stops[0][1]), Math.round((stops[0][2] ?? 1) * 255)] as [number, number, number, number]
  for (let i = 1; i < stops.length; i++) {
    const [v1, c1, a1 = 1] = stops[i]
    if (v <= v1) {
      const [v0, c0, a0 = 1] = stops[i - 1]
      const t = (v - v0) / (v1 - v0)
      const x = hex(c0), y = hex(c1)
      return [Math.round(x[0] + (y[0] - x[0]) * t), Math.round(x[1] + (y[1] - x[1]) * t), Math.round(x[2] + (y[2] - x[2]) * t), Math.round((a0 + (a1 - a0) * t) * 255)]
    }
  }
  const last = stops.at(-1)!
  return [...hex(last[1]), Math.round((last[2] ?? 1) * 255)] as [number, number, number, number]
}

/** A CSS gradient for a legend whose ticks (metric values) sit evenly along it, as the scales are not linear. */
export function gradient(stops: Stop[], ticks: number[]) {
  const parts: string[] = []
  const steps = (ticks.length - 1) * 6
  for (let i = 0; i <= steps; i++) {
    const k = Math.min(Math.floor(i / 6), ticks.length - 2)
    const v = ticks[k] + ((ticks[k + 1] - ticks[k]) * (i - k * 6)) / 6
    const [r, g, b, a] = colorAt(stops, v)
    parts.push(`rgba(${r},${g},${b},${Math.max(a / 255, 0.15).toFixed(2)}) ${((i / steps) * 100).toFixed(1)}%`)
  }
  return `linear-gradient(to right, ${parts.join(', ')})`
}
