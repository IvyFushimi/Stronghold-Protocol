import { openLoadout } from '../ui/loadoutSync.js';
import { useState } from '../../vendor/hooks.module.js';
import { html, confirmDialog } from '../ui/components.js';
import { SheetPage, SheetTable, SheetDeadline, useSheetAction } from '../ui/sheetChrome.js';
import { useStore, store, emptyMatch } from '../store.js';
import { data } from '../data.js';
import { useGameData, RichText } from '../ui/gameComponents.js';
import { actions } from '../ui/gameActions.js';
import { quitMatch } from '../ui/matchChrome.js';
import { matchInfoModel } from '../ui/matchInfo.js';
import { normalizeDraft, normalizeResult, modeOffBonds, bandOffBonds, bandOffLine } from '../ui/gameLogic.js';
import { allowedBands } from './bandDraft.js';
import { diySlot, diySlotIds } from '../../../shared/diy.js';
import { diyBringCap } from '../../../shared/diyBring.js';
import { slotRecord } from '../ui/diyModel.js';
import { t } from '../../../shared/i18n.js';

export function SheetLoading({ message }) {
  return html`<${SheetPage} title=${t('数据处理')} note=${message || t('正在进入模拟…')} testId="sheet-loading"><section class="sheet-section"><p role="status">${message || t('正在进入模拟…')}</p></section><//>`;
}

export function SheetSetup({ mode }) {
  const s = useStore(s => s);
  const pub = s.match.public, priv = s.match.private, myId = s.me.playerId;
  const gd = useGameData();
  const [selected, setSelected] = useState(null);
  const [picked, setPicked] = useState([]);
  const { busy, run } = useSheetAction();
  const me = pub.players?.find(p => p.playerId === myId);
  const model = matchInfoModel(pub, { bonds: gd.list('bonds'), chess: gd.chess, mode: gd.config?.modes?.[pub.modeId] });
  const draft = normalizeDraft(pub.draft, pub.players);
  const bands = allowedBands(gd.list('bands'), gd.config?.modes?.[pub.modeId]?.type || 'SINGLE', pub.modeId);
  const chosen = bands.find(b => b.bandId === selected);
  const offBonds = modeOffBonds(gd.config?.modes?.[pub.modeId]);
  const pack = { chess: data.get('chess'), backups: gd.backups };
  const roster = priv?.diy || {};
  const ids = diySlotIds(pack).filter(id => roster[id]);
  const banned = new Set(priv?.diyBanned || []);
  const confirmed = pub.diyCheck?.picks?.[myId];
  const shown = Array.isArray(confirmed) ? confirmed : picked;
  const tier = id => diySlot(id, pack)?.tier;
  const blocked = id => banned.has(id) || (!shown.includes(id) && shown.filter(x => tier(x) === tier(id)).length >= (diyBringCap(pub.diyCheck?.limits, tier(id)) ?? Infinity));
  const title = mode === 'briefing' ? t('初始参数') : mode === 'draft' ? t('策略选择') : t('人员配置');
  const ready = mode === 'briefing' ? !!me && !me.ready : mode === 'draft' ? !!chosen && !draft.picks.get(myId) : !Array.isArray(confirmed);
  const submit = () => run(() => mode === 'briefing' ? actions.infoReady(pub.setupRevision ?? 0) : mode === 'draft' ? actions.band(selected) : actions.diyBring(picked));
  return html`<${SheetPage} title=${title} note=${gd.config?.modes?.[pub.modeId]?.name || ''} testId=${`sheet-${mode}`} tools=${html`
    <${SheetDeadline} deadline=${pub.deadline} />
    ${mode === 'briefing' ? html`<button data-testid="sheet-loadout-open" onClick=${() => openLoadout('briefing', null, 'loadout')}>${t('干员调配')}</button>` : null}
    <button disabled=${busy} onClick=${() => run(async () => { if (await confirmDialog({ title: t('退出'), body: t('确认退出本次模拟？') })) await quitMatch(); })}>${t('退出')}</button>
    ${mode === 'briefing' ? html`<button disabled=${busy || !!pub.rerollVote} onClick=${() => run(() => actions.rerollSetup(pub.setupRevision ?? 0))}>${t('重新抽取')}</button>` : null}
    <button class="sheet-primary" data-testid="sheet-confirm" disabled=${busy || !ready} onClick=${submit}>${t('确认选择')}</button>`}>
    <section class="sheet-section">
    ${mode === 'briefing' ? html`
      <${SheetTable} headings=${[t('参数'), t('内容')]} rows=${[[t('战场'), gd.stage(pub.stageId)?.name], [t('首领'), gd.boss(pub.bossId)?.name || pub.bossId || '—'], [t('本局禁用干员'), model.banned.map(id => gd.chess(id)?.name).join('、') || '—']]} />
      ${model.choice ? html`<h3>${t('盟约选择')}</h3><${SheetTable} headings=${[t('选择'), t('盟约')]} rows=${model.choice.groups.map((group, idx) => [html`<input type="radio" name="sheet-bonds" aria-label=${String(idx + 1)} checked=${model.choice.picked === idx} disabled=${busy || !!pub.rerollVote} onChange=${() => run(() => actions.bondGroup(idx, pub.setupRevision ?? 0))} />`, group.map(id => gd.bond(id)?.name || id).join('、')])} />` : null}
      <h3>${t('盟约')}</h3><${SheetTable} headings=${[t('名称'), t('状态'), t('说明')]} rows=${model.bonds.map(b => [b.name, model.stateOf(b.bondId) === 'off' ? t('本局禁用') : model.stateOf(b.bondId) === 'drawn' ? t('部分盟约所含干员阵容不完整') : t('可用'), html`<${RichText} text=${b.desc || ''} />`])} />
    ` : mode === 'draft' ? html`<${SheetTable} headings=${[t('选择'), t('名称'), t('初始生命值'), t('说明')]} rows=${bands.map(b => [html`<input type="radio" name="sheet-band" aria-label=${b.name} checked=${selected === b.bandId} disabled=${busy || !!draft.picks.get(myId)} onChange=${() => setSelected(b.bandId)} />`, b.name, b.totalHp ?? '—', html`<${RichText} text=${b.desc || ''} />${bandOffBonds(b, offBonds).length ? html`<p class="sheet-note">${bandOffLine(bandOffBonds(b, offBonds).map(id => gd.bond(id)?.name || id))}</p>` : null}`])} />`
    : html`<p>${t('按阶位选择携带人员；留空则不携带自编干员。')}</p><${SheetTable} headings=${[t('选择'), t('阶位'), t('名称'), t('技能'), t('上限')]} rows=${ids.map(id => { const r = slotRecord(id, roster[id], pack, { elite: true }); return [html`<input type="checkbox" aria-label=${r?.name || id} checked=${shown.includes(id)} disabled=${busy || Array.isArray(confirmed) || blocked(id)} onChange=${() => setPicked(shown.includes(id) ? shown.filter(x => x !== id) : [...shown, id])} />`, tier(id), r?.name || id, r?.skill?.name || '—', diyBringCap(pub.diyCheck?.limits, tier(id)) ?? '—']; })} />`}
    </section><//>`;
}

