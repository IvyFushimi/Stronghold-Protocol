import { openLoadout } from '../ui/loadoutSync.js';
// Spreadsheet match presentation. All mutations use the existing server-authoritative intents.
import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, confirmDialog } from '../ui/components.js';
import { useGameData, RichText } from '../ui/gameComponents.js';
import { store, useStore } from '../store.js';
import { net } from '../net.js';
import { data } from '../data.js';
import { battleRunner } from '../battle/runner.js';
import { actions, act } from '../ui/gameActions.js';
import { toast } from '../ui/toasts.js';
import { PHASE, GEO, UF } from '../../../shared/constants.js';
import { t } from '../../../shared/i18n.js';
import { placementContext, canPlace, dropIntent, deployFieldOf, fieldTile, effectiveStage, stageOverrides,
  deployedRecord, ownDiyRecord, normalizeSp, normalizePersonalChoice, isCombatPhase, chessLoadout, standInLoadout, terrainInfo, deviceInfo, deviceTipAt } from '../ui/gameLogic.js';
import { previewGrid, rangeTiles, retreatSlot } from '../ui/facing.js';
import { SheetChoice, SheetOffers, SheetCommand, SheetReplace, SheetExit } from '../ui/sheetChoices.js';
import { replaceRequest } from '../ui/equipReplace.js';
import { sheetAddress, sheetUnits, sheetCells, sheetReport } from '../ui/sheetModel.js';
import { SheetBondSummary, SheetOperatorBonds } from '../ui/sheetBonds.js';
import { commandText, commandStatus } from '../ui/bandCommand.js';
import { SheetEnemies } from '../ui/sheetEnemies.js';
import { garrisonText } from '../ui/showTags.js';

const ARROWS = { UP: '↑', RIGHT: '→', DOWN: '↓', LEFT: '←' };
const number = (v) => Math.round(Number(v) || 0).toLocaleString();

