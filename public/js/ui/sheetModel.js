// Pure presentation helpers. Snapshot positions use the engine's bottom-up coordinates.
import { sortBonds } from './gameLogic/bonds.js';

// Use authoritative activation/counts. Layer-only and temporary-layer bonds remain visible;
// mode-off bonds retain their layers, but never count as active or activation candidates.
export function sheetBondGroups(bonds, getBond = () => null) {
  const groups = { active: [], pending: [], disabled: [] };
  for (const b of sortBonds(bonds, getBond)) {
    const rec = getBond(b.bondId);
    const layers = Number.isFinite(b.layers) ? b.layers : 0;
    const temporary = Number.isFinite(b.tempLayers) ? b.tempLayers : 0;
    if (!(b.active || b.count > 0 || (!rec?.noStack && layers + temporary > 0))) continue;
    groups[b.off ? 'disabled' : b.active ? 'active' : 'pending'].push({
      id: b.bondId, name: rec?.name || b.bondId, count: b.count || 0,
      threshold: b.thresholds?.[0] ?? null,
      layers: rec?.noStack ? null : layers + temporary,
      temporary: rec?.noStack ? 0 : temporary,
    });
  }
  return groups;
}

export const sheetAddress = (row, col) => `${String.fromCharCode(65 + col)}${row + 1}`;

export function sheetUnits(snapshot, metadata) {
  return (snapshot?.units || []).map((tuple) => {
    const info = metadata.get(tuple[0]);
    return { ...info, id: tuple[0], x: tuple[1], y: tuple[2], hp: tuple[3], maxHp: tuple[4],
      sp: tuple[5], spMax: tuple[6], flags: tuple[7], row: Math.round(tuple[2]), col: Math.round(tuple[1]) };
  });
}

export function sheetCells(units) {
  const cells = new Map();
  for (const unit of units) {
    const key = `${unit.row},${unit.col}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(unit);
  }
  return cells;
}

export function sheetReport(result, playerId) {
  const own = result?.perPlayer?.[playerId];
  return {
    killed: own?.killed ?? result?.killed ?? 0,
    leaked: (own?.leaked || []).filter((entry) => entry.counted !== false).length,
    time: result?.time || 0,
    units: own?.unitStats || [],
  };
}
