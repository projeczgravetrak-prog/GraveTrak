const normalizeSection = value => {
  const text = String(value || '').trim();
  if (/^[a-z]$/i.test(text)) return `section ${text.toLowerCase()}`;
  return text.replace(/^sec(?:tion)?\s*/i, 'section ').toLowerCase();
};

export function publicStackFloors(grave, slots) {
  const stackId = grave.id || grave.grave_id || '';
  const cemetery = grave.cemeteryMap || grave.cemetery_map || 'old';
  const section = grave.section || String(stackId).split('-C')[0].replace(/-(old|new)$/i, '');
  // Legacy two-sided cells carry a row-local column, while their stack ID
  // identifies the actual inventory column (e.g. back-row C1 is stack C63).
  const idColumn = !grave.isGroundPlotStack && String(stackId).match(/-C(\d+)$/i)?.[1];
  const column = Number(idColumn || grave.col || grave.column);
  const records = grave.isGroundPlotStack ? [] : slots.filter(slot =>
    (slot.cemeteryMap || slot.cemetery_map || 'old') === cemetery
    && normalizeSection(slot.section) === normalizeSection(section)
    && Number(slot.col) === column && Number.isInteger(Number(slot.floor)) && Number(slot.floor) > 0);
  const recordedFloors = [...new Set(records.map(slot => Number(slot.floor)))].sort((a, b) => a - b);
  const defaultFloors = grave.isPlotStack && !grave.isGroundPlotStack ? 4 : 1;
  const nominalFloors = Math.max(1, Math.min(10, Math.floor(Number(grave.floors || grave.estimated_stack_height) || defaultFloors)));
  const floors = recordedFloors.length ? recordedFloors : Array.from({ length: nominalFloors }, (_, index) => index + 1);
  return {
    key: `${cemetery}:${stackId}`, cemetery, section, column,
    floors: floors.map(floor => ({ floor, records: records.filter(slot => Number(slot.floor) === floor).sort((a, b) => Number(a.slot_index || 1) - Number(b.slot_index || 1)) })),
  };
}

export function publicSavedPlotTarget(props, slots) {
  const cemetery = props.cemetery_code || 'old';
  const column = Number(props.niche_column || props.plot_number || props.column);
  const inventory = publicStackFloors({ section: props.section_name, column, cemeteryMap: cemetery }, slots);
  // Imported layouts can lack niche_column even though their numbered cells
  // already have niche records. Verify that relationship against live inventory.
  const linkedNiches = inventory.floors.some(group => group.records.length > 0);
  const isNicheStack = Boolean(props.niche_column || linkedNiches);
  const floors = Number(props.floors || 1);
  const id = isNicheStack ? `${props.section_name}-C${column}` : props.plot_id;
  return {
    id, grave_id: id, plot_id: props.plot_id,
    section: props.section_name,
    status: props.status || 'available',
    name: props.name || '— Available —',
    dates: props.dates || '—',
    location: props.location_description || props.section_name,
    latitude: props.latitude, longitude: props.longitude,
    latlng: props.rendered_center || [props.latitude, props.longitude],
    cemeteryMap: cemetery, floors, row: props.row,
    column: isNicheStack ? column : props.column,
    isPlotStack: isNicheStack || floors > 1,
    isGroundPlotStack: !isNicheStack && floors > 1,
  };
}
