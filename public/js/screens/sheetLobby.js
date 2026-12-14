import { openLoadout } from '../ui/loadoutSync.js';
import { useState } from '../../vendor/hooks.module.js';
import { html } from '../ui/components.js';
import { SheetPage, SheetTable, useSheetAction } from '../ui/sheetChrome.js';
import { useStore, store, emptyMatch } from '../store.js';
import { net, identity } from '../net.js';
import { enterSession, sanitizeName } from './title.js';
import { roomFacts } from './room.js';
import { useGameData, RichText } from '../ui/gameComponents.js';
import { lobbyVersion, setLobbyVersion, versionLabel, versionContentStatus, DEFAULT_VERSION, soloTimedOf } from '../versions.js';
import { contentSet } from '../content.js';
import { DIFFICULTIES } from '../../../shared/constants.js';
import { t } from '../../../shared/i18n.js';

export function SheetTitle() {
  const [name, setName] = useState(() => identity.loadName() || '');
  const connected = useStore((s) => ['connected', 'online'].includes(s.connection.status));
  const start = () => enterSession(name);
  return html`<${SheetPage} title=${t('工作簿登记')} note=${t('填写使用人后打开资源计划表')} testId="sheet-title">
    <section class="sheet-section sheet-intro"><h2>${t('工作簿信息')}</h2>
      <form onSubmit=${(e) => { e.preventDefault(); if (connected) start(); }}>
        <${SheetTable} headings=${[t('项目'), t('内容')]} rows=${[
          [t('文件名称'), `${t('资源计划工作簿')}.xlsx`],
          [t('使用人'), html`<input id="sheet-name" aria-label=${t('使用人')} value=${name} maxLength="16" onInput=${(e) => setName(e.currentTarget.value)} autocomplete="off" />`],
          [t('运行方式'), t('本地运行 · 自动保存对局进度')],
          [t('说明'), t('非官方同人复刻，仅供个人非商业使用')],
        ]} />
        <div class="sheet-page-actions"><button type="submit" class="sheet-primary" disabled=${!sanitizeName(name) || !connected}>${t('打开工作簿')}</button></div>
      </form>
    </section><//>`;
}

export function SheetLobby() {
  const s = useStore((s) => s);
  const version = lobbyVersion(s);
  const status = useStore((c) => version === DEFAULT_VERSION ? 'ready' : versionContentStatus(c, version), Object.is, contentSet);
  const gd = useGameData();
  const [chosen, setChosen] = useState(null);
  const [unlimited, setUnlimited] = useState(true);
  const { busy, run } = useSheetAction();
  const modes = Object.entries(gd.config?.modes || {}).filter(([, m]) => m.type === 'SINGLE' && m.inScope !== false)
    .map(([id, m]) => ({ ...m, id })).sort((a, b) => (a.sortId || 0) - (b.sortId || 0));
  const selected = modes.find((m) => m.id === chosen) || modes.find((m) => m.difficulty === 'FUNNY') || modes[0];
  const ready = gd.ready && status === 'ready' && s.connection.status === 'online';
  const create = () => run(() => net.request('room.create', { mode: 'solo',
    ...(s.versions ? { version } : {}), modeId: selected.id,
    ...(DIFFICULTIES.includes(selected.difficulty) ? { difficulty: selected.difficulty } : {}),
    ...(soloTimedOf(gd.config, version) === true && unlimited ? { soloUnlimited: true } : {}),
  }));
  return html`<${SheetPage} title=${t('计划参数')} note=${`${s.me.name} · ${t('独立模拟')}`} testId="sheet-lobby"
    tools=${html`<button type="button" data-testid="sheet-loadout-open" disabled=${!ready} onClick=${() => openLoadout('lobby', null, 'loadout')}>${t('干员调配')}</button><button type="button" disabled=${busy} onClick=${() => { identity.setEntered(false); store.patch('session', { entered: false }); }}>${t('更换使用人')}</button>
      <button type="button" class="sheet-primary" data-testid="sheet-create" disabled=${busy || !ready || !selected} onClick=${create}>${t('新建计划')}</button>`}>
    <section class="sheet-section"><h2>${t('基本设置')}</h2>
      <${SheetTable} headings=${[t('参数'), t('当前值'), t('说明')]} rows=${[
        [t('版本'), html`<select aria-label=${t('版本')} value=${version} disabled=${busy} onChange=${(e) => { setChosen(null); setLobbyVersion(e.currentTarget.value); }}>
          ${(s.versions || [{ id: DEFAULT_VERSION }]).map((v) => html`<option value=${v.id}>${versionLabel(v.id)}</option>`)}</select>`, status === 'ready' ? t('数据就绪') : t('正在载入模拟数据…')],
        [t('休整时限'), html`<label><input type="checkbox" checked=${unlimited} disabled=${soloTimedOf(gd.config, version) !== true || busy} onChange=${(e) => setUnlimited(e.currentTarget.checked)} /> ${t('不限时')}</label>`, t('切换工作表不会暂停战斗')],
      ]} />
      <h2 class="sheet-section-gap">${t('方案列表')}</h2>
      ${ready ? html`<table class="sheet-table"><thead><tr><th>#</th><th>${t('选择')}</th><th>${t('名称')}</th><th>${t('回合')}</th><th>${t('说明')}</th></tr></thead><tbody>${modes.map((m, index) => html`<tr class=${selected?.id === m.id ? 'sheet-row-selected' : ''}>
        <td>${index + 1}</td><td><input type="radio" name="sheet-mode" aria-label=${m.name} checked=${selected?.id === m.id} onChange=${() => setChosen(m.id)} /></td><td><button class="sheet-link" onClick=${() => setChosen(m.id)}>${m.name}</button></td>
        <td>${m.lastRound}</td><td><${RichText} text=${m.desc || ''} /></td></tr>`)}</tbody></table>` : html`<p role="status">${t('正在载入模拟数据…')}</p>`}
    </section><//>`;
}

export function SheetRoom() {
  const s = useStore((s) => s);
  const gd = useGameData();
  const { busy, run } = useSheetAction();
  const room = s.room;
  if (!room) return null;
  const facts = roomFacts(room, s.me.playerId);
  const mode = gd.config?.modes?.[room.modeId];
  const leave = () => run(async () => { await net.request('room.leave'); store.set({ room: null, match: emptyMatch() }); });
  return html`<${SheetPage} title=${t('执行确认')} note=${t('检查参数后开始本次计划')} testId="sheet-room" tools=${html`
    <button data-testid="sheet-loadout-open" onClick=${() => openLoadout('room', null, 'loadout')}>${t('干员调配')}</button>
    <button disabled=${busy} onClick=${leave}>${t('返回大厅')}</button>
    <button class="sheet-primary" data-testid="sheet-start" disabled=${busy || !facts.canStart || s.connection.status !== 'online'} onClick=${() => run(() => net.request('room.start'))}>${t('开始模拟')}</button>`}>
    <section class="sheet-section"><${SheetTable} headings=${[t('参数'), t('当前值')]} rows=${[
      [t('版本'), versionLabel(room.version || DEFAULT_VERSION)], [t('方案'), mode?.name || room.modeId || room.difficulty],
      [t('回合'), mode?.lastRound || '—'], [t('使用人'), s.me.name], [t('数据状态'), facts.contentReady ? t('数据就绪') : t('正在载入模拟数据…')],
      [t('说明'), html`<${RichText} text=${mode?.desc || ''} />`],
    ]} /></section><//>`;
}