export function SheetMatch() {
  const state = useStore((s) => s);
  const { public: pub, private: priv, field } = state.match;
  const gd = useGameData();
  const [tab, setTab] = useState('field');
  const [selected, setSelected] = useState(null);
  const [inspect, setInspect] = useState(null);
  const [dir, setDir] = useState('RIGHT');
  const [busy, setBusy] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [replacement, setReplacement] = useState(null);
  const [frame, setFrame] = useState(null);
  const [reports, setReports] = useState([]);
  const [pickBusy, setPickBusy] = useState(null);
  const latest = useRef(null);
  const metadata = useRef(new Map());
  const activeField = useRef(null);
  const pending = useRef(false);
  const myId = state.me.playerId;
  const prep = pub?.phase === PHASE.PREP;
  const combat = isCombatPhase(pub?.phase);
  const editable = prep && !!priv?.alive && !priv?.ready;
  const deployField = deployFieldOf(pub, myId);
  const chessOf = (id) => ownDiyRecord(gd.chess(id), priv, { chess: data.get('chess'), backups: gd.backups }) || gd.chess(id);
  const ownChess = (id) => deployedRecord(chessOf(id), priv, chessOf, gd.backups);
  const record = (piece) => !piece ? null : piece.kind === 'enemy' ? gd.enemy(piece.id) : piece.kind === 'item' ? gd.item(piece.id) : piece.kind === 'token' ? gd.token(piece.id) : ownChess(piece.id);
  const nameOf = (piece) => record(piece)?.name || piece?.id || '';
  const ctx = placementContext({ priv, stage: gd.stage(pub.stageId), editable, field: deployField,
    getChess: chessOf, getItem: gd.item, getToken: gd.token, getEffect: gd.effect, backups: gd.backups, config: gd.config });
  const entry = ctx.pieces.get(selected);
  const piece = entry?.piece;
  const rawDetail = inspect ? record(inspect) : record(piece);
  const detailLoadout = rawDetail?.chessId ? (rawDetail.standInFor
    ? standInLoadout(rawDetail, chessOf, gd.backups)
    : chessLoadout(rawDetail, priv?.loadout, chessOf, { ops: priv?.ops, effects: data.get('effects') })) : null;
  const rec = detailLoadout ? { ...detailLoadout.record, skill: detailLoadout.skill } : rawDetail;
  const detailPiece = inspect || piece;
  // Match the original detail card: one native mode trait plus matching custom operator traits.
  const nativeTrait = (rec?.garrisonIds || []).map(gd.garrison).find((g) => g && !g.operatorTrait);
  const customTraits = rec?.chessId ? gd.list('garrisons').filter((g) =>
    g.operatorTrait?.charId === rec.charId && g.operatorTrait.elite === !!(rec.isGolden || detailPiece?.golden)) : [];
  const garrisons = [...(nativeTrait ? [nativeTrait] : []), ...customTraits];
  const stage = effectiveStage(gd.stage(pub.stageId), stageOverrides(priv, gd.effect));
  const showBattle = combat || pub.phase === PHASE.SETTLE;
  const rect = showBattle && field?.rect ? field.rect : GEO.NORMAL_RECT;
  const rows = Array.from({ length: rect.r1 - rect.r0 + 1 }, (_, i) => rect.r1 - i);
  const cols = Array.from({ length: rect.c1 - rect.c0 + 1 }, (_, i) => rect.c0 + i);
  const units = showBattle ? sheetUnits(frame, metadata.current) : [];
  const cells = sheetCells(units);
  const tileSnapshot = new Map((frame?.units || []).map((u) => [u[0], u]));
  const range = entry?.area === 'board' ? new Set(rangeTiles(previewGrid({ getChess: ownChess, getItem: gd.item, getToken: gd.token }, piece),
    entry.row, entry.col, piece.dir || dir).map(([r, c]) => `${r},${c}`)) : new Set();
  const sp = pub.phase === PHASE.SP_DRAFT ? normalizeSp(pub.sp, pub.players) : null;
  const personal = normalizePersonalChoice(pub, priv, myId);
  const shop = priv?.shop;
  const reward = shop?.rewardOffer;

  useEffect(() => {
    const enter = (f) => {
      if (!f || f.prep) return;
      activeField.current = f.fieldId;
      metadata.current = new Map((f.units || []).map((u) => [u.id, u]));
      latest.current = null;
      setFrame(null);
    };
    const snap = (s) => { if (s.fieldId === activeField.current) latest.current = s; };
    const events = (m) => {
      if (m.fieldId !== activeField.current) return;
      for (const e of m.ev || []) if (e[0] === 'spawn' && e[1]) metadata.current.set(e[1].id, e[1]);
    };
    const result = (m) => {
      if (!m.own) return;
      const round = store.get().match.public?.round;
      setReports((old) => [...old.filter((r) => r.battleId !== m.battleId), { ...m, round, summary: sheetReport(m.result, store.get().me.playerId) }].slice(-30));
    };
    enter(store.get().match.field);
    const off = [net.on('m.field', enter), net.on('b.snap', snap), net.on('b.ev', events)];
    if (battleRunner) {
      off.push(battleRunner.on('field', enter), battleRunner.on('snap', snap), battleRunner.on('ev', events), battleRunner.on('result', result));
      battleRunner.reshow();
    }
    const interval = setInterval(() => setFrame(latest.current), 250);
    return () => { off.forEach((f) => f()); clearInterval(interval); };
  }, []);

  useEffect(() => { setSelected(null); setInspect(null); }, [pub.phase]);

  async function run(fn) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try { await fn(); } finally { pending.current = false; setBusy(false); }
  }

  function select(p) {
    setSelected(p?.uid ?? null);
    setInspect(null);
    if (p?.dir) setDir(p.dir);
  }

  async function place(target) {
    if (!piece || !editable || busy) return;
    const check = canPlace(ctx, selected, target);
    if (!check.ok) { toast(check.reason, 'warn'); return; }
    const intent = dropIntent(ctx, selected, target);
    if (!intent) return;
    const replace = replaceRequest(ctx, intent, ownChess, gd.item);
    if (replace) { setReplacement(replace); return; }
    if (intent.t === 'g.move' || intent.t === 'g.art') intent.fields.dir = dir;
    await run(async () => { if (await act(intent.t, intent.fields, { sfx: false })) setSelected(null); });
  }

  function cellClick(row, col) {
    if (showBattle) {
      const u = cells.get(`${row},${col}`)?.find((x) => x.kind === 'op' || x.side === 'enemy');
      if (u) setInspect({ kind: u.side === 'enemy' ? 'enemy' : 'chess', id: u.defId });
      return;
    }
    const p = ctx.boardAt.get(`${row},${col}`)?.piece;
    if (piece && p?.uid !== selected) place({ area: 'board', row, col });
    else select(p);
  }

  async function orient(next) {
    setDir(next);
    if (editable && entry?.area === 'board') await run(() => actions.move(selected, { area: 'board', row: entry.row, col: entry.col }, next));
  }

  const button = (label, fn, disabled = false, cls = '') => html`<button type="button" class=${cls} disabled=${busy || disabled} onClick=${() => run(fn)}>${label}</button>`;
  const tabs = [['field', t('战场')], ['shop', t('招募')], ['bench', t('整备区')], ['bonds', t('盟约')], ['enemies', t('敌方清单')], ['report', t('战报')]];
  const phase = prep ? t('休整期') : combat ? t('作战中') : pub.phase === PHASE.SETTLE ? t('作战结束') : t('准备中');
  const bench = (list, area) => html`<div class="sheet-bench">${(list || []).map((p, idx) => html`<button type="button"
    class=${selected === p?.uid ? 'selected' : ''} disabled=${busy}
    onClick=${() => piece && (!p || piece.kind === 'item' && p.kind === 'chess') ? place({ area, idx }) : select(p)}>
    <small>${idx + 1}</small><b>${p ? nameOf(p) : '—'}</b><span>${p?.golden ? t('精锐') : p ? `T${p.tier || 1}` : ''}</span>
  </button>`)}</div>`;
  const shopTable = (slots, isReward = false) => html`<table class="sheet-table"><thead><tr><th>#</th><th>${t('干员')}</th><th>${t('职业')}</th><th>${t('盟约')}</th><th>${t('技能')}</th><th>${t('价格')}</th><th></th></tr></thead>
    <tbody>${(slots || []).map((s, idx) => {
      const r = record(s);
      const skill = r?.chessId ? (r.standInFor ? standInLoadout(r, chessOf, gd.backups) : chessLoadout(r, priv?.loadout, chessOf))?.skill : r?.skill;
      return html`<tr class=${s?.sold ? 'sold' : ''}><td>${idx + 1}</td><td><button class="sheet-link" onClick=${() => { setInspect(s); setSelected(null); }}>${r?.name || '—'}</button>${r?.isGolden ? ` · ${t('精锐')}` : ''}</td>
        <td>${r?.subProfessionName || s?.kind || ''}</td><td>${s?.kind === 'chess' ? (r?.bonds || []).map((id) => gd.bond(id)?.name || id).join('、') || '—' : '—'}</td><td>${skill?.name || ''}</td><td>${s?.price ?? 0}</td><td>${button(isReward ? t('选择') : t('招募'), () => isReward ? actions.reward(idx) : actions.buy(idx), !editable || !s || s.sold || (s.price || 0) > (priv?.funds || 0))}</td></tr>`;
    })}</tbody></table>`;

  return html`<div class="screen sheet" data-testid="sheet-match">
    <header class="sheet-title"><b>▦ ${t('资源计划工作簿')}.xlsx</b><span>${t('独立模拟')} · ${gd.stage(pub.stageId)?.name || ''}</span><button onClick=${() => setExitOpen(true)}>${t('退出')}</button></header>
    <div class="sheet-menu"><b>${t('文件')}</b><span>${t('开始')}</span><span>${t('数据')}</span><span>${t('视图')}</span><span>${t('帮助')}</span></div>
    <div class="sheet-ribbon"><div><strong>${t('第 {r} 回合', { r: pub.round })}</strong><span>${phase}${pub.paused ? ` · ${t('已暂停')}` : ''}</span></div>
      <div><small>${t('资金')}</small><strong>${priv?.funds ?? '—'}</strong></div><div><small>${t('目标生命值')}</small><strong>${priv?.lp ?? '—'}</strong></div>
      <div><small>${t('部署')}</small><strong>${priv?.deployCount || 0} / ${priv?.deployCap || 0}</strong></div>
      ${priv?.command ? html`<div class="sheet-command" data-testid="sheet-top-command"><small>${t('指令')}</small>
        <details key=${priv.command.effectId}><summary>${gd.band(priv.command.bandId)?.effectName || t('指令')} ▾</summary>
          <div class="sheet-command-panel"><${RichText} text=${commandText(priv.command)} />
            <p>${commandStatus(priv.command)}${priv.command.type === 'ACTIVE' ? ` · ${t('消耗 {n}', { n: priv.command.currentCost })}` : ''}</p>
            <div class="sheet-command-actions">${priv.command.targetType === 'NO_TARGET' ? button(t('使用指令'), () => actions.command(priv.command.effectId, {}), !editable || !priv.command.usable)
              : (priv.command.targets || []).map((target, idx) => button(target.uid != null ? nameOf(ctx.pieces.get(target.uid)?.piece) : target.slot != null ? `${target.slot + 1} · ${nameOf(shop?.slots?.[target.slot])}` : target.row != null ? sheetAddress(target.row, target.col) : `${t('选择')} ${idx + 1}`, () => actions.command(priv.command.effectId, target), !editable || !priv.command.usable))}</div>
          </div>
        </details><small>${commandStatus(priv.command)}</small>
      </div>` : null}
      <div class="sheet-tools"><button data-testid="sheet-loadout-open" onClick=${() => openLoadout('room', rec?.baseId || rec?.chessId, 'loadout')}>${t('干员调配')}</button>${button(`${t('刷新')} · ${shop?.refreshPrice ?? 0}`, actions.refresh, !editable)}
        ${button(shop?.frozen ? t('解冻') : t('冻结'), actions.freeze, !editable)}
        ${button(`${t('升级')} · ${shop?.upgradePrice ?? 0}`, actions.levelUp, !editable || shop?.level >= shop?.maxLevel)}
        ${prep ? button(priv?.ready ? t('取消准备') : t('开始战斗'), () => actions.ready(!priv?.ready), !priv?.ready && !priv?.canReady, 'sheet-primary') : null}
        ${combat && pub.players?.length === 1 ? button(pub.paused ? t('继续作战') : t('暂停'), () => actions.pause(!pub.paused), false, 'sheet-primary') : null}
      </div>
    </div>
    <div class="sheet-formula"><span>${entry?.area === 'board' ? sheetAddress(entry.row, entry.col) : 'A1'}</span><i>ƒx</i><div>${rec ? `${rec.name} · ${rec.trait?.desc || rec.desc || ''}` : t('选择整备区干员，再点击目标格部署；点击已部署干员可调整朝向。')}</div></div>
    <main class="sheet-work"><section class="sheet-document">
      ${tab === 'field' ? html`<div class="sheet-section"><${SheetBondSummary} bonds=${priv?.bonds} getBond=${gd.bond} /><div class="sheet-section-head"><h2>${t('战场')}</h2><span>${showBattle ? `${t('击杀')} ${frame?.killed || 0} / ${frame?.total || 0} · ${number(frame?.gt)}s` : t('浅绿为可部署位置，浅蓝为选中干员攻击范围')}</span></div>
        <p class="sheet-map-legend">${t('粗边框：地面敌人不可通行；地块文字说明效果，悬停查看完整说明。')}</p><div class="sheet-grid-scroll"><table class="sheet-grid"><thead><tr><th></th>${cols.map((c) => html`<th>${String.fromCharCode(65 + c)}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr><th>${r + 1}</th>${cols.map((c) => {
          const key = `${r},${c}`;
          const p = ctx.boardAt.get(key)?.piece;
          const [sr, sc] = showBattle ? [r, c] : fieldTile(deployField, r, c);
          const glyph = stage?.rows?.[sr]?.[sc];
          const tile = stage?.tiles?.[glyph];
          const group = cells.get(key) || [];
          const legal = !showBattle && piece && canPlace(ctx, selected, { area: 'board', row: r, col: c }).ok;
          const device = stage?.devices?.find((d) => d.pos?.[0] === sr && d.pos?.[1] === sc && (d.active ?? !d.hidden));
          const blocked = tile?.buildable === 'NONE' || (!showBattle && !ctx.deploy.ranged.has(key));
          // Ground navigation is independent of deployment. Crates remain costly, traversable paths.
          const closed = tile?.groundPassable === false || ['platform', 'mound'].includes(device?.role);
          const terrain = terrainInfo(stage, sr, sc) || (tile?.tileKey === 'tile_speedup' ? {
            name: t('加速地块'),
            lines: [t('地面干员及召唤物攻击速度 +{aspd}；地面敌人移动速度 ×{move}', {
              aspd: stage.special?.speedup?.attack_speed ?? 25, move: stage.special?.speedup?.move_speed ?? 1.5,
            }), t('离开地块后保留，不叠加；重生或离场后清除，飞行单位不受影响。')],
          } : null);
          const deviceTip = showBattle && frame
            ? deviceTipAt(stage, sr, sc, { units, snap: tileSnapshot }) : deviceInfo(stage, sr, sc);
          const tips = [terrain, deviceTip].filter(Boolean);
          const tileName = tips.map((tip) => tip.name).join(' / ') || (tile?.height === 'HIGH' && tile?.buildable !== 'NONE' ? t('高台') : '');
          const tileEffect = tips.flatMap((tip) => tip.lines).join('；');
          const tileTitle = [sheetAddress(r, c), tileName, tileEffect, closed ? t('地面敌人不可通行') : ''].filter(Boolean).join('\n');
          return html`<td class=${[blocked ? 'blocked' : '', closed ? 'closed-ground' : '', legal ? 'legal' : '', !showBattle && range.has(key) ? 'in-range' : '', p && selected === p.uid ? 'selected' : ''].join(' ')}>
            <button type="button" data-cell=${key} onClick=${() => cellClick(r, c)} title=${tileTitle}>
              ${showBattle ? group.map((u) => html`<span class=${u.side === 'enemy' ? 'sheet-enemy' : 'sheet-ally'}>${u.name || u.defId || '#'} ${u.side === 'ally' ? ARROWS[u.dir] || '' : ''}
                <small>${number(u.hp)} / ${number(u.maxHp)}${u.flags & UF.SKILL ? ` · ${t('技能')}` : ''}</small><meter min="0" max=${Math.max(1, u.maxHp)} value=${Math.max(0, u.hp)}></meter></span>`)
                : p ? html`<b>${nameOf(p)} ${ARROWS[p.dir || 'RIGHT']}</b><small>${p.golden ? t('精锐') : `T${p.tier}`} ${(p.items || []).map((it) => gd.item(it.id)?.name).join(' / ')}</small>` : null}
              ${tileName ? html`<span class="sheet-terrain"><strong>${tileName}</strong>${tileEffect ? html`<small>${tileEffect}</small>` : null}</span>` : null}
            </button></td>`;
        })}</tr>`)}</tbody></table></div>
        <div class="sheet-section-head"><h2>${t('整备区')}</h2><span>${t('先选干员，再选位置')}</span></div>${bench(priv?.hand, 'hand')}
        ${priv?.temp?.some(Boolean) ? html`<h3>${t('临时整备区')}</h3>${bench(priv.temp, 'temp')}` : null}
        ${reward ? html`<h3>${t('晋升奖励')}</h3>${shopTable(reward.slots, true)}` : null}
        ${prep ? html`<h3>${t('招募')} · Lv.${shop?.level}</h3>${shopTable(shop?.slots)}` : null}
      </div>` : null}
      ${tab === 'enemies' ? html`<${SheetEnemies} list=${priv?.nextEnemies} getEnemy=${gd.enemy} round=${pub.round} />` : null}
      ${tab === 'shop' ? html`<div class="sheet-section"><h2>${t('招募')} · Lv.${shop?.level}</h2>${reward ? html`<h3>${t('晋升奖励')}</h3>${shopTable(reward.slots, true)}` : null}${shopTable(shop?.slots)}</div>` : null}
      ${tab === 'bench' ? html`<div class="sheet-section"><h2>${t('整备区')}</h2>${bench(priv?.hand, 'hand')}<h3>${t('临时整备区')}</h3>${bench(priv?.temp, 'temp')}
        <h3>${t('已部署干员')}</h3><table class="sheet-table"><tbody>${(priv?.board || []).map((p) => html`<tr><td>${sheetAddress(p.row, p.col)}</td><td><button class="sheet-link" onClick=${() => select(p)}>${nameOf(p)}</button></td><td>${ARROWS[p.dir]}</td><td>${(p.items || []).map((it) => gd.item(it.id)?.name).join(' / ')}</td></tr>`)}</tbody></table></div>` : null}
      ${tab === 'bonds' ? html`<div class="sheet-section"><h2>${t('盟约')}</h2><table class="sheet-table"><thead><tr><th>${t('名称')}</th><th>${t('层数')}</th><th>${t('说明')}</th></tr></thead><tbody>${(priv?.bonds || []).map((b) => html`<tr><td>${gd.bond(b.id || b.bondId)?.name || b.name || b.id}</td><td>${b.layers ?? 0}</td><td><${RichText} text=${gd.bond(b.id || b.bondId)?.desc || b.desc || ''} /></td></tr>`)}</tbody></table>
        ${(priv?.effects || []).map((e) => html`<h3>${e.name}</h3><${RichText} text=${e.desc} />`)}</div>` : null}
      ${tab === 'report' ? html`<div class="sheet-section"><h2>${t('战报')}</h2><p>${t('本页记录当前会话内已完成的战斗；刷新页面后重新累计。')}</p><table class="sheet-table"><thead><tr><th>${t('回合')}</th><th>${t('击杀')}</th><th>${t('漏怪')}</th><th>${t('战斗时间')}</th></tr></thead><tbody>${reports.map((r) => html`<tr><td>${r.round}</td><td>${r.summary.killed}</td><td>${r.summary.leaked}</td><td>${number(r.summary.time)}s</td></tr>`)}</tbody></table>
        ${reports.length ? html`<h3>${t('已部署干员')} · ${reports.at(-1).round}</h3><table class="sheet-table"><thead><tr><th>${t('名称')}</th><th>${t('伤害')}</th><th>${t('治疗')}</th><th>${t('承伤')}</th><th>${t('击杀')}</th></tr></thead><tbody>${reports.at(-1).summary.units.map((u) => html`<tr><td>${gd.chess(u.defId)?.name || gd.token(u.defId)?.name || u.defId}</td><td>${number(u.dmg)}</td><td>${number(u.heal)}</td><td>${number(u.taken)}</td><td>${u.kills}</td></tr>`)}</tbody></table>` : null}
        ${!reports.length ? html`<p class="sheet-empty">${t('完成一场战斗后显示战报')}</p>` : null}
        <h3>${t('当前战场')}</h3><table class="sheet-table"><thead><tr><th>${t('名称')}</th><th>HP</th><th>SP</th><th>${t('位置')}</th></tr></thead><tbody>${units.map((u) => html`<tr><td>${u.name || u.defId}</td><td>${number(u.hp)} / ${number(u.maxHp)}</td><td>${number(u.sp)} / ${number(u.spMax)}</td><td>${sheetAddress(u.row, u.col)}</td></tr>`)}</tbody></table></div>` : null}
    </section><aside class="sheet-detail"><div class="sheet-section-head"><h2>${t('干员详情')}</h2><button onClick=${() => { setSelected(null); setInspect(null); }}>×</button></div>
      ${rec ? html`<h2>${rec.name}</h2><p>${rec.subProfessionName || ''} · T${rec.tier || 1}${rec.isGolden ? ` · ${t('精锐')}` : ''}</p>
        ${garrisons.map((g) => html`<section class="sheet-garrison" data-garrison=${g.garrisonId} aria-label=${t('特质')}>
          <h3>${t('特质')} <small>${g.eventTypeDesc || ''}</small></h3>
          <${RichText} text=${garrisonText(g, detailPiece)} />
        </section>`)}
        ${piece && !inspect ? html`<div class="sheet-directions">${Object.entries(ARROWS).map(([d, arrow]) => html`<button disabled=${!editable || busy} class=${dir === d ? 'selected' : ''} onClick=${() => orient(d)}>${arrow}</button>`)}</div>
          <div class="sheet-detail-actions">${entry?.area === 'board' ? button(t('撤退'), () => { const to = retreatSlot(ctx, selected); return to ? actions.move(selected, to) : toast(t('整备区已满'), 'warn'); }, !editable) : null}
            ${piece.kind === 'chess' ? button(t('出售'), async () => { if (await confirmDialog({ title: t('出售'), body: nameOf(piece) })) await actions.sell(selected); }, !editable) : null}</div>` : null}
        ${rec.stats ? html`<dl><dt>HP</dt><dd>${number(rec.stats.maxHp)}</dd><dt>${t('攻击')}</dt><dd>${number(rec.stats.atk)}</dd><dt>${t('防御')}</dt><dd>${number(rec.stats.def)}</dd><dt>${t('阻挡')}</dt><dd>${rec.stats.blockCnt}</dd></dl>` : null}
        <${SheetOperatorBonds} record=${rec} piece=${inspect || piece} priv=${priv} mode=${gd.config?.modes?.[pub.modeId]} gd=${gd} morphMode=${ctx.morphMode} />
        <h3>${t('特性')}</h3><${RichText} text=${rec.trait?.desc || rec.desc || ''} />
        ${rec.skill ? html`<h3>${rec.skill.name}</h3><${RichText} text=${rec.skill.desc} />` : null}
        ${(rec.talents || []).filter((x) => !x.hidden).map((talent) => html`<h3>${talent.name}</h3><${RichText} text=${talent.desc} />`)}
      ` : html`<div class="sheet-empty"><b>▦</b><p>${t('选择干员查看技能、天赋与特性')}</p></div>`}

    </aside></main>
    <nav class="sheet-tabs">${tabs.map(([id, label]) => html`<button class=${tab === id ? 'active' : ''} onClick=${() => setTab(id)}>${label}</button>`)}<span>${state.connection.status} · ${t('静音')} · ${t('表格模式')}</span></nav>
    <footer class="sheet-status"><span>${t('就绪')} · ${phase}</span><span>${t('战斗按原规则计算，界面每秒刷新四次')} · 100%</span></footer>
    ${sp ? html`<${SheetChoice} key=${`${pub.round}:${sp.family}`} pub=${pub} sp=${sp} myId=${myId} solo=${true} busyIdx=${pickBusy} onPick=${async (i) => { setPickBusy(i); await actions.choice(i); setPickBusy(null); }} />` : null}
    ${personal ? html`<${SheetChoice} key=${personal.id} pub=${pub} sp=${personal} myId=${myId} solo=${true} personal=${true} busyIdx=${pickBusy} onPick=${async (i) => { setPickBusy(i); await actions.choice(i, personal.id); setPickBusy(null); }} />` : null}
    ${pub.offers?.length && !sp && !personal ? html`<${SheetOffers} pub=${pub} myId=${myId} readOnly=${!priv?.alive} onAction=${actions.offer} />` : null}
    ${priv?.commandDraft && prep ? html`<${SheetCommand} key=${priv.commandDraft.id} draft=${priv.commandDraft} />` : null}
    ${replacement ? html`<${SheetReplace} request=${replacement} onCancel=${() => setReplacement(null)} onConfirm=${async (uid) => { await run(() => actions.equip(replacement.item.uid, replacement.targetUid, uid)); setReplacement(null); setSelected(null); }} />` : null}
    ${exitOpen ? html`<${SheetExit} open=${true} solo=${true} onClose=${() => setExitOpen(false)} />` : null}
  </div>`;
}
