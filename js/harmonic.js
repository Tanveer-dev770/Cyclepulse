/**
 * CyclePulse Module 2: Line Balancing (Harmonic Average)
 * Supports blank line balancing sheets, adding processes with comma-separated OR Stopwatch observations,
 * live Harmonic Mean / BPT / LBR calculation, SVG BPT ±15% Bar Chart, and read-only History inspection.
 */
(function (global) {
  'use strict';

  const { Store, IEMath } = global.CyclePulse;
  const { escapeHtml, safeNumber, formatStopwatch } = IEMath;

  // Ephemeral Harmonic Stopwatch state
  let running = false;
  let accumulatedMs = 0;
  let lastStartPerfMs = 0;
  let lastLapTotalMs = 0;
  let rafId = null;

  function getElapsedMs() {
    return running ? accumulatedMs + (performance.now() - lastStartPerfMs) : accumulatedMs;
  }

  function updateClock() {
    const totalMs = getElapsedMs();
    const splitMs = Math.max(0, totalMs - lastLapTotalMs);
    const el = document.getElementById('har-sw-display');
    if (el) el.textContent = formatStopwatch(splitMs / 1000);
  }

  function tick() {
    if (!running) return;
    updateClock();
    rafId = window.requestAnimationFrame(tick);
  }

  function toggleStopwatch() {
    if (running) {
      accumulatedMs += performance.now() - lastStartPerfMs;
      running = false;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
    } else {
      running = true;
      lastStartPerfMs = performance.now();
      tick();
    }
    updateClock();
    syncSwBtn();
  }

  function captureLapIntoInput() {
    const totalMs = getElapsedMs();
    const splitMs = totalMs - lastLapTotalMs;
    if (splitMs <= 10) return;
    lastLapTotalMs = totalMs;
    const sec = (splitMs / 1000).toFixed(2);
    const obsInput = document.getElementById('har-new-obs');
    if (obsInput) {
      const prev = obsInput.value.trim();
      obsInput.value = prev ? `${prev}, ${sec}` : sec;
    }
    updateClock();
  }

  function resetStopwatch() {
    if (running) toggleStopwatch();
    accumulatedMs = 0;
    lastLapTotalMs = 0;
    updateClock();
    syncSwBtn();
  }

  function syncSwBtn() {
    const btn = document.getElementById('btn-har-sw-toggle');
    const lapBtn = document.getElementById('btn-har-sw-lap');
    if (btn) {
      btn.textContent = running ? 'Pause' : 'Start';
      btn.classList.toggle('bg-amber-500', running);
      btn.classList.toggle('bg-blue-600', !running);
    }
    if (lapBtn) {
      lapBtn.disabled = !running && getElapsedMs() - lastLapTotalMs <= 10;
    }
  }

  function renderHarmonicBarChart(analytics) {
    const host = document.getElementById('har-bar-chart');
    if (!host) return;

    const procs = analytics.processes;
    if (procs.length === 0) {
      host.innerHTML =
        '<div class="py-10 text-center text-sm text-slate-400">Add processes below (or duplicate Sandal NH 900 JR from History) to plot Graph Time vs. BPT.</div>';
      return;
    }

    const width = 880;
    const height = 340;
    const margin = { top: 28, right: 24, bottom: 72, left: 56 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;

    const maxVal = Math.max(analytics.ucl * 1.2, analytics.maxGraphTime * 1.12, 10);
    const yScale = (val) => margin.top + plotH - (val / maxVal) * plotH;

    const ticks = 5;
    const gridLines = [];
    for (let i = 0; i <= ticks; i++) {
      const val = (maxVal / ticks) * i;
      const y = yScale(val);
      gridLines.push(`
        <line x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}" stroke="#E2E8F0" stroke-width="1" />
        <text x="${margin.left - 8}" y="${y + 4}" text-anchor="end" class="fill-slate-500 text-[11px]" style="font-family: 'JetBrains Mono', monospace;">${val.toFixed(0)}s</text>
      `);
    }

    const yUcl = yScale(analytics.ucl);
    const yLcl = yScale(analytics.lcl);
    const yBpt = yScale(analytics.bpt);
    const bandHeight = Math.max(1, yLcl - yUcl);

    const step = plotW / procs.length;
    const barW = Math.min(48, step * 0.62);

    const barsHtml = procs
      .map((p, idx) => {
        const cx = margin.left + idx * step + step / 2;
        const barX = cx - barW / 2;
        const barY = yScale(p.graphTime);
        const barH = Math.max(2, margin.top + plotH - barY);

        let fill = '#2563EB';
        if (p.isBottleneck) fill = '#EF4444';
        else if (p.graphTime >= analytics.lcl && p.graphTime <= analytics.ucl) fill = '#10B981';
        else if (p.graphTime < analytics.lcl) fill = '#F59E0B';
        else fill = '#F97316';

        return `
          <g>
            <title>Process ${escapeHtml(p.no)}: ${escapeHtml(p.name)} — Graph Time: ${p.graphTime.toFixed(2)}s (${p.operators} ops)</title>
            <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" fill="${fill}" opacity="0.92" />
            <text x="${cx}" y="${barY - 6}" text-anchor="middle" class="text-[11px] font-bold ${p.isBottleneck ? 'fill-red-600' : 'fill-slate-800'}" style="font-family: 'JetBrains Mono', monospace;">
              ${p.graphTime.toFixed(2)}s
            </text>
            <text x="${cx}" y="${margin.top + plotH + 18}" text-anchor="middle" class="fill-slate-700 text-[11px] font-bold" style="font-family: 'JetBrains Mono', monospace;">
              #${escapeHtml(p.no)}
            </text>
            <text x="${cx}" y="${margin.top + plotH + 34}" text-anchor="middle" class="fill-slate-400 text-[10px]" style="font-family: 'JetBrains Mono', monospace;">
              ${p.operators} op
            </text>
          </g>
        `;
      })
      .join('');

    host.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" class="w-full h-auto" role="img" aria-label="Harmonic Graph Time vs Basic Pitch Time Bar Chart">
        ${gridLines.join('')}
        <rect x="${margin.left}" y="${yUcl}" width="${plotW}" height="${bandHeight}" fill="#10B981" opacity="0.14" />
        <line x1="${margin.left}" y1="${yUcl}" x2="${width - margin.right}" y2="${yUcl}" stroke="#10B981" stroke-width="1.5" stroke-dasharray="4 4" />
        <line x1="${margin.left}" y1="${yLcl}" x2="${width - margin.right}" y2="${yLcl}" stroke="#10B981" stroke-width="1.5" stroke-dasharray="4 4" />
        ${barsHtml}
        <line x1="${margin.left}" y1="${yBpt}" x2="${width - margin.right}" y2="${yBpt}" stroke="#0F172A" stroke-width="2" stroke-dasharray="6 4" />
        <rect x="${width - margin.right - 156}" y="${Math.max(4, yUcl - 22)}" width="154" height="18" rx="4" fill="#ECFDF5" stroke="#A7F3D0" />
        <text x="${width - margin.right - 79}" y="${Math.max(16, yUcl - 9)}" text-anchor="middle" class="fill-emerald-800 text-[10px] font-bold" style="font-family: 'JetBrains Mono', monospace;">
          UCL (+${analytics.controlLimitPct}%): ${analytics.ucl.toFixed(2)}s
        </text>
        <rect x="${margin.left + 8}" y="${Math.max(4, yBpt - 22)}" width="128" height="18" rx="4" fill="#0F172A" />
        <text x="${margin.left + 72}" y="${Math.max(16, yBpt - 9)}" text-anchor="middle" class="fill-white text-[10px] font-bold" style="font-family: 'JetBrains Mono', monospace;">
          BPT: ${analytics.bpt.toFixed(2)}s
        </text>
      </svg>
    `;
  }

  function render(ctx) {
    const har = ctx.getModuleData('harmonic');
    const a = ctx.analytics.harmonic;
    const ro = ctx.isReadOnly;

    const modelInput = document.getElementById('har-model-input');
    if (modelInput) {
      if (document.activeElement !== modelInput) modelInput.value = har.modelName || '';
      modelInput.disabled = ro;
    }

    const clInput = document.getElementById('har-control-limit-input');
    if (clInput) {
      if (document.activeElement !== clInput) clInput.value = String(har.controlLimitPct);
      clInput.disabled = ro;
    }

    const addFormWrap = document.getElementById('har-add-process-card');
    if (addFormWrap) addFormWrap.classList.toggle('hidden', ro);

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('har-total-harmonic', `${a.totalHarmonicAvg.toFixed(2)} s`);
    setText('har-total-ops', `${a.totalOperators}`);
    setText('har-bpt-val', `${a.bpt.toFixed(2)} s`);
    setText('har-limits-range', `${a.lcl.toFixed(2)}s – ${a.ucl.toFixed(2)}s (±${a.controlLimitPct}%)`);
    setText('har-lbr-val', `${a.lbr.toFixed(2)}%`);
    setText(
      'har-bottleneck-val',
      a.bottleneckProcess ? `Process ${a.bottleneckProcess.no} (${a.bottleneckProcess.graphTime.toFixed(2)}s)` : '—'
    );

    renderHarmonicBarChart(a);

    const tbody = document.getElementById('har-processes-tbody');
    if (!tbody) return;

    if (a.processes.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="py-10 text-center text-sm text-slate-500">
            <div class="font-semibold text-slate-700">No processes in this Line Balance sheet yet.</div>
            <p class="mt-1 text-xs text-slate-400">Add your first process above or load <strong>Sandal NH 900 JR</strong> from History.</p>
            <div class="mt-3 flex justify-center">
              <button type="button" data-har-empty-focus class="min-h-[44px] rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Create First Record</button>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    const activeEl = document.activeElement;
    const activeKey = activeEl && tbody.contains(activeEl) ? activeEl.dataset.editKey : null;

    tbody.innerHTML = a.processes
      .map((p) => {
        const obsStr = p.observations.map((v) => v.toFixed(2)).join(', ');
        return `
          <tr class="${p.isBottleneck ? 'bg-red-50/60' : ''}">
            <td data-label="No." class="font-mono-tabular font-bold text-slate-700">${escapeHtml(p.no)}</td>
            <td data-label="Process" class="font-medium text-slate-900 min-w-[170px]">${escapeHtml(p.name)}</td>
            <td data-label="Observations (sec)" class="min-w-[220px]">
              <input
                type="text"
                value="${escapeHtml(obsStr)}"
                ${ro ? 'disabled' : ''}
                data-har-id="${escapeHtml(p.id)}"
                data-har-field="observations"
                data-edit-key="obs-${escapeHtml(p.id)}"
                aria-label="Observations for ${escapeHtml(p.name)}"
                class="w-full rounded-md border border-slate-200 bg-white disabled:bg-slate-50 px-2.5 py-1 text-xs font-mono-tabular text-slate-800"
              >
            </td>
            <td data-label="Avg CT" class="font-mono-tabular text-slate-700">${p.avgCt.toFixed(2)} s</td>
            <td data-label="Harmonic Avg" class="font-mono-tabular font-semibold text-slate-900">${p.harmonicAvg.toFixed(2)} s</td>
            <td data-label="Operators">
              <input
                type="number"
                min="1"
                step="1"
                value="${p.operators}"
                ${ro ? 'disabled' : ''}
                data-har-id="${escapeHtml(p.id)}"
                data-har-field="operators"
                data-edit-key="ops-${escapeHtml(p.id)}"
                aria-label="Operators for ${escapeHtml(p.name)}"
                class="w-16 rounded-md border border-slate-200 bg-white disabled:bg-slate-50 px-2 py-1 text-right text-xs font-mono-tabular font-bold text-slate-900"
              >
            </td>
            <td data-label="Graph Time" class="font-mono-tabular font-bold ${p.isBottleneck ? 'text-red-600' : 'text-slate-900'}">
              ${p.graphTime.toFixed(2)} s
            </td>
            <td data-label="Flag">
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide"
                style="background-color: ${p.status.badgeBg}; color: ${p.status.badgeText};"
              >${p.isBottleneck ? 'BOTTLENECK' : p.aboveUcl ? 'ABOVE UCL' : p.belowLcl ? 'BELOW LCL' : 'IN CONTROL'}</span>
            </td>
            <td data-label="Action" class="text-right">
              ${
                ro
                  ? '<span class="text-[11px] text-slate-400">Read-only</span>'
                  : `<button type="button" data-har-del="${escapeHtml(p.id)}" class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete process ${escapeHtml(p.name)}">
                      <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                    </button>`
              }
            </td>
          </tr>
        `;
      })
      .join('');

    if (activeKey) {
      tbody.querySelector(`[data-edit-key="${CSS.escape(activeKey)}"]`)?.focus({ preventScroll: true });
    }
    updateClock();
    syncSwBtn();
  }

  function bindEvents() {
    document.getElementById('har-model-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('harmonic', (d) => { d.modelName = e.target.value; });
    });

    document.getElementById('har-control-limit-input')?.addEventListener('input', (e) => {
      const val = safeNumber(e.target.value, 0, 1);
      if (val >= 1) Store.updateWorkspace('harmonic', (d) => { d.controlLimitPct = val; });
    });

    document.getElementById('btn-har-sw-toggle')?.addEventListener('click', toggleStopwatch);
    document.getElementById('btn-har-sw-lap')?.addEventListener('click', captureLapIntoInput);
    document.getElementById('btn-har-sw-reset')?.addEventListener('click', resetStopwatch);

    document.getElementById('har-add-process-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const noEl = document.getElementById('har-new-no');
      const nameEl = document.getElementById('har-new-name');
      const opsEl = document.getElementById('har-new-operators');
      const obsEl = document.getElementById('har-new-obs');

      const name = nameEl?.value?.trim();
      const parsedObs = (obsEl?.value || '')
        .split(/[\s,;]+/)
        .map((t) => Number(t.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);

      if (!name || parsedObs.length === 0) {
        global.CyclePulse.App?.showToast('Provide a process name and at least one positive observation.', 'warning');
        return;
      }

      const ctx = Store.getViewContext();
      const count = ctx.getModuleData('harmonic').processes.length;
      const no = noEl?.value?.trim() || String(count + 1);
      const operators = Math.max(1, Math.round(safeNumber(opsEl?.value, 1, 1)));

      Store.updateWorkspace('harmonic', (d) => {
        d.processes.push({
          id: Store.generateId('hm'),
          no,
          name,
          observations: parsedObs,
          operators
        });
      });

      if (noEl) noEl.value = '';
      if (nameEl) nameEl.value = '';
      if (obsEl) obsEl.value = '';
      resetStopwatch();
      global.CyclePulse.App?.showToast(`Added process "${name}".`);
    });

    const tbody = document.getElementById('har-processes-tbody');
    tbody?.addEventListener('change', (e) => {
      const el = e.target;
      const id = el.dataset.harId;
      if (!id || el.dataset.harField !== 'observations') return;

      const parsed = el.value
        .split(/[\s,;]+/)
        .map((t) => Number(t.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);

      if (parsed.length === 0) {
        global.CyclePulse.App?.showToast('Enter at least one positive observation time.', 'warning');
        return;
      }
      Store.updateWorkspace('harmonic', (d) => {
        const proc = d.processes.find((p) => p.id === id);
        if (proc) proc.observations = parsed;
      });
    });

    tbody?.addEventListener('input', (e) => {
      const el = e.target;
      const id = el.dataset.harId;
      if (!id || el.dataset.harField !== 'operators') return;
      const val = Math.round(safeNumber(el.value, 0, 1));
      if (val >= 1) {
        Store.updateWorkspace('harmonic', (d) => {
          const proc = d.processes.find((p) => p.id === id);
          if (proc) proc.operators = val;
        });
      }
    });

    tbody?.addEventListener('click', (e) => {
      if (e.target.closest('[data-har-empty-focus]')) {
        document.getElementById('har-new-name')?.focus();
        return;
      }
      const delBtn = e.target.closest('[data-har-del]');
      if (!delBtn) return;
      const id = delBtn.dataset.harDel;
      Store.updateWorkspace('harmonic', (d) => {
        d.processes = d.processes.filter((p) => p.id !== id);
      });
      global.CyclePulse.App?.showToast('Process removed.');
    });
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Harmonic = { init, render };
})(window);
