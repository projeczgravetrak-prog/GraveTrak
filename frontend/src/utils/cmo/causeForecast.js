// Presentation only. Forecasts and validation are computed by Django.
export const forecastCount = value => Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '\u2014';

export function forecastChartData(data) {
  const historical = data.historical || [], forecast = data.forecast || [];
  const rows = [...historical.map(row => ({ ...row, predicted: false })), ...forecast.map(row => ({ ...row, predicted: true }))];
  const width = Math.max(680, rows.length * 17), height = 280;
  const maximum = Math.max(1, ...rows.flatMap(row => [row.value, row.predicted ? row.upper_95 ?? row.upper ?? row.value : row.value]));
  const plotLeft = 28, plotRight = 30;
  const x = index => plotLeft + index * (width - plotLeft - plotRight) / Math.max(1, rows.length - 1);
  const y = value => 225 - value / maximum * 195;
  const path = (values, start) => values.map((row, index) => `${index ? 'L' : 'M'}${x(start + index)},${y(row.value)}`).join(' ');
  const bandPath = (lowerKey, upperKey) => {
    if (!forecast.length || forecast.some(row => !Number.isFinite(row[lowerKey]) || !Number.isFinite(row[upperKey]))) return '';
    const start = historical.length;
    const upper = forecast.map((row, index) => `${index ? 'L' : 'M'}${x(start + index)},${y(row[upperKey])}`).join(' ');
    const lower = [...forecast].reverse().map((row, index) => `L${x(start + forecast.length - 1 - index)},${y(row[lowerKey])}`).join(' ');
    return `${upper} ${lower} Z`;
  };
  return { rows, width, height, maximum, x, y,
    actualPath: path(historical, 0),
    forecastPath: path(historical.length && forecast.length ? [historical.at(-1), ...forecast] : forecast, Math.max(0, historical.length - 1)),
    interval80Path: bandPath('lower_80', 'upper_80'),
    interval95Path: bandPath('lower_95', 'upper_95'),
    transition: historical.length && forecast.length ? (x(historical.length - 1) + x(historical.length)) / 2 : null };
}

export function validateForecastResponse(result) {
  if (!result?.history || !Array.isArray(result.options?.causes) || !Array.isArray(result.supported_horizons) || !Array.isArray(result.forecast)
    || !['ok', 'insufficient_data', 'unsupported_horizon', 'model_unavailable'].includes(result.status)) {
    throw Error('Unexpected forecast response. Please retry.');
  }
  if (result.status === 'ok') {
    if (!result.model || !result.prediction_intervals?.available || result.forecast.some(row =>
      !Number.isFinite(row.value) || !Number.isFinite(row.lower_80) || !Number.isFinite(row.upper_80)
      || !Number.isFinite(row.lower_95) || !Number.isFinite(row.upper_95)
      || row.lower_80 < 0 || row.lower_95 < 0 || row.lower_95 > row.lower_80
      || row.lower_80 > row.value || row.value > row.upper_80 || row.upper_80 > row.upper_95)) {
      throw Error('Unexpected forecast interval data. Please retry.');
    }
    const cumulative = result.prediction_intervals.cumulative_by_year;
    if (cumulative && (!Array.isArray(cumulative) || cumulative.some(row => {
      const bounds = [row.lower_95, row.lower_80, row.value, row.upper_80, row.upper_95];
      return bounds.some((value, index) => !Number.isFinite(value) || value < 0
        || (index > 0 && value < bounds[index - 1]));
    }))) throw Error('Unexpected cumulative forecast interval data. Please retry.');
  }
  return result;
}