export function SheetResult() {
  const s = useStore(s => s);
  const gd = useGameData();
  const { busy, run } = useSheetAction();
  if (!s.match.result) return html`<${SheetLoading} message=${t('正在汇总数据…')} />`;
  const result = normalizeResult(s.match.result, s.match.public);
  return html`<${SheetPage} title=${t('执行汇总')} note=${result.victory ? t('计划已完成') : t('计划已结束')} testId="sheet-result" tools=${html`
    <button disabled=${busy} onClick=${() => run(quitMatch)}>${t('返回大厅')}</button>
    <button class="sheet-primary" disabled=${busy} onClick=${() => store.set({ match: emptyMatch() })}>${t('再次模拟')}</button>`}>
    <section class="sheet-section"><${SheetTable} headings=${[t('项目'), t('数值')]} rows=${[
      [t('结果'), result.victory ? t('通过') : t('未通过')], [t('回合'), `${result.roundsPassed} / ${result.lastRound}`],
      [t('用时'), `${Math.round((result.durationMs || 0) / 1000)}s`],
    ]} /><h3>${t('统计数据')}</h3><${SheetTable} headings=${[t('使用人'), t('策略'), t('目标生命值'), t('伤害'), t('击杀'), t('漏怪')]} rows=${result.players.map(p => [p.name, gd.band(p.bandId)?.name || p.bandId || '—', p.lp, Math.round(p.stats?.dmgDealt || 0), p.stats?.kills || 0, p.stats?.leaks || 0])} />
    ${result.players.map(p => html`<h3>${p.name} · ${t('已部署干员')}</h3><${SheetTable} headings=${[t('名称'), t('阶位'), t('装备')]} rows=${(p.lineup || []).map(u => [gd.chess(u.id)?.name || u.name || u.id, u.golden ? t('精锐') : u.tier || '—', (u.items || []).map(i => gd.item(i.id || i)?.name || i.id || i).join('、') || '—'])} />`)}
    </section><//>`;
}
