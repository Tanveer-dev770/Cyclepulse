/**
 * CyclePulse Export & Data Controls
 * Supports CSV, JSON, and PNG export for both active user workspaces AND selected History records.
 */
(function (global) {
  'use strict';

  const { Constants, Store, IEMath, Canvas } = global.CyclePulse;
  const { MODULE_META } = Constants;

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(value) {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function getDateStamp() {
    return new Date().toISOString().slice(0, 10);
  }

  function appendModuleRows(rows, modKey, data, analyticsObj) {
    if (modKey === 'bulletin') {
      const a = analyticsObj.bulletin;
      rows.push(['SMV & OPERATION BULLETIN — ' + data.modelName + ' (' + data.sectionName + ')']);
      rows.push(['Date', data.date, 'Rating (%)', a.ratingPct, 'Allowance (%)', a.allowancePct, 'Pieces/Pair', a.piecesPerPair]);
      rows.push(['Total Ops', a.totalOperations, 'Total MP', a.totalManpower, 'Total 1-pc CT (s)', a.totalCtOnePiece.toFixed(1), 'Total Pair SMV (min)', a.totalPairSmv.toFixed(4)]);
      rows.push(['Target @100% (prs/hr)', a.target100PairsHr.toFixed(2), 'Target @80% (prs/hr)', a.target80PairsHr.toFixed(2)]);
      rows.push(['No.', 'Operation Name', 'Machine Type', 'Manpower', 'Avg CT (sec)', 'Basic Time (sec)', 'Pair SMV (min)', 'Flag']);
      for (const op of a.operations) {
        rows.push([op.no, op.name, op.machineType, op.manpower, op.avgCt.toFixed(1), op.basicTimeSec.toFixed(2), op.pairSmv.toFixed(4), op.status.label]);
      }
      rows.push([]);
    } else if (modKey === 'harmonic') {
      const a = analyticsObj.harmonic;
      rows.push(['LINE BALANCING (HARMONIC AVERAGE) — ' + a.modelName]);
      rows.push(['Control Limit', '±' + a.controlLimitPct + '%', 'Harmonic Sum (s)', a.totalHarmonicAvg.toFixed(2), 'Operators', a.totalOperators, 'BPT (s)', a.bpt.toFixed(2), 'LBR (%)', a.lbr.toFixed(2)]);
      rows.push(['No.', 'Process', 'Observations (sec)', 'Avg CT (sec)', 'Harmonic Avg (sec)', 'Operators', 'Graph Time (sec)', 'Flag']);
      for (const p of a.processes) {
        rows.push([p.no, p.name, p.observations.join('; '), p.avgCt.toFixed(2), p.harmonicAvg.toFixed(2), p.operators, p.graphTime.toFixed(2), p.isBottleneck ? 'BOTTLENECK' : '']);
      }
      rows.push([]);
    } else if (modKey === 'layout') {
      const a = analyticsObj.layout;
      rows.push(['FACTORY LAYOUT & LINE BALANCING — ' + a.lineName]);
      rows.push(['Target Pitch (s)', a.targetPitchSec, 'Capacity 100% (prs/hr)', a.capacity100Hr.toFixed(1), 'Target 80% (prs/hr)', a.target80Hr.toFixed(1), 'Total MP', a.totalManpower, 'Line Eff (%)', a.lineEfficiency.toFixed(1)]);
      rows.push(['No.', 'Phase', 'Station Name', 'CT (sec)', 'Manpower', 'Effective CT/Op (sec)', 'Off-line', 'Flag']);
      for (const st of a.stations) {
        rows.push([st.no, st.phaseInfo.name, st.name, st.normalizedCt.toFixed(1), st.manpower, st.effectiveCt.toFixed(2), st.offLine ? 'Yes' : 'No', st.status.label]);
      }
      rows.push([]);
    } else if (modKey === 'downtime') {
      const a = analyticsObj.downtime;
      rows.push(['DOWNTIME & PAIR LOSS TRACKER — ' + a.modelName]);
      rows.push(['Date', a.date, 'Pair SMV (min)', a.pairSmv.toFixed(4), 'Total Man-Min Lost', a.totalManMinutesLost, 'Pair Loss 100%', a.totalPairLoss100.toFixed(2), 'Pair Loss ' + a.targetEfficiencyPct + '%', a.totalPairLossTarget.toFixed(2)]);
      rows.push(['Date', 'Time', 'Duration (min)', 'Machines Stopped', 'Machine Detail', 'Idle Operators', 'Man-Minutes Lost', 'Pair Loss 100%', 'Pair Loss ' + a.targetEfficiencyPct + '%', 'Reason', 'Responsible Dept']);
      for (const ev of a.events) {
        rows.push([ev.date, ev.timeRange, ev.durationMinutes, ev.machinesStopped, ev.machineDetail, ev.idleOperators, ev.manMinutesLost, ev.pairLoss100.toFixed(2), ev.pairLossTarget.toFixed(2), ev.reason, ev.responsibleDept]);
      }
      rows.push([]);
    } else if (modKey === 'vsm') {
      const a = analyticsObj.vsm;
      rows.push(['VALUE STREAM MAPPING (VSM) — ' + a.modelName]);
      rows.push(['Total Lead Time (sec)', a.totalLeadTimeSec.toFixed(1), 'Organisation Efficiency (%)', a.orgEfficiencyPct.toFixed(2)]);
      rows.push(['Symbol', 'Category', 'Duration (sec)', 'Share (%)']);
      for (const cat of a.categories) {
        rows.push([cat.symbol, cat.label, cat.seconds.toFixed(1), cat.percentage.toFixed(2) + '%']);
      }
      rows.push([]);
    }
  }

  /**
   * Exports either a specific History record, a specific module, OR all active user workspaces to CSV.
   */
  function exportCsv(moduleKeyOverride = null, historyIdOverride = null) {
    const ctx = Store.getViewContext();
    const rows = [];
    rows.push(['CyclePulse — Footwear Industrial Engineering Report']);
    rows.push(['Generated At', new Date().toISOString()]);

    if (historyIdOverride) {
      const rec = ctx.historyRecords.find((r) => r.id === historyIdOverride);
      if (!rec) return;
      const bulData = ctx.getModuleData('bulletin');
      const recAnalytics = {
        [rec.module]: IEMath.computeSingleModuleAnalytics(rec.module, rec.data, bulData)
      };
      rows.push(['Record Type', 'Archived History Record', 'Title', rec.title]);
      rows.push([]);
      appendModuleRows(rows, rec.module, rec.data, recAnalytics);
      const csvContent = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
      triggerDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), `cyclepulse-history-${rec.id}.csv`);
      global.CyclePulse.App?.showToast('History CSV downloaded.');
      return;
    }

    if (ctx.isReadOnly && ctx.viewingRecord) {
      rows.push(['Record Type', 'Archived History Record (Read-Only)', 'Title', ctx.viewingRecord.title]);
      rows.push([]);
      appendModuleRows(rows, ctx.viewingRecord.module, ctx.viewingRecord.data, ctx.analytics);
    } else if (moduleKeyOverride) {
      rows.push(['Record Type', 'Module CSV Export', 'Module', MODULE_META[moduleKeyOverride]?.label || moduleKeyOverride]);
      rows.push([]);
      appendModuleRows(rows, moduleKeyOverride, ctx.getModuleData(moduleKeyOverride), ctx.analytics);
    } else {
      rows.push(['Record Type', 'Active User Workspace']);
      rows.push([]);
      for (const modKey of ['bulletin', 'harmonic', 'layout', 'downtime', 'vsm']) {
        appendModuleRows(rows, modKey, ctx.getModuleData(modKey), ctx.analytics);
      }
    }

    const csvContent = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const suffix = ctx.isReadOnly && ctx.viewingRecord ? ctx.viewingRecord.id : moduleKeyOverride || getDateStamp();
    triggerDownload(blob, `cyclepulse-report-${suffix}.csv`);
    global.CyclePulse.App?.showToast('CSV report downloaded.');
  }

  /**
   * Exports either the selected History record OR user's active workspaces as JSON.
   */
  function exportJson() {
    const ctx = Store.getViewContext();
    let payload;
    let name;
    if (ctx.isReadOnly && ctx.viewingRecord) {
      payload = ctx.viewingRecord;
      name = `cyclepulse-history-${ctx.viewingRecord.id}.json`;
    } else {
      payload = ctx.userState;
      name = `cyclepulse-user-records-${getDateStamp()}.json`;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    triggerDownload(blob, name);
    global.CyclePulse.App?.showToast('JSON data exported.');
  }

  function importJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        Store.importUserWorkspaces(parsed);
        Canvas.resetView();
        global.CyclePulse.App?.showToast('Imported JSON into active user workspace.');
      } catch (_err) {
        global.CyclePulse.App?.showToast('Invalid CyclePulse JSON file.', 'warning');
      }
    };
    reader.readAsText(file);
  }

  function exportLayoutPng() {
    const ctx = Store.getViewContext();
    const layout = ctx.getModuleData('layout');
    const layoutAnalytics = ctx.analytics.layout;

    const padding = 60;
    const cardW = Canvas.CARD_WIDTH;
    const cardH = Canvas.DEFAULT_CARD_HEIGHT;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const st of layoutAnalytics.stations) {
      minX = Math.min(minX, st.x);
      minY = Math.min(minY, st.y);
      maxX = Math.max(maxX, st.x + cardW);
      maxY = Math.max(maxY, st.y + cardH);
    }
    if (!Number.isFinite(minX)) {
      minX = 0; minY = 0; maxX = 900; maxY = 500;
    }

    const width = Math.max(900, maxX - minX + padding * 2);
    const height = Math.max(540, maxY - minY + padding * 2 + 64);
    const offsetX = padding - minX;
    const offsetY = padding + 52 - minY;

    const canvas = document.createElement('canvas');
    const scale = 1.5;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const c2d = canvas.getContext('2d');
    c2d.scale(scale, scale);

    c2d.fillStyle = '#F8FAFC';
    c2d.fillRect(0, 0, width, height);

    c2d.fillStyle = '#0F172A';
    c2d.fillRect(0, 0, width, 46);
    c2d.fillStyle = '#FFFFFF';
    c2d.font = '700 15px Inter, sans-serif';
    c2d.fillText(`CyclePulse — ${layoutAnalytics.lineName} (${layoutAnalytics.totalStations} Stations)`, 20, 29);

    const stationMap = new Map(layoutAnalytics.stations.map((st) => [st.id, st]));

    for (const edge of layout.connections) {
      const from = stationMap.get(edge.fromStationId);
      const to = stationMap.get(edge.toStationId);
      if (!from || !to) continue;

      const fx = from.x + offsetX, fy = from.y + offsetY;
      const tx = to.x + offsetX, ty = to.y + offsetY;
      const c1x = fx + cardW / 2, c1y = fy + cardH / 2;
      const c2x = tx + cardW / 2, c2y = ty + cardH / 2;
      const dx = c2x - c1x, dy = c2y - c1y;

      let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
      if (Math.abs(dy) < 90 && Math.abs(dx) > 40) {
        x1 = dx >= 0 ? fx + cardW : fx; y1 = c1y; x2 = dx >= 0 ? tx : tx + cardW; y2 = c2y;
        const off = Math.max(32, Math.abs(x2 - x1) * 0.45);
        const dir = x2 >= x1 ? 1 : -1;
        cx1 = x1 + off * dir; cy1 = y1; cx2 = x2 - off * dir; cy2 = y2;
      } else {
        x1 = c1x; y1 = dy >= 0 ? fy + cardH : fy; x2 = c2x; y2 = dy >= 0 ? ty : ty + cardH;
        const off = Math.max(48, Math.abs(y2 - y1) * 0.45);
        const dir = y2 >= y1 ? 1 : -1;
        cx1 = x1; cy1 = y1 + off * dir; cx2 = x2; cy2 = y2 - off * dir;
      }

      c2d.strokeStyle = '#2563EB';
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.moveTo(x1, y1);
      c2d.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);
      c2d.stroke();
    }

    for (const st of layoutAnalytics.stations) {
      const x = st.x + offsetX, y = st.y + offsetY;
      c2d.fillStyle = '#FFFFFF';
      c2d.strokeStyle = st.status.accent;
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(x, y, cardW, cardH, 12);
      c2d.fill();
      c2d.stroke();

      c2d.fillStyle = '#0F172A';
      c2d.font = '700 12px Inter, sans-serif';
      c2d.fillText(`#${st.no} ${st.name.slice(0, 24)}`, x + 12, y + 26);

      c2d.fillStyle = st.status.badgeBg;
      c2d.beginPath();
      c2d.roundRect(x + 12, y + 36, 78, 18, 9);
      c2d.fill();
      c2d.fillStyle = st.status.badgeText;
      c2d.font = '700 9px Inter, sans-serif';
      c2d.fillText(st.status.label, x + 20, y + 48);

      c2d.fillStyle = '#0F172A';
      c2d.font = '700 14px "JetBrains Mono", monospace';
      c2d.fillText(`CT: ${st.normalizedCt.toFixed(1)}s`, x + 12, y + 86);
      c2d.fillStyle = '#1D4ED8';
      c2d.fillText(`Eff: ${st.effectiveCt.toFixed(2)}s`, x + 120, y + 86);

      c2d.fillStyle = '#64748B';
      c2d.font = '600 11px "JetBrains Mono", monospace';
      c2d.fillText(`${st.manpower} MP · Phase ${st.phase}`, x + 12, y + 126);
    }

    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(blob, `cyclepulse-layout-${getDateStamp()}.png`);
        global.CyclePulse.App?.showToast('Factory layout PNG downloaded.');
      }
    }, 'image/png');
  }

  function bindEvents() {
    document.getElementById('btn-export-csv')?.addEventListener('click', () => exportCsv());
    document.getElementById('btn-export-json')?.addEventListener('click', exportJson);
    document.getElementById('btn-export-png')?.addEventListener('click', exportLayoutPng);

    document.body.addEventListener('click', (e) => {
      const modCsv = e.target.closest('[data-export-csv-module]');
      if (modCsv) {
        exportCsv(modCsv.dataset.exportCsvModule, null);
        return;
      }
      if (e.target.closest('[data-export-csv-active]')) {
        exportCsv(null, null);
        return;
      }
      const histCsv = e.target.closest('[data-history-csv]');
      if (histCsv) {
        exportCsv(null, histCsv.dataset.historyCsv);
      }
    });

    const fileInput = document.getElementById('input-import-json');
    document.getElementById('btn-import-json')?.addEventListener('click', () => {
      fileInput?.click();
    });
    fileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) importJsonFile(file);
      e.target.value = '';
    });
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Export = { init, exportCsv, exportJson, exportLayoutPng };
})(window);
