import { useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { SheetDialog, SheetTable, SheetDeadline, useSheetAction } from './sheetChrome.js';
import { RichText } from './gameComponents.js';
import { cardPickable, resolveSpCard } from './choiceOverlay.js';
import { offerSeat, offerPickable, offerVisible } from './offerOverlay.js';
import { commandText } from './bandCommand.js';
import { actions } from './gameActions.js';
import { quitMatch, awayStore } from './matchChrome.js';
import { store, emptyMatch } from '../store.js';
import { t } from '../../../shared/i18n.js';

export function SheetChoice({ pub, sp, myId, busyIdx, onPick }) {
  const [selected, setSelected] = useState(null);
  const { busy, run } = useSheetAction();
  const can = card => !busy && cardPickable(sp, card, { myId, solo: true, busyIdx });
  const chosen = sp.cards.find(c => c.idx === selected);
  return html`<${SheetDialog} title=${t('调整方案')} note=${sp.name || t('机变')} testId="sheet-choice" tools=${html`
    <${SheetDeadline} deadline=${sp.untimed ? null : pub.deadline} />
    <button class="sheet-primary" data-testid="sheet-choice-confirm" disabled=${!can(chosen)} onClick=${() => run(() => onPick(selected))}>${t('确认选择')}</button>`}>
    <${RichText} text=${sp.desc || ''} />
    <${SheetTable} headings=${[t('选择'), t('名称'), t('阶位'), t('说明')]} rows=${sp.cards.map(c => { const r = resolveSpCard(c, sp.family); return [html`<input type="radio" name="sheet-choice" aria-label=${r.name} disabled=${!can(c)} checked=${selected === c.idx} onChange=${() => setSelected(c.idx)} />`, r.name, r.tier ?? '—', html`<${RichText} text=${r.desc} />`]; })} />
  <//>`;
}

export function SheetCommand({ draft }) {
  const [selected, setSelected] = useState(null);
  const { busy, run } = useSheetAction();
  return html`<${SheetDialog} title=${t('更换指令')} tools=${html`<button class="sheet-primary" disabled=${busy || selected == null} onClick=${() => run(() => actions.commandChoice(draft.id, selected))}>${t('确认选择')}</button>`}>
    <${SheetTable} headings=${[t('选择'), t('说明'), t('消耗')]} rows=${draft.cards.map((c, i) => [html`<input type="radio" name="sheet-command" aria-label=${String(i + 1)} checked=${selected === i} disabled=${busy} onChange=${() => setSelected(i)} />`, html`<${RichText} text=${commandText(c)} />`, c.cost])} /><//>`;
}

export function SheetReplace({ request, onCancel, onConfirm }) {
  const [selected, setSelected] = useState(null);
  const { busy, run } = useSheetAction();
  return html`<${SheetDialog} title=${t('替换装备')} note=${`${request.targetName} · ${request.item.name}`} onClose=${busy ? undefined : onCancel} tools=${html`
    <button disabled=${busy} onClick=${onCancel}>${t('取消')}</button><button class="sheet-primary" disabled=${busy || selected == null} onClick=${() => run(() => onConfirm(selected))}>${t('确认选择')}</button>`}>
    <p>${t('被替换的装备将被销毁。')}</p><${SheetTable} headings=${[t('选择'), t('名称')]} rows=${request.options.map(i => [html`<input type="radio" name="sheet-replace" aria-label=${i.name} checked=${selected === i.uid} disabled=${busy} onChange=${() => setSelected(i.uid)} />`, i.name])} /><//>`;
}

export function SheetExit({ onClose }) {
  const { busy, run } = useSheetAction();
  return html`<${SheetDialog} title=${t('关闭计划')} note=${t('确认退出本次模拟？')} onClose=${busy ? undefined : onClose} tools=${html`
    <button disabled=${busy} onClick=${onClose}>${t('取消')}</button><button class="sheet-primary" disabled=${busy} onClick=${() => run(quitMatch)}>${t('退出')}</button>`} />`;
}

export function SheetRecovery({ ended }) {
  const { busy, run } = useSheetAction();
  return html`<${SheetDialog} title=${ended ? t('本局模拟已结束') : t('AI 托管中')} note=${ended ? t('同盟已返回等待室') : t('AI 正在代为操作你的席位')} tools=${html`
    <button class="sheet-primary" disabled=${busy} onClick=${() => run(async () => {
      if (ended) store.set({ match: emptyMatch() });
      else if (await actions.autoplay(false)) awayStore.set({ away: false });
    })}>${ended ? t('再次模拟') : t('返回模拟')}</button>`} />`;
}

export function SheetOffers({ pub, myId, readOnly, onAction }) {
  const [dismissed, setDismissed] = useState([]);
  const [selected, setSelected] = useState(null);
  const { busy, run } = useSheetAction();
  const offer = offerVisible(pub.offers, myId, dismissed);
  if (!offer) return html`<button class="sheet-offer-dock" onClick=${() => setDismissed([])}>${t('插件选择')}</button>`;
  const seat = offerSeat(offer, myId);
  const can = offerPickable(offer, myId, readOnly, busy ? true : null);
  const slots = seat?.slots || [];
  const chosen = slots.find(c => `${offer.seq}:${c.idx}:${c.id}` === selected);
  return html`<${SheetDialog} title=${t('插件选择')} note=${offer.id} onClose=${offer.quorum === 'none' ? () => setDismissed([...dismissed, offer.seq]) : undefined} tools=${html`
    <${SheetDeadline} deadline=${offer.deadline} /><button class="sheet-primary" disabled=${!can || !chosen || chosen.available === false} onClick=${() => run(() => onAction(offer, chosen.idx, false, chosen.id))}>${t('确认选择')}</button>`}>
    <${SheetTable} headings=${[t('选择'), t('名称'), t('说明'), t('刷新')]} rows=${slots.map(c => [html`<input type="radio" name="sheet-offer" aria-label=${c.name} disabled=${!can || c.available === false} checked=${chosen === c} onChange=${() => setSelected(`${offer.seq}:${c.idx}:${c.id}`)} />`, c.name, c.desc, html`<button disabled=${!can || c.remaining <= 0} onClick=${() => run(() => onAction(offer, c.idx, true, c.id))}>${t('刷新（剩余 {n} 次）', { n: c.remaining })}</button>`])} /><//>`;
}
