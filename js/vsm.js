/**
 * CyclePulse Module 5: Value Stream Mapping (VSM) Dashboard
 * Supports new user VSM entries & read-only inspection of ST-100 Boots JS VSM.
 */
(function (global) {
  'use strict';

  const { Store, IEMath } = global.CyclePulse;
  const { escapeHtml, safeNumber } = IEMath;

  function renderDonutChart(analytics) {
    const host = document.getElementById('vsm-donut-chart');
    if (!host) return;

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 74;
    const strokeWidth = 26;
    const circumference = 2 * Math.PI * radius;

    let cumulativeOffset = 0;
    const segments = analytics.categories
      .filter((c) => c.seconds > 0)
      .map((cat) => {
        const len = analytics.totalLeadTimeSec > 0
          ? (cat.seconds / analytics.totalLeadTimeSec) * circumference
          : 0;
        const dashArray = `${len} ${circumference - len}`;
        const dashOffset = -cumulativeOffset;
        cumulativeOffset += len;
        return `
          <circle
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="none"
            stroke="${cat.color}"
            stroke-width="${strokeWidth}"
            stroke-dasharray="${dashArray}"
            stroke-dashoffset="${dashOffset}"
          >
            <title>${escapeHtml(cat.label)}: ${cat.seconds.toFixed(1)}s (${cat.percentage.toFixed(2)}%)</title>
          </circle>
        `;
      })
      .join('');

    host.innerHTML = `
      <svg viewBox="0 0 ${size} ${size}" class="w-48 h-48 mx-auto" role="img" aria-label="VSM Time Breakdown Donut Chart">
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#F1F5F9" stroke-width="${strokeWidth}" />
        <g transform="rotate(-90 ${cx} ${cy})">
          ${segments}
        </g>
        <text x="${cx}" y="${cy - 6}" text-anchor="middle" class="fill-slate-900 text-xl font-extrabold" style="font-family: 'JetBrains Mono', monospace;">
          ${analytics.orgEfficiencyPct.toFixed(2)}%
        </text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" class="fill-slate-500 text-[11px] font-semibold">
          Org. Efficiency
        </text>
        <text x="${cx}" y="${cy + 30}" text-anchor="middle" class="fill-slate-400 text-[10px]" style="font-family: 'JetBrains Mono', monospace;">
          (${analytics.totalLeadTimeSec.toFixed(1)}s total)
        </text>
      </svg>
    `;
  }

  function render(ctx) {
    const vsm = ctx.getModuleData('vsm');
    const a = ctx.analytics.vsm;
    const ro = ctx.isReadOnly;

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('vsm-total-lead', `${a.totalLeadTimeSec.toFixed(1)} sec`);
    setText('vsm-org-eff-badge', `${a.orgEfficiencyPct.toFixed(2)}% (~${a.approxEfficiencyPct}%)`);

    const stackedBar = document.getElementById('vsm-stacked-bar');
    if (stackedBar) {
      if (a.totalLeadTimeSec <= 0) {
        stackedBar.innerHTML = '<div class="w-full h-full flex items-center justify-center text-xs text-slate-400">Enter seconds below to plot VSM lead time</div>';
      } else {
        stackedBar.innerHTML = a.categories
          .map((cat) => {
            const width = Math.max(0, cat.percentage);
            return `
              <div
                style="width: ${width.toFixed(2)}%; background-color: ${cat.color};"
                class="h-full transition-all duration-300 flex items-center justify-center text-[11px] font-mono-tabular font-bold text-white overflow-hidden"
                title="${escapeHtml(cat.symbol)} ${escapeHtml(cat.label)}: ${cat.seconds.toFixed(1)}s (${cat.percentage.toFixed(2)}%)"
              >
                ${width >= 10 ? `${cat.percentage.toFixed(1)}%` : ''}
              </div>
            `;
          })
          .join('');
      }
    }

    renderDonutChart(a);

    const cardsHost = document.getElementById('vsm-category-cards');
    if (cardsHost) {
      cardsHost.innerHTML = a.categories
        .map(
          (cat) => `
            <div class="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold"
                  style="background-color: ${cat.bgTint}; color: ${cat.textColor};"
                >${cat.symbol}</div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-slate-900 truncate">${escapeHtml(cat.label)}</div>
                  <div class="text-xs font-mono-tabular text-slate-500">${cat.percentage.toFixed(2)}% of Lead Time</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="font-mono-tabular text-lg font-extrabold text-slate-900">${cat.seconds.toFixed(1)} <span class="text-xs font-normal text-slate-500">sec</span></div>
                <div class="h-1.5 w-20 rounded-full bg-slate-100 overflow-hidden mt-1 ml-auto">
                  <div class="h-full rounded-full" style="width: ${cat.percentage.toFixed(1)}%; background-color: ${cat.color};"></div>
                </div>
              </div>
            </div>
          `
        )
        .join('');
    }

    const setInput = (id, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (document.activeElement !== el) el.value = String(val ?? '');
      el.disabled = ro;
    };
    setInput('vsm-model-input', vsm.modelName);
    setInput('vsm-input-va', vsm.valueAddedSec);
    setInput('vsm-input-nva', vsm.nonValueAddedSec);
    setInput('vsm-input-control', vsm.controlInspectionSec);
    setInput('vsm-input-transport', vsm.transportationSec);
  }

  function bindEvents() {
    document.getElementById('vsm-model-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('vsm', (d) => { d.modelName = e.target.value; });
    });

    const bindings = [
      ['vsm-input-va', 'valueAddedSec'],
      ['vsm-input-nva', 'nonValueAddedSec'],
      ['vsm-input-control', 'controlInspectionSec'],
      ['vsm-input-transport', 'transportationSec']
    ];

    for (const [id, field] of bindings) {
      document.getElementById(id)?.addEventListener('input', (e) => {
        const val = safeNumber(e.target.value, -1, 0);
        if (val >= 0) {
          Store.updateWorkspace('vsm', (d) => { d[field] = val; });
        }
      });
    }
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Vsm = { init, render };
})(window);
