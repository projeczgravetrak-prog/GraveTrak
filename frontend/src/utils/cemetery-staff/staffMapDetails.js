const sectionKey = value => String(value || '').trim()
  .replace(/^Section\s+(?=Expansion Area)/i, '')
  .replace(/^Expansion Area\s*/i, '')
  .replace(/^sec(?:tion)?\s*/i, '').toLowerCase();

export const recordCemetery = record => record.cemeteryMap || record.cemetery_map || record.cemetery_code || 'old';
const columnKey = (cemetery, section, col) => `${cemetery}:${sectionKey(section)}:${Number(col)}`;

export function staffNicheColumns(slots) {
  const columns = new Map();
  for (const slot of slots) {
    const key = columnKey(recordCemetery(slot), slot.section, slot.col);
    if (!columns.has(key)) columns.set(key, []);
    columns.get(key).push(slot);
  }
  return columns;
}

// Saved layouts carry niche_column; the original map uses Section A-C1.
export function staffMapTarget(properties, cemeteryMap, slots = []) {
  const match = String(properties.name || '').match(/^(.*)-C(\d+)$/i);
  const cemetery = cemeteryMap || recordCemetery(properties);
  const section = properties.section_name || match?.[1] || properties.section || '';
  const candidate = Number(properties.plot_number || properties.column);
  const columns = slots instanceof Map ? slots : staffNicheColumns(slots);
  // Imported saved layouts can omit niche_column. Only use their absolute
  // plot number when live inventory confirms that exact cemetery/section/column.
  const verifiedColumn = columns.has(columnKey(cemetery, section, candidate)) ? candidate : null;
  const col = Number(properties.niche_column || match?.[2] || verifiedColumn);
  return {
    kind: col > 0 ? 'column' : 'plot',
    cemeteryMap: cemetery,
    section,
    col: col || null,
    plotId: properties.plot_id || properties.name || '',
    floors: Number(properties.floors) || 4,
  };
}

export function staffMapStatus(properties, cemetery, columns, groundRecord = properties) {
  const status = groundRecord?.status || properties.status;
  if (status && status !== 'available') return status;
  const target = staffMapTarget(properties, cemetery, columns);
  const niches = columns.get(columnKey(target.cemeteryMap, target.section, target.col)) || [];
  for (const state of ['occupied', 'reserved', 'maintenance']) if (niches.some(niche => niche.status === state)) return state;
  return status || (niches.length ? 'available' : null);
}

export function staffMapInventory(plots, slots, cemetery) {
  const columns = staffNicheColumns(slots);
  const positions = plots.filter(plot => recordCemetery(plot) === cemetery)
    .map(plot => ({ ...plot, status: staffMapStatus(plot, cemetery, columns) }));
  const niches = { total: 0, available: 0, occupied: 0, reserved: 0, maintenance: 0 };
  for (const slot of slots) {
    if (recordCemetery(slot) !== cemetery) continue;
    niches.total++;
    if (Object.hasOwn(niches, slot.status)) niches[slot.status]++;
  }
  return { positions, niches };
}

export function staffMapRecords(target, slots, plots, graves) {
  if (!target) return [];
  if (target.kind === 'grave') return graves.filter(record => String(record.id) === String(target.id));
  if (target.kind === 'column' || target.kind === 'niche') {
    const niches = slots.filter(slot => recordCemetery(slot) === target.cemeteryMap
      && sectionKey(slot.section) === sectionKey(target.section)
      && Number(slot.col) === Number(target.col)
      && (target.kind !== 'niche' || String(slot.id) === String(target.id)))
      .sort((a, b) => Number(b.floor) - Number(a.floor));
    // A saved cell may have a ground burial rather than apartment records.
    const ground = target.kind === 'column' ? plots.filter(plot => recordCemetery(plot) === target.cemeteryMap
      && plot.plot_id === target.plotId && (!niches.length || plot.occupant)) : [];
    return [...niches, ...ground];
  }
  return plots.filter(plot => recordCemetery(plot) === target.cemeteryMap
    && String(plot.plot_id) === String(target.plotId));
}
