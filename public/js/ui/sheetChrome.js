// Shared office-style chrome. Actions and modal focus handling stay with the existing application.
import { useRef, useState } from '../../vendor/hooks.module.js';
import { html, Modal, useTicker } from './components.js';
import { useStore, serverNow } from '../store.js';
import { toastError } from './toasts.js';
import { t } from '../../../shared/i18n.js';

export function useSheetAction() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try { return await fn(); }
    catch (err) { toastError(err); return false; }
    finally { pending.current = false; setBusy(false); }
  };
  return { busy, run };
}

export function SheetDeadline({ deadline }) {
  useTicker(1000);
  return html`<span class="sheet-deadline">${deadline > 0 ? t('还剩 {n} 秒', { n: Math.max(0, Math.ceil((deadline - serverNow()) / 1000)) }) : t('不限时')}</span>`;
}

export function SheetPage({ title, note = '', tools = null, tabs = [], active = null, onTab, children, testId = 'sheet-page' }) {
  const online = useStore((s) => s.connection.status === 'online');
  return html`<div class="screen sheet sheet-page" data-testid=${testId}>
    <header class="sheet-title"><b>▦ ${t('资源计划工作簿')}.xlsx</b><span>${t('本地工作簿')}</span><span class="sheet-title-state">${online ? t('已连接服务器') : t('正在连接…')}</span></header>
    <div class="sheet-menu"><b>${t('文件')}</b><span>${t('开始')}</span><span>${t('数据')}</span><span>${t('视图')}</span><span>${t('帮助')}</span></div>
    <div class="sheet-ribbon"><div><strong>${title}</strong><span>${note}</span></div><div class="sheet-tools">${tools}</div></div>
    <div class="sheet-formula"><span>A1</span><i>ƒx</i><div>${note || title}</div></div>
    <div class="sheet-column-labels">${['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((col) => html`<span>${col}</span>`)}</div>
    <main class="sheet-page-body">${children}</main>
    <nav class="sheet-tabs">${tabs.length ? tabs.map(([id, label]) => html`<button type="button" class=${active === id ? 'active' : ''} disabled=${!onTab && active !== id} onClick=${() => onTab?.(id)}>${label}</button>`)
      : html`<button type="button" class="active">${title}</button>`}<span>${t('本地工作簿')} · ${t('静音')}</span></nav>
    <footer class="sheet-status"><span>${t('就绪')}</span><span>100%</span></footer>
  </div>`;
}

export function SheetDialog({ title, note, tools, onClose, children, testId }) {
  return html`<${Modal} open=${true} title=${title} class="sheet-dialog" closeOnBackdrop=${false} onClose=${onClose} closeX=${!!onClose}
    actions=${tools}><div class="sheet-dialog-content" data-testid=${testId}>${note ? html`<p>${note}</p>` : null}${children}</div><//>`;
}

export function SheetTable({ headings, rows }) {
  return html`<div class="sheet-table-scroll"><table class="sheet-table"><thead><tr><th>#</th>${headings.map((h) => html`<th>${h}</th>`)}</tr></thead>
    <tbody>${rows.map((row, index) => html`<tr><td class="sheet-row-number">${index + 1}</td>${row.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</tbody></table></div>`;
}
