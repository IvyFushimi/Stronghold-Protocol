import { html } from './components.js';
import { useState } from '../../vendor/hooks.module.js';
import { SheetDialog } from './sheetChrome.js';
import { RichText } from './gameComponents.js';
import { sheetBondGroups } from './sheetModel.js';
import { t } from '../../../shared/i18n.js';
import { pieceBondIds, modeOffBonds } from './gameLogic.js';
import { bondDisplay } from './bondStrip.js';
import { formatBondEffect } from './richText.js';

export function SheetOperatorBonds({ record, piece, priv, mode, gd, morphMode }) {
  const ids = pieceBondIds(record, piece?.items, gd.item, morphMode);
  const disabled = modeOffBonds(mode);
  if (!ids.length) return null;
  return html`<section class="sheet-operator-bonds" data-testid="sheet-operator-bonds"><h3>${t('盟约')}</h3>
    ${ids.map(id => {
      const entry = priv?.bonds?.find(b => b.bondId === id);
      const display = bondDisplay(id, entry);
      const b = display.record;
      const off = entry?.off || disabled.has(id);
      return html`<section class="sheet-operator-bond" key=${id} data-bond-detail=${id}>
        <h4>${b?.name || id}<span>${off ? t('本局禁用') : entry?.active ? t('已激活') : t('尚未激活')}</span></h4>
        <p>${t('人数')} ${display.count} / ${display.thresholds[0] ?? '—'} · ${t('层数')} ${b?.noStack ? t('不叠层') : display.total}</p>
        <${RichText} text=${formatBondEffect(b, display.total) || b?.desc || ''} />
      </section>`;
    })}
  </section>`;
}

export function SheetBondSummary({ bonds, getBond }) {
  const [openId, setOpenId] = useState(null);
  const groups = sheetBondGroups(bonds, getBond);
  const entry = bonds?.find(b => b.bondId === openId);
  const display = openId ? bondDisplay(openId, entry) : null;
  const record = display?.record;
  return html`<section class="sheet-bond-summary" aria-label=${t('盟约概览')} data-testid="sheet-bond-summary">
    ${[['active', t('已激活盟约')], ['pending', t('待激活盟约')], ...(groups.disabled.length ? [['disabled', t('本局禁用')]] : [])].map(([key, title]) => html`
      <section class=${`sheet-bond-group sheet-bond-group--${key}`} data-bond-group=${key}>
        <h3>${title}<span>${groups[key].length}</span></h3>
        <div class="sheet-bond-scroll"><table class="sheet-table"><thead><tr><th>${t('名称')}</th><th>${t('人数')}</th><th>${t('层数')}</th></tr></thead>
          <tbody>${groups[key].length ? groups[key].map(b => html`<tr key=${b.id} data-bond-id=${b.id}>
            <td><button type="button" class="sheet-link" aria-haspopup="dialog" onClick=${() => setOpenId(b.id)}>${b.name}</button></td><td>${b.count}${b.threshold != null ? ` / ${b.threshold}` : ''}</td>
            <td>${b.layers == null ? t('不叠层') : b.layers}${b.temporary > 0 ? html`<small title=${t('临时层数')}> (${t('临时')} ${b.temporary})</small>` : null}</td>
          </tr>`) : html`<tr><td colspan="3" class="sheet-bond-empty">${key === 'active' ? t('暂无已激活盟约') : t('暂无待激活盟约')}</td></tr>`}</tbody>
        </table></div>
      </section>`)}
    ${display ? html`<${SheetDialog} title=${record?.name || openId} onClose=${() => setOpenId(null)} testId="sheet-bond-effect">
      <p>${entry?.off ? t('本局禁用') : entry?.active ? t('已激活') : t('尚未激活')} · ${t('人数')} ${display.count} / ${display.thresholds[0] ?? '—'} · ${t('层数')} ${record?.noStack ? t('不叠层') : display.total}</p>
      <${RichText} text=${formatBondEffect(record, display.total) || record?.desc || ''} />
    <//>` : null}
  </section>`;
}
