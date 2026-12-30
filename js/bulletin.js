/**
 * CyclePulse Module 1: SMV & Operation Bulletin
 * Supports creating blank bulletins, adding/editing/deleting operations,
 * integrated Time Study Lap Stopwatch, and read-only History inspection.
 */
(function (global) {
  'use strict';

  const { Store, IEMath } = global.CyclePulse;
  const { escapeHtml, safeNumber, computeTimeStudyStats, formatStopwatch } = IEMath;

  let searchQuery = '';
  let filterStatus = 'ALL';
  let stopwatchOpen = false;

  let running = false;
  let accumulatedMs = 0;
  let lastStartPerfMs = 0;
  let lastLapTotalMs = 0;
  let rafId = null;

  function getElapsedMs() {
    return running ? accumulatedMs + (performance.now() - lastStartPerfMs) : accumulatedMs;
  }

  function updateClockDisplays() {
    const totalMs = getElapsedMs();
    const splitMs = Math.max(0, totalMs - lastLapTotalMs);
    const mainEl = document.getElementById('bul-sw-main');
    const splitEl = document.getElementById('bul-sw-split');
    if (mainEl) mainEl.textContent = formatStopwatch(totalMs / 1000);
    if (splitEl) splitEl.textContent = formatStopwatch(splitMs / 1000);
  }

  function tick() {
    if (!running) return;
    updateClockDisplays();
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
    updateClockDisplays();
    syncStopwatchButtons();
  }

  function recordLap() {
    const totalMs = getElapsedMs();
    const splitMs = totalMs - lastLapTotalMs;
    if (splitMs <= 10) return;
    lastLapTotalMs = totalMs;

    const ctx = Store.getViewContext();
    if (ctx.isReadOnly) return;
    const bul = ctx.getModuleData('bulletin');
    const op = bul.operations.find((o) => o.id === bul.timeStudy.targetOpId);
    const opName = op ? `${op.no}. ${op.name}` : bul.timeStudy.customOperationName?.trim() || 'New Operation';

    Store.updateWorkspace('bulletin', (draft) => {
      draft.timeStudy.laps.push({
        id: Store.generateId('lap'),
        operation: opName,
        durationSec: +(splitMs / 1000).toFixed(2),
        cumulativeSec: +(totalMs / 1000).toFixed(2),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    });
  }

  function resetStopwatch(clearLaps = false) {
    if (running) toggleStopwatch();
    accumulatedMs = 0;
    lastLapTotalMs = 0;
    updateClockDisplays();
    syncStopwatchButtons();
    if (clearLaps) {
      Store.updateWorkspace('bulletin', (draft) => {
        draft.timeStudy.laps = [];
      });
    }
  }

  function syncStopwatchButtons() {
    const btn = document.getElementById('btn-bul-sw-toggle');
    const lapBtn = document.getElementById('btn-bul-sw-lap');
    if (btn) {
      btn.innerHTML = running
        ? '<i data-lucide="pause" class="h-4 w-4"></i> Pause'
        : '<i data-lucide="play" class="h-4 w-4"></i> Start';
      btn.classList.toggle('bg-amber-500', running);
      btn.classList.toggle('hover:bg-amber-600', running);
      btn.classList.toggle('bg-blue-600', !running);
      btn.classList.toggle('hover:bg-blue-700', !running);
    }
    if (lapBtn) {
      lapBtn.disabled = !running && getElapsedMs() - lastLapTotalMs <= 10;
    }
    if (global.lucide) global.lucide.createIcons();
  }

  function sendStopwatchAvgToOp() {
    const ctx = Store.getViewContext();
    if (ctx.isReadOnly) return;
    const bul = ctx.getModuleData('bulletin');
    const stats = computeTimeStudyStats(bul.timeStudy.laps, bul.ratingPct, bul.allowancePct, bul.piecesPerPair);
    if (stats.count === 0) return;

    const avgRounded = +stats.avgObservedSec.toFixed(2);
    const targetId = bul.timeStudy.targetOpId;

    if (targetId === 'custom') {
      const name = bul.timeStudy.customOperationName?.trim() || 'Studied Operation';
      const newId = Store.generateId('op');
      Store.updateWorkspace('bulletin', (draft) => {
        draft.operations.push({
          id: newId,
          no: String(draft.operations.length + 1),
          name,
          machineType: 'Post Bed Single Needle',
          manpower: 1,
          avgCt: avgRounded
        });
        draft.timeStudy.targetOpId = newId;
      });
      global.CyclePulse.App?.showToast(`Added operation "${name}" (${avgRounded}s).`);
      return;
    }

    const op = bul.operations.find((o) => o.id === targetId);
    if (!op) return;
    Store.updateWorkspace('bulletin', (draft) => {
      const target = draft.operations.find((o) => o.id === targetId);
      if (target) target.avgCt = avgRounded;
    });
    global.CyclePulse.App?.showToast(`Updated "${op.name}" Avg CT to ${avgRounded}s.`);
  }

  function render(ctx) {
    const bul = ctx.getModuleData('bulletin');
    const a = ctx.analytics.bulletin;
    const ro = ctx.isReadOnly;

    const setField = (id, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (document.activeElement !== el) el.value = String(val ?? '');
      el.disabled = ro;
    };

    setField('bul-style-input', bul.modelName);
    setField('bul-section-input', bul.sectionName);
    setField('bul-date-input', bul.date);
    setField('bul-rating-input', bul.ratingPct);
    setField('bul-allowance-input', bul.allowancePct);
    setField('bul-pieces-input', bul.piecesPerPair);

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('bul-meta-ops', `${a.totalOperations} ops`);
    setText('bul-meta-mp', `${a.totalManpower} operators`);
    setText('bul-meta-machines', `${a.totalMachines} machines`);
    setText('bul-sum-ct', `${a.totalCtOnePiece.toFixed(1)} s`);
    setText('bul-sum-pair-smv', `${a.totalPairSmv.toFixed(4)} min`);
    setText('bul-target-100', `${a.target100PairsHr.toFixed(2)} prs/hr`);
    setText('bul-target-80', `${a.target80PairsHr.toFixed(2)} prs/hr`);
    setText('bul-pitch-threshold', a.targetPitchSec > 0 ? `${a.targetPitchSec.toFixed(2)} s` : '—');

    // Show/hide Add Operation form & Stopwatch toggle in read-only mode
    const addFormWrap = document.getElementById('bul-add-op-card');
    if (addFormWrap) addFormWrap.classList.toggle('hidden', ro);
    const swToggleBtn = document.getElementById('btn-toggle-bul-sw');
    if (swToggleBtn) {
      swToggleBtn.classList.toggle('hidden', ro);
      swToggleBtn.setAttribute('aria-expanded', String(stopwatchOpen && !ro));
    }
    const swPanel = document.getElementById('bul-stopwatch-panel');
    if (swPanel) swPanel.classList.toggle('hidden', !stopwatchOpen || ro);

    const chipsWrap = document.getElementById('bul-machine-chips');
    if (chipsWrap) {
      chipsWrap.innerHTML = Object.entries(a.machineSummary)
        .map(
          ([k, count]) => `
            <span class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
              <span>${escapeHtml(k)}</span>
              <span class="font-mono-tabular font-bold text-slate-900">${count}</span>
            </span>
          `
        )
        .join('');
    }

    if (!ro) {
      const opSelect = document.getElementById('bul-sw-op-select');
      if (opSelect) {
        const opts = a.operations
          .map(
            (op) =>
              `<option value="${escapeHtml(op.id)}" ${bul.timeStudy.targetOpId === op.id ? 'selected' : ''}>${escapeHtml(op.no)}. ${escapeHtml(op.name)} (${op.avgCt.toFixed(1)}s)</option>`
          )
          .join('');
        opSelect.innerHTML =
          opts +
          `<option value="custom" ${bul.timeStudy.targetOpId === 'custom' ? 'selected' : ''}>+ New Operation from Study</option>`;
      }
      const customWrap = document.getElementById('bul-sw-custom-wrap');
      if (customWrap) customWrap.classList.toggle('hidden', bul.timeStudy.targetOpId !== 'custom');

      const tsStats = computeTimeStudyStats(bul.timeStudy.laps, bul.ratingPct, bul.allowancePct, bul.piecesPerPair);
      setText('bul-sw-avg', `${tsStats.avgObservedSec.toFixed(2)} s`);
      setText('bul-sw-bt', `${tsStats.basicTimeSec.toFixed(2)} s`);
      setText('bul-sw-smv', `${tsStats.pairSmvMin.toFixed(4)} min`);

      const sendBtn = document.getElementById('btn-bul-sw-send');
      if (sendBtn) sendBtn.disabled = tsStats.count === 0;

      const lapsList = document.getElementById('bul-sw-laps-list');
      if (lapsList) {
        lapsList.innerHTML =
          bul.timeStudy.laps.length === 0
            ? '<li class="text-xs text-slate-400 py-2">No laps recorded yet.</li>'
            : bul.timeStudy.laps
                .map(
                  (l, i) => `
                    <li class="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                      <span class="font-mono-tabular font-semibold text-slate-600">#${i + 1}</span>
                      <span class="truncate text-slate-700 flex-1">${escapeHtml(l.operation)}</span>
                      <span class="font-mono-tabular font-bold text-slate-900">${l.durationSec.toFixed(2)}s</span>
                      <button type="button" data-bul-del-lap="${escapeHtml(l.id)}" class="text-slate-400 hover:text-red-600" aria-label="Delete lap ${i + 1}">
                        <i data-lucide="x" class="h-3.5 w-3.5"></i>
                      </button>
                    </li>
                  `
                )
                .join('');
      }
    }

    const tbody = document.getElementById('bul-ops-tbody');
    if (!tbody) return;

    if (a.operations.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-10 text-center text-sm text-slate-500">
            <div class="font-semibold text-slate-700">No operations in this SMV Sheet yet.</div>
            <p class="mt-1 text-xs text-slate-400">Add your first operation above, open the Stopwatch, or load <strong>ST-100 Boots JS</strong> from History.</p>
            <div class="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" data-bul-empty-focus class="min-h-[44px] rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Create First Record</button>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = a.operations.filter((op) => {
      if (filterStatus === 'BOTTLENECK' && op.status.key !== 'BOTTLENECK') return false;
      if (!q) return true;
      return (
        op.name.toLowerCase().includes(q) ||
        op.machineType.toLowerCase().includes(q) ||
        String(op.no).toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-8 text-center text-sm text-slate-400">No operations match your current filter.</td>
        </tr>
      `;
      return;
    }

    const activeEl = document.activeElement;
    const activeRowKey = activeEl && tbody.contains(activeEl) ? activeEl.dataset.editKey : null;

    tbody.innerHTML = filtered
      .map((op) => {
        const isBn = op.status.key === 'BOTTLENECK';
        return `
          <tr class="${isBn ? 'bg-red-50/50' : ''}">
            <td data-label="No." class="font-mono-tabular font-semibold text-slate-600">${escapeHtml(op.no)}</td>
            <td data-label="Operation Name" class="min-w-[200px]">
              <input
                type="text"
                value="${escapeHtml(op.name)}"
                ${ro ? 'disabled' : ''}
                data-op-id="${escapeHtml(op.id)}"
                data-op-field="name"
                data-edit-key="name-${escapeHtml(op.id)}"
                aria-label="Operation name for ${escapeHtml(op.no)}"
                class="w-full rounded-md border border-transparent hover:border-slate-300 focus:border-blue-500 disabled:border-transparent bg-transparent px-2 py-1 text-sm font-medium text-slate-900"
              >
            </td>
            <td data-label="Machine Type" class="min-w-[170px]">
              <input
                type="text"
                value="${escapeHtml(op.machineType)}"
                ${ro ? 'disabled' : ''}
                data-op-id="${escapeHtml(op.id)}"
                data-op-field="machineType"
                data-edit-key="machine-${escapeHtml(op.id)}"
                aria-label="Machine type for ${escapeHtml(op.name)}"
                class="w-full rounded-md border border-transparent hover:border-slate-300 focus:border-blue-500 disabled:border-transparent bg-transparent px-2 py-1 text-xs text-slate-700"
              >
            </td>
            <td data-label="Manpower">
              <input
                type="number"
                min="0"
                step="1"
                value="${op.manpower}"
                ${ro ? 'disabled' : ''}
                data-op-id="${escapeHtml(op.id)}"
                data-op-field="manpower"
                data-edit-key="mp-${escapeHtml(op.id)}"
                aria-label="Manpower for ${escapeHtml(op.name)}"
                class="w-16 rounded-md border border-slate-200 bg-white disabled:bg-slate-50 px-2 py-1 text-right text-xs font-mono-tabular font-semibold text-slate-900"
              >
            </td>
            <td data-label="Avg CT (sec)">
              <input
                type="number"
                min="0"
                step="0.5"
                value="${op.avgCt}"
                ${ro ? 'disabled' : ''}
                data-op-id="${escapeHtml(op.id)}"
                data-op-field="avgCt"
                data-edit-key="ct-${escapeHtml(op.id)}"
                aria-label="Average Cycle Time for ${escapeHtml(op.name)}"
                class="w-20 rounded-md border ${isBn ? 'border-red-300 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900'} disabled:opacity-90 px-2 py-1 text-right text-xs font-mono-tabular font-bold"
              >
            </td>
            <td data-label="Pair SMV" class="font-mono-tabular text-xs font-semibold text-slate-700">
              ${op.pairSmv.toFixed(4)} m
            </td>
            <td data-label="Flag">
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide"
                style="background-color: ${op.status.badgeBg}; color: ${op.status.badgeText};"
              >${op.status.label}</span>
            </td>
            <td data-label="Actions" class="text-right whitespace-nowrap">
              ${
                ro
                  ? '<span class="text-[11px] text-slate-400">Read-only</span>'
                  : `<button type="button" data-bul-time-op="${escapeHtml(op.id)}" title="Time this operation" class="rounded-md p-1.5 text-blue-600 hover:bg-blue-50" aria-label="Time ${escapeHtml(op.name)}">
                      <i data-lucide="timer" class="h-3.5 w-3.5"></i>
                    </button>
                    <button type="button" data-bul-del-op="${escapeHtml(op.id)}" title="Delete operation" class="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete ${escapeHtml(op.name)}">
                      <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                    </button>`
              }
            </td>
          </tr>
        `;
      })
      .join('');

    if (activeRowKey) {
      tbody.querySelector(`[data-edit-key="${CSS.escape(activeRowKey)}"]`)?.focus({ preventScroll: true });
    }

    updateClockDisplays();
    syncStopwatchButtons();
  }

  function bindEvents() {
    document.getElementById('bul-style-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('bulletin', (d) => { d.modelName = e.target.value; });
    });
    document.getElementById('bul-section-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('bulletin', (d) => { d.sectionName = e.target.value; });
    });
    document.getElementById('bul-date-input')?.addEventListener('change', (e) => {
      Store.updateWorkspace('bulletin', (d) => { d.date = e.target.value; });
    });
    document.getElementById('bul-rating-input')?.addEventListener('input', (e) => {
      const val = safeNumber(e.target.value, 0, 1);
      if (val >= 1) Store.updateWorkspace('bulletin', (d) => { d.ratingPct = val; });
    });
    document.getElementById('bul-allowance-input')?.addEventListener('input', (e) => {
      const val = safeNumber(e.target.value, -1, 0);
      if (val >= 0) Store.updateWorkspace('bulletin', (d) => { d.allowancePct = val; });
    });
    document.getElementById('bul-pieces-input')?.addEventListener('input', (e) => {
      const val = Math.round(safeNumber(e.target.value, 0, 1));
      if (val >= 1) Store.updateWorkspace('bulletin', (d) => { d.piecesPerPair = val; });
    });

    // Quick Add Operation Form
    document.getElementById('bul-add-op-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameEl = document.getElementById('bul-new-op-name');
      const mcEl = document.getElementById('bul-new-op-machine');
      const mpEl = document.getElementById('bul-new-op-mp');
      const ctEl = document.getElementById('bul-new-op-ct');

      const name = nameEl?.value?.trim();
      if (!name) {
        nameEl?.focus();
        global.CyclePulse.App?.showToast('Enter an operation name.', 'warning');
        return;
      }
      const machineType = mcEl?.value?.trim() || 'Post Bed Single Needle';
      const manpower = Math.max(0, Math.round(safeNumber(mpEl?.value, 1, 0)));
      const avgCt = safeNumber(ctEl?.value, 10, 0);

      Store.updateWorkspace('bulletin', (d) => {
        d.operations.push({
          id: Store.generateId('op'),
          no: String(d.operations.length + 1),
          name,
          machineType,
          manpower,
          avgCt
        });
      });

      if (nameEl) nameEl.value = '';
      if (ctEl) ctEl.value = '';
      nameEl?.focus();
      global.CyclePulse.App?.showToast(`Added "${name}".`);
    });

    document.getElementById('bul-search-input')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      render(Store.getViewContext());
      if (global.lucide) global.lucide.createIcons();
    });

    document.getElementById('bul-filter-btn')?.addEventListener('click', (e) => {
      filterStatus = filterStatus === 'ALL' ? 'BOTTLENECK' : 'ALL';
      e.currentTarget.textContent = filterStatus === 'BOTTLENECK' ? 'Showing Bottlenecks (Reset)' : 'Bottlenecks Only';
      e.currentTarget.classList.toggle('bg-red-50', filterStatus === 'BOTTLENECK');
      e.currentTarget.classList.toggle('text-red-700', filterStatus === 'BOTTLENECK');
      e.currentTarget.classList.toggle('border-red-300', filterStatus === 'BOTTLENECK');
      render(Store.getViewContext());
      if (global.lucide) global.lucide.createIcons();
    });

    document.getElementById('btn-toggle-bul-sw')?.addEventListener('click', () => {
      stopwatchOpen = !stopwatchOpen;
      render(Store.getViewContext());
    });

    const tbody = document.getElementById('bul-ops-tbody');
    tbody?.addEventListener('input', (e) => {
      const el = e.target;
      const opId = el.dataset.opId;
      const field = el.dataset.opField;
      if (!opId || !field) return;

      Store.updateWorkspace('bulletin', (draft) => {
        const op = draft.operations.find((o) => o.id === opId);
        if (!op) return;
        if (field === 'name') op.name = el.value;
        else if (field === 'machineType') op.machineType = el.value;
        else if (field === 'manpower') op.manpower = Math.max(0, Math.round(safeNumber(el.value, op.manpower, 0)));
        else if (field === 'avgCt') op.avgCt = safeNumber(el.value, op.avgCt, 0);
      });
    });

    tbody?.addEventListener('click', (e) => {
      if (e.target.closest('[data-bul-empty-focus]')) {
        document.getElementById('bul-new-op-name')?.focus();
        return;
      }
      const delBtn = e.target.closest('[data-bul-del-op]');
      if (delBtn) {
        const id = delBtn.dataset.bulDelOp;
        Store.updateWorkspace('bulletin', (d) => {
          d.operations = d.operations.filter((o) => o.id !== id);
        });
        global.CyclePulse.App?.showToast('Operation removed.');
        return;
      }

      const timeBtn = e.target.closest('[data-bul-time-op]');
      if (timeBtn) {
        const id = timeBtn.dataset.bulTimeOp;
        stopwatchOpen = true;
        Store.updateWorkspace('bulletin', (d) => {
          d.timeStudy.targetOpId = id;
        });
      }
    });

    document.getElementById('btn-bul-sw-toggle')?.addEventListener('click', toggleStopwatch);
    document.getElementById('btn-bul-sw-lap')?.addEventListener('click', recordLap);
    document.getElementById('btn-bul-sw-reset')?.addEventListener('click', () => resetStopwatch(false));
    document.getElementById('btn-bul-sw-clear')?.addEventListener('click', () => resetStopwatch(true));
    document.getElementById('btn-bul-sw-send')?.addEventListener('click', sendStopwatchAvgToOp);

    document.getElementById('bul-sw-op-select')?.addEventListener('change', (e) => {
      Store.updateWorkspace('bulletin', (d) => { d.timeStudy.targetOpId = e.target.value; });
    });
    document.getElementById('bul-sw-custom-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('bulletin', (d) => { d.timeStudy.customOperationName = e.target.value; });
    });
    document.getElementById('bul-sw-laps-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bul-del-lap]');
      if (!btn) return;
      const lapId = btn.dataset.bulDelLap;
      Store.updateWorkspace('bulletin', (d) => {
        d.timeStudy.laps = d.timeStudy.laps.filter((l) => l.id !== lapId);
      });
    });
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Bulletin = { init, render };
})(window);
