import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetAddress, sheetUnits, sheetCells, sheetReport, sheetBondGroups } from '../../public/js/ui/sheetModel.js';

test('sheet bonds preserve disabled stacks separately from active and pending bonds', () => {
  const bonds = [
    { bondId: 'active', active: true, count: 2, thresholds: [2, 4], layers: 6, tempLayers: 3 },
    { bondId: 'pending', active: false, count: 1, thresholds: [3], layers: 7 },
    { bondId: 'temporary', active: false, count: 0, layers: 0, tempLayers: 4 },
    { bondId: 'off', off: true, active: false, count: 3, layers: 10, tempLayers: 2 },
    { bondId: 'placeholder', active: false, count: 0, layers: 0 },
    { bondId: 'no-stack', active: true, count: 1, layers: 8, tempLayers: 2 },
  ];
  const before = structuredClone(bonds);
  const getBond = id => ({ name: id.toUpperCase(), noStack: id === 'no-stack' });
  const groups = sheetBondGroups(bonds, getBond);
  assert.deepEqual(groups.active.map(b => b.id).sort(), ['active', 'no-stack']);
  assert.deepEqual(groups.pending.map(b => b.id), ['pending', 'temporary']);
  assert.deepEqual(groups.disabled.map(b => [b.id, b.layers, b.temporary]), [['off', 12, 2]]);
  assert.deepEqual(groups.active.find(b => b.id === 'active'), { id: 'active', name: 'ACTIVE', count: 2, threshold: 2, layers: 9, temporary: 3 });
  assert.equal(groups.active.find(b => b.id === 'no-stack').layers, null);
  assert.equal(groups.pending.find(b => b.id === 'temporary').layers, 4);
  assert.deepEqual(bonds, before);
  assert.deepEqual(sheetBondGroups(undefined), { active: [], pending: [], disabled: [] });
  assert.equal(sheetBondGroups([{ bondId: 'unknown', active: true }]).active[0].name, 'unknown');
});

test('sheet displays real server layer gains for a mode-disabled bond without activating it', async () => {
  const { makeMatch, DATA } = await import('../match/harness.js');
  const h = makeMatch({ mode: 'solo', difficulty: 'FUNNY', fake: true }).start();
  try {
    h.toPrep(1);
    const ps = h.ps('p_0');
    const member = Object.values(DATA.chess).find(c => c.visible && !c.isGolden && c.bonds?.includes('investShip'));
    ps.hand[9] = ps.newPiece('chess', member.chessId);
    ps.recompute();
    assert.equal(ps.addLayers('investShip', 12), 12);
    const view = ps.privateView().bonds.find(b => b.bondId === 'investShip');
    assert.equal(view.off, true);
    assert.equal(view.active, false);
    let groups = sheetBondGroups(ps.privateView().bonds, id => h.m.gd.bond(id));
    assert.equal(groups.disabled.find(b => b.id === 'investShip').layers, 12);
    assert.equal(ps.addLayers('investShip', 3), 3);
    groups = sheetBondGroups(ps.privateView().bonds, id => h.m.gd.bond(id));
    assert.equal(groups.disabled.find(b => b.id === 'investShip').layers, 15);
    assert.ok(!groups.active.some(b => b.id === 'investShip'));
    assert.ok(!groups.pending.some(b => b.id === 'investShip'));
  } finally { h.m.dispose(); }
});

test('a drawn-grey bond keeps its layers and moves from pending to active at the real member threshold', async () => {
  const { makeMatch, DATA } = await import('../match/harness.js');
  const { thresholdsOf } = await import('../../server/match/bondsMeta.js');
  const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', fake: true, seed: 42 }).start();
  try {
    h.toPrep(1);
    const ps = h.ps('p_0');
    const id = [...h.m.disabledBonds].find(id => {
      const b = h.m.gd.bond(id);
      return !h.m.gd.modeInactiveBonds.has(id) && !b.noStack && b.countMode === 'BOARD' && thresholdsOf(b)[0] >= 2;
    });
    assert.ok(id, 'fixture has an actually drawn-grey, non-mode-disabled bond');
    const need = thresholdsOf(h.m.gd.bond(id))[0];
    const members = Object.values(DATA.chess).filter(c => c.visible && !c.isGolden && c.bonds?.includes(id)).slice(0, need);
    assert.equal(members.length, need);
    ps.board.clear();
    ps.hand.fill(null);
    ps.board.set('9,2', ps.newPiece('chess', members[0].chessId));
    ps.recompute();
    assert.equal(ps.addLayers(id, 7), 7);
    let groups = sheetBondGroups(ps.privateView().bonds, id => h.m.gd.bond(id));
    assert.equal(groups.pending.find(b => b.id === id)?.layers, 7);
    for (let i = 1; i < members.length; i++) ps.board.set(`9,${2 + i}`, ps.newPiece('chess', members[i].chessId));
    ps.recompute();
    const entry = ps.privateView().bonds.find(b => b.bondId === id);
    assert.equal(entry.active, true);
    assert.equal(entry.off, undefined);
    groups = sheetBondGroups(ps.privateView().bonds, id => h.m.gd.bond(id));
    assert.equal(groups.active.find(b => b.id === id)?.layers, 7);
    assert.ok(!groups.disabled.some(b => b.id === id));
  } finally { h.m.dispose(); }
});

test('sheet snapshots retain overlapping units, fractional positions and status flags', () => {
  const metadata = new Map([[1, { id: 1, name: 'operator', side: 'ally', dir: 'UP' }], [2, { id: 2, side: 'enemy' }]]);
  const units = sheetUnits({ units: [[1, 4, 9, 100, 200, 5, 10, 16, 3], [2, 4.2, 9.1, 80, 80, 0, 0, 1, 1]] }, metadata);
  assert.equal(sheetCells(units).get('9,4').length, 2);
  assert.equal(units[0].dir, 'UP');
  assert.equal(units[0].flags, 16);
  assert.equal(units[1].x, 4.2);
  assert.equal(sheetAddress(9, 4), 'E10');
  assert.deepEqual(sheetUnits({ units: [] }, metadata), []);
});

test('sheet reports use the local player and exclude uncounted leaks', () => {
  const result = { killed: 12, time: 50, perPlayer: {
    mine: { killed: 4, leaked: [{ counted: true }, { counted: false }, {}], unitStats: [{ uid: 3, dmg: 321 }] },
    other: { killed: 8, leaked: [{ counted: true }] },
  } };
  assert.deepEqual(sheetReport(result, 'mine'), { killed: 4, leaked: 2, time: 50, units: [{ uid: 3, dmg: 321 }] });
});
