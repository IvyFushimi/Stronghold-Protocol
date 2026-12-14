import { html } from './components.js';
import { RichText } from './gameComponents.js';
import { groupEnemies } from './gameLogic.js';
import { abilityRows } from './abilityLines.js';
import { t } from '../../../shared/i18n.js';

// Use the same server wave preview and grouping as the original enemy intelligence drawer.
export function SheetEnemies({ list, getEnemy, round }) {
  const rows = groupEnemies(list, getEnemy);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return html`<section class="sheet-section" data-testid="sheet-enemies">
    <div class="sheet-section-head"><h2>${t('敌方清单')}</h2><span>${t('第 {r} 回合', { r: round })} · ${t('数量')} ${total}</span></div>
    <p>${t('本回合出场清单，数量不随击杀减少。')}</p>
    <table class="sheet-table"><thead><tr><th>#</th><th>${t('名称')}</th><th>${t('数量')}</th><th>${t('类型')}</th><th>${t('说明')}</th></tr></thead>
      <tbody>${rows.map((row, index) => {
        const enemy = getEnemy(row.enemyKey);
        const tags = [row.tag === 'boss' ? t('领袖') : row.tag === 'bounty' ? t('悬赏') : row.tag === 'escort' ? t('护卫') : '',
          row.rank === 'BOSS' ? t('领袖') : row.rank === 'ELITE' ? t('精英') : '', row.fly ? t('空中') : ''];
        return html`<tr key=${`${row.enemyKey}|${row.tag}`} data-enemy-id=${row.enemyKey}><td>${index + 1}</td><td>${row.name}</td><td>${row.count}</td>
          <td>${[...new Set(tags.filter(Boolean))].join(' / ') || '—'}</td><td><${RichText} text=${enemy?.desc || ''} />
            ${abilityRows(enemy?.abilities, false).map(a => html`<${RichText} text=${a.text} />`)}</td></tr>`;
      })}</tbody>
    </table>${!rows.length ? html`<p class="sheet-empty">${t('暂无敌方情报')}</p>` : null}
  </section>`;
}
