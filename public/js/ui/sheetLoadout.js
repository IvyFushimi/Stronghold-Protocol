import { useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { SheetDialog } from './sheetChrome.js';
import { useGameData, RichText } from './gameComponents.js';
import { useStore } from '../store.js';
import { loadoutStore, closeLoadout, setEntries } from './loadoutSync.js';
import { rosterOf, recordsOf, chessOptions, effectiveChoice, setChoice } from './loadoutModel.js';
import { PHASE } from '../../../shared/constants.js';
import { ruleOption } from '../../../shared/plugins/rules.js';
import { t } from '../../../shared/i18n.js';

// Presentation only: storage, version mapping, debounce/flush and server phase gates are original.
export function SheetLoadout({ st }) {
  const gd = useGameData();
  const state = useStore((s) => s);
  const [query, setQuery] = useState('');
  const [elite, setElite] = useState(false);
  const roster = rosterOf(gd.list('chess')).filter((c) => c.name.includes(query.trim()));
  const id = roster.some((c) => c.chessId === st.sel) ? st.sel : roster[0]?.chessId;
  const { base, golden } = recordsOf(id, gd.chess);
  const options = base ? chessOptions(base, golden).skillOptions : [];
  const choice = base ? effectiveChoice(st.entries, base, golden) : null;
  const phase = state.match?.public?.phase;
  const prepOpen = phase === PHASE.PREP && ruleOption(state.room?.content?.rules, 'prepLoadout') === 'prep' && !state.match?.private?.ready;
  const locked = !!state.room?.inMatch && phase !== PHASE.INFO_CHECK && phase !== PHASE.LOBBY && !prepOpen;
  const notOwned = st.notOwned?.includes(base?.chessId);
  const choose = (skill) => {
    const entries = loadoutStore.get().entries;
    setEntries(setChoice(entries, base, golden, { skill }), { base: entries });
  };
  return html`<${SheetDialog} title=${t('干员调配')} onClose=${closeLoadout} testId="sheet-loadout"
    tools=${html`<button type="button" onClick=${closeLoadout}>${t('完成')}</button>`}>
    <p role="status" data-testid="sheet-loadout-status">${locked ? t('本局的调配已锁定，修改将在下一局生效') : t('选择技能后自动保存；本局以服务端确认的配置为准。')}</p>
    <p>${t('战斗中不能更换本局技能；休整期能否调整取决于本局规则。')}</p>
    ${st.sync === 'error' ? html`<p role="alert">${t('同步失败')}</p>` : null}
    <div class="sheet-loadout-layout"><div>
      <input aria-label=${t('搜索')} placeholder=${t('搜索')} value=${query} onInput=${(e) => setQuery(e.currentTarget.value)} />
      <select size="12" aria-label=${t('干员')} data-testid="sheet-loadout-roster" value=${id || ''} onChange=${(e) => loadoutStore.set({ sel: e.currentTarget.value })}>
        ${roster.map((c) => html`<option value=${c.chessId}>T${c.tier} · ${c.name}</option>`)}
      </select></div><div>
      ${base ? html`<h3>${base.name}</h3>
        ${notOwned ? html`<p>${t('未持有：替补干员技能固定，当前调整在恢复持有后生效。')}</p>` : null}
        <label><input type="checkbox" checked=${elite} onChange=${(e) => setElite(e.currentTarget.checked)} /> ${t('精锐')}</label>
        <table class="sheet-table"><thead><tr><th>${t('选择')}</th><th>${t('技能')}</th><th>${t('效果')}</th></tr></thead><tbody>
          ${options.map((o) => { const sk = (elite ? o.elite : o.normal) || o.normal || o.elite; return html`<tr>
            <td><input type="radio" name="sheet-skill" aria-label=${sk?.name || `S${o.index + 1}`} data-skill-index=${o.index} checked=${choice.skill === o.index} onChange=${() => choose(o.index)} /></td>
            <td>S${o.index + 1} · ${sk?.name || ''}${o.isDefault ? html`<small>${t('默认')}</small>` : null}</td>
            <td><${RichText} text=${sk?.desc || ''} /></td></tr>`; })}
        </tbody></table>
      ` : null}
    </div></div>
  <//>`;
}
