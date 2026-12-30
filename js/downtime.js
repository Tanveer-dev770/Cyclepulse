/**
 * CyclePulse Module 4: Downtime & Pair Loss Tracker
 * Supports new user logs (Date, Start–End Time, Machine Stopped, Idle Operators, Reason, Dept)
 * using live style SMV, plus read-only inspection of archived ST-100 Boots JS downtime logs.
 */
(function (global) {
  'use strict';

  const { Constants, Store, IEMath } = global.CyclePulse;
  const { DOWNTIME_RESPONSIBLE_DEPTS } = Constants;
  const { escapeHtml, safeNumber, computeDurationMinutesFromTimes } = IEMath;

  function render(ctx) {
    const dt = ctx.getModuleData('downtime');
    const a = ctx.analytics.downtime;
    const ro = ctx.isReadOnly;

    const deptSelect = document.getElementById('dt-dept-select');
    if (deptSelect && deptSelect.options.length === 0) {
      deptSelect.innerHTML = DOWNTIME_RESPONSIBLE_DEPTS.map(
        (d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`
      ).join('');
    }

    const setField = (id, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (document.activeElement !== el) el.value = String(val ?? '');
      el.disabled = ro;
    };

    setField('dt-model-input', dt.modelName);
    setField('dt-date-input', dt.date);
    setField('dt-target-eff-input', dt.targetEfficiencyPct);
    setField('dt-smv-source-select', dt.smvSource || 'bulletin');
    setField('dt-custom-smv-input', dt.customPairSmv);

    const customSmvWrap = document.getElementById('dt-custom-smv-wrap');
    if (customSmvWrap) customSmvWrap.classList.toggle('hidden', (dt.smvSource || 'bulletin') !== 'custom');

    const formPanel = document.getElementById('dt-form-column');
    if (formPanel) formPanel.classList.toggle('hidden', ro);

    const tableCol = document.getElementById('dt-table-column');
    if (tableCol) {
      tableCol.classList.toggle('lg:col-span-8', !ro);
      tableCol.classList.toggle('lg:col-span-12', ro);
    }

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('dt-meta-date', a.date || '—');
    setText('dt-meta-smv', `${a.pairSmv.toFixed(4)} min`);
    setText('dt-meta-eff', `${a.targetEfficiencyPct}%`);
    setText('dt-total-man-min', `${a.totalManMinutesLost.toLocaleString()} min`);
    setText('dt-total-loss-100', `${a.totalPairLoss100.toFixed(2)} pairs`);
    setText('dt-total-loss-80', `${a.totalPairLossTarget.toFixed(2)} pairs`);

    const tbody = document.getElementById('dt-logs-tbody');
    if (!tbody) return;

    if (a.events.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="py-10 text-center text-sm text-slate-500">
            <div class="font-semibold text-slate-700">No downtime events logged yet.</div>
            <p class="mt-1 text-xs text-slate-400">Add a downtime event on the left, or load <strong>ST-100 Boots JS (2026-12-13)</strong> from History.</p>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = a.events
      .map(
        (ev, idx) => `
          <tr>
            <td data-label="Date / Time" class="font-mono-tabular text-xs font-semibold text-slate-800 whitespace-nowrap">
              ${escapeHtml(ev.timeRange)}
              <span class="block text-[10px] font-normal text-slate-500">${ev.date ? escapeHtml(ev.date) + ' · ' : ''}${ev.durationMinutes} min</span>
            </td>
            <td data-label="Machines Stopped" class="text-xs text-slate-700">
              <span class="font-mono-tabular font-bold text-slate-900">${ev.machinesStopped}</span>
              ${ev.machineDetail && ev.machineDetail !== 'None' ? `<span class="text-slate-500"> (${escapeHtml(ev.machineDetail)})</span>` : ''}
            </td>
            <td data-label="Idle Operators" class="font-mono-tabular font-semibold text-slate-900">${ev.idleOperators}</td>
            <td data-label="Man-Minutes" class="font-mono-tabular font-bold text-amber-700">${ev.manMinutesLost.toLocaleString()}</td>
            <td data-label="Pair Loss (100%)" class="font-mono-tabular font-semibold text-slate-800">${ev.pairLoss100.toFixed(2)}</td>
            <td data-label="Pair Loss (${a.targetEfficiencyPct}%)" class="font-mono-tabular font-bold text-red-700">${ev.pairLossTarget.toFixed(2)}</td>
            <td data-label="Reason" class="text-xs text-slate-700 max-w-[220px]">${escapeHtml(ev.reason)}</td>
            <td data-label="Responsible Dept">
              <span class="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                ${escapeHtml(ev.responsibleDept)}
              </span>
            </td>
            <td data-label="Action" class="text-right">
              ${
                ro
                  ? '<span class="text-[11px] text-slate-400">Read-only</span>'
                  : `<button type="button" data-delete-downtime="${escapeHtml(ev.id)}" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors" aria-label="Delete event ${idx + 1}">
                      <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                      Delete
                    </button>`
              }
            </td>
          </tr>
        `
      )
      .join('');
  }

  function syncDurationFromTimeInputs() {
    const startVal = document.getElementById('dt-start-time-input')?.value;
    const endVal = document.getElementById('dt-end-time-input')?.value;
    const durEl = document.getElementById('dt-duration-input');
    if (startVal && endVal && durEl) {
      const mins = computeDurationMinutesFromTimes(startVal, endVal);
      if (mins > 0) durEl.value = String(mins);
    }
  }

  function bindEvents() {
    const form = document.getElementById('dt-log-form');
    const errorEl = document.getElementById('dt-form-error');

    document.getElementById('dt-model-input')?.addEventListener('input', (e) => {
      Store.updateWorkspace('downtime', (d) => { d.modelName = e.target.value; });
    });
    document.getElementById('dt-date-input')?.addEventListener('change', (e) => {
      Store.updateWorkspace('downtime', (d) => { d.date = e.target.value; });
    });
    document.getElementById('dt-target-eff-input')?.addEventListener('input', (e) => {
      const val = safeNumber(e.target.value, 0, 1);
      if (val >= 1) Store.updateWorkspace('downtime', (d) => { d.targetEfficiencyPct = val; });
    });
    document.getElementById('dt-smv-source-select')?.addEventListener('change', (e) => {
      Store.updateWorkspace('downtime', (d) => { d.smvSource = e.target.value; });
    });
    document.getElementById('dt-custom-smv-input')?.addEventListener('input', (e) => {
      const val = safeNumber(e.target.value, 0, 0.01);
      if (val > 0) Store.updateWorkspace('downtime', (d) => { d.customPairSmv = val; });
    });

    document.getElementById('dt-start-time-input')?.addEventListener('change', syncDurationFromTimeInputs);
    document.getElementById('dt-end-time-input')?.addEventListener('change', syncDurationFromTimeInputs);

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (errorEl) {
        errorEl.textContent = '';
        errorEl.classList.add('hidden');
      }

      const eventDate = document.getElementById('dt-event-date-input')?.value || Store.getViewContext().getModuleData('downtime').date;
      const startT = document.getElementById('dt-start-time-input')?.value || '';
      const endT = document.getElementById('dt-end-time-input')?.value || '';
      const timeRange = startT && endT ? `${startT}–${endT}` : 'Shift Event';
      const durationMinutes = safeNumber(document.getElementById('dt-duration-input')?.value, 0, 0);
      const machinesStopped = Math.max(0, Math.round(safeNumber(document.getElementById('dt-machines-input')?.value, 0, 0)));
      const machineDetail = document.getElementById('dt-machine-detail-input')?.value?.trim() || 'None';
      const idleOperators = Math.max(0, Math.round(safeNumber(document.getElementById('dt-idle-ops-input')?.value, 0, 0)));
      const reason = document.getElementById('dt-reason-input')?.value?.trim() || '';
      const responsibleDept = document.getElementById('dt-dept-select')?.value || 'Maintenance';

      if (durationMinutes <= 0 || idleOperators <= 0 || !reason) {
        if (errorEl) {
          errorEl.textContent = 'Provide Start–End Time or Duration (>0 min), Idle Operators (>0), and Reason.';
          errorEl.classList.remove('hidden');
        }
        return;
      }

      Store.updateWorkspace('downtime', (draft) => {
        draft.events.push({
          id: Store.generateId('dt'),
          date: eventDate,
          timeRange,
          durationMinutes,
          machinesStopped,
          machineDetail,
          idleOperators,
          reason,
          responsibleDept
        });
      });

      form.reset();
      global.CyclePulse.App?.showToast('Downtime event logged & pair loss calculated.');
    });

    document.getElementById('dt-logs-tbody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-downtime]');
      if (!btn) return;
      const id = btn.dataset.deleteDowntime;
      Store.updateWorkspace('downtime', (d) => {
        d.events = d.events.filter((ev) => ev.id !== id);
      });
      global.CyclePulse.App?.showToast('Downtime event removed.');
    });
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Downtime = { init, render };
})(window);
