export const logLevels = [
  {value: 0, label: 'CONSOLE', tone: ''},
  {value: 1, label: 'ALERT', tone: 'danger'},
  {value: 2, label: 'CRIT', tone: 'danger'},
  {value: 3, label: 'ERROR', tone: 'danger'},
  {value: 4, label: 'WARNING', tone: 'warning'},
  {value: 5, label: 'NOTICE', tone: ''},
  {value: 6, label: 'INFO', tone: 'success'},
  {value: 7, label: 'DEBUG', tone: ''},
  {value: 101, label: 'DEBUG1', tone: ''},
  {value: 102, label: 'DEBUG2', tone: ''},
  {value: 103, label: 'DEBUG3', tone: ''},
] as const;

const levelsById = new Map<number, (typeof logLevels)[number]>(logLevels.map(level => [level.value, level]));

export function logLevel(value: unknown) {
  const level = value === null || value === undefined || value === '' ? NaN : Number(value);
  return levelsById.get(level) ?? {label: Number.isFinite(level) ? String(level) : '—', tone: ''};
}
