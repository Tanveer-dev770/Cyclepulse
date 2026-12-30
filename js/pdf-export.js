/**
 * CyclePulse Client-Side Vector PDF Report Generator
 * Uses jsPDF + jsPDF-AutoTable with high-DPI Canvas/SVG visual embedding.
 */
(function (global) {
  'use strict';

  const { Constants, Auth, Store, IEMath, Canvas } = global.CyclePulse;
  const { MODULE_META, PHASE_PALETTE } = Constants;
  const { computeSingleModuleAnalytics } = IEMath;

  const COLORS = {
    navy: [15, 23, 42],        // #0F172A
    blue: [37, 99, 235],       // #2563EB
    slate50: [248, 250, 252],  // #F8FAFC
    slate200: [226, 232, 240], // #E2E8F0
    slate500: [100, 116, 139], // #64748B
    slate700: [51, 65, 85],    // #334155
    redTint: [254, 226, 226],  // #FEE2E2
    redText: [239, 68, 68],    // #EF4444
    redDark: [153, 27, 27],    // #991B1B
    greenDark: [6, 95, 70],    // #065F46
    amberDark: [146, 64, 14]   // #92400E
  };

  function sanitizeFilenamePart(str) {
    return String(str || 'Report')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'Report';
  }

  /**
   * Renders the CyclePulse logo onto an offscreen canvas for crisp PDF header embedding.
   */
  function getBrandLogoDataUrl() {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    // Rounded white card background
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(2, 2, size - 4, size - 4, 20);
    ctx.fill();
    ctx.stroke();

    // Circular Deep Slate Navy "C"
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(48, 48, 26, 0.22 * Math.PI, 1.78 * Math.PI, false);
    ctx.stroke();

    // Electric Blue ECG pulse line horizontally through center
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(12, 48);
    ctx.lineTo(32, 48);
    ctx.lineTo(39, 30);
    ctx.lineTo(48, 66);
    ctx.lineTo(57, 36);
    ctx.lineTo(63, 48);
    ctx.lineTo(84, 48);
    ctx.stroke();

    return c.toDataURL('image/png');
  }

  /**
   * Renders the Harmonic Average BPT Bar Chart to a high-DPI PNG data URL.
   */
  function renderHarmonicChartDataUrl(analytics) {
    const procs = analytics.processes || [];
    const width = 1100;
    const height = 400;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    if (procs.length === 0) return null;

    const margin = { top: 36, right: 32, bottom: 70, left: 66 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    const maxVal = Math.max(analytics.ucl * 1.2, analytics.maxGraphTime * 1.15, 10);
    const yScale = (v) => margin.top + plotH - (v / maxVal) * plotH;

    // Grid lines
    ctx.font = '500 12px monospace';
    for (let i = 0; i <= 5; i++) {
      const val = (maxVal / 5) * i;
      const y = yScale(val);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(margin.left, y);
      ctx.lineTo(width - margin.right, y);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.fillText(`${val.toFixed(0)}s`, margin.left - 10, y + 4);
    }

    // ±Control Limit band
    const yUcl = yScale(analytics.ucl);
    const yLcl = yScale(analytics.lcl);
    const yBpt = yScale(analytics.bpt);

    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fillRect(margin.left, yUcl, plotW, Math.max(2, yLcl - yUcl));

    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.5;
    [yUcl, yLcl].forEach((ly) => {
      ctx.beginPath();
      ctx.moveTo(margin.left, ly);
      ctx.lineTo(width - margin.right, ly);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Bars
    const step = plotW / procs.length;
    const barW = Math.min(54, step * 0.6);

    procs.forEach((p, idx) => {
      const cx = margin.left + idx * step + step / 2;
      const bx = cx - barW / 2;
      const by = yScale(p.graphTime);
      const bh = Math.max(2, margin.top + plotH - by);

      let fill = '#2563EB';
      if (p.isBottleneck) fill = '#EF4444';
      else if (p.graphTime >= analytics.lcl && p.graphTime <= analytics.ucl) fill = '#10B981';
      else if (p.graphTime < analytics.lcl) fill = '#F59E0B';
      else fill = '#F97316';

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, bh, 5);
      ctx.fill();

      ctx.fillStyle = p.isBottleneck ? '#DC2626' : '#0F172A';
      ctx.font = '700 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${p.graphTime.toFixed(2)}s`, cx, by - 7);

      ctx.fillStyle = '#334155';
      ctx.font = '700 12px sans-serif';
      ctx.fillText(`#${p.no}`, cx, margin.top + plotH + 20);
      ctx.fillStyle = '#64748B';
      ctx.font = '500 11px monospace';
      ctx.fillText(`${p.operators} op`, cx, margin.top + plotH + 38);
    });

    // BPT line
    ctx.setLineDash([8, 5]);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(margin.left, yBpt);
    ctx.lineTo(width - margin.right, yBpt);
    ctx.stroke();
    ctx.setLineDash([]);

    // Badges
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(margin.left + 8, Math.max(6, yBpt - 24), 130, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`BPT: ${analytics.bpt.toFixed(2)}s`, margin.left + 73, Math.max(20, yBpt - 10));

    return canvas.toDataURL('image/png');
  }

  /**
   * Renders the Factory Layout Canvas (including phase banners, cards, and flow arrows) to PNG data URL.
   */
  function renderFactoryLayoutDataUrl(layout, layoutAnalytics) {
    const cardW = Canvas.CARD_WIDTH || 240;
    const cardH = Canvas.DEFAULT_CARD_HEIGHT || 166;
    const padding = 64;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const st of layoutAnalytics.stations) {
      minX = Math.min(minX, st.x);
      minY = Math.min(minY, st.y);
      maxX = Math.max(maxX, st.x + cardW);
      maxY = Math.max(maxY, st.y + cardH);
    }

    if (!Number.isFinite(minX)) {
      minX = 0; minY = 0; maxX = 900; maxY = 420;
    }

    const width = Math.max(960, maxX - minX + padding * 2);
    const height = Math.max(460, maxY - minY + padding * 2 + 40);
    const offsetX = padding - minX;
    const offsetY = padding + 24 - minY;

    const canvas = document.createElement('canvas');
    const scale = 1.5;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Dotted grid background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#CBD5E1';
    for (let gx = 12; gx < width; gx += 24) {
      for (let gy = 12; gy < height; gy += 24) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Phase banners
    layoutAnalytics.phases.forEach((ph, idx) => {
      const list = layoutAnalytics.stations.filter((s) => s.phase === ph.id);
      if (list.length === 0) return;
      const pMinY = Math.min(...list.map((s) => s.y)) + offsetY;
      const styled = { ...PHASE_PALETTE[idx % PHASE_PALETTE.length], ...ph };
      ctx.fillStyle = styled.bgTint;
      ctx.strokeStyle = styled.borderTint;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(40, Math.max(8, pMinY - 34), 380, 24, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = styled.textColor;
      ctx.font = '700 11px sans-serif';
      ctx.fillText(`${styled.name} (${list.length} stations)`, 52, Math.max(24, pMinY - 18));
    });

    const stationMap = new Map(layoutAnalytics.stations.map((st) => [st.id, st]));

    // Directional flow arrows
    for (const edge of layout.connections || []) {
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

      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);
      ctx.stroke();

      const angle = Math.atan2(y2 - cy2, x2 - cx2);
      ctx.fillStyle = '#2563EB';
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 9 * Math.cos(angle - Math.PI / 6), y2 - 9 * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - 9 * Math.cos(angle + Math.PI / 6), y2 - 9 * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }

    // Station cards
    for (const st of layoutAnalytics.stations) {
      const x = st.x + offsetX, y = st.y + offsetY;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = st.status.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = st.status.accent;
      ctx.fillRect(x + 2, y + 1, cardW - 4, 4);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 12px sans-serif';
      ctx.fillText(`#${st.no} ${st.name.slice(0, 23)}`, x + 12, y + 26);

      ctx.fillStyle = st.status.badgeBg;
      ctx.beginPath();
      ctx.roundRect(x + 12, y + 36, 82, 18, 9);
      ctx.fill();
      ctx.fillStyle = st.status.badgeText;
      ctx.font = '700 9px sans-serif';
      ctx.fillText(st.status.label, x + 20, y + 48);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 14px monospace';
      ctx.fillText(`CT: ${st.normalizedCt.toFixed(1)}s`, x + 12, y + 86);
      ctx.fillStyle = '#1D4ED8';
      ctx.fillText(`Eff: ${st.effectiveCt.toFixed(2)}s`, x + 122, y + 86);

      ctx.fillStyle = '#64748B';
      ctx.font = '600 11px monospace';
      ctx.fillText(`${st.manpower} MP · Ph ${st.phase}`, x + 12, y + 128);
    }

    return canvas.toDataURL('image/png');
  }

  /**
   * Renders VSM Stacked Bar + Breakdown Visual to PNG data URL.
   */
  function renderVsmChartDataUrl(analytics) {
    const width = 960;
    const height = 220;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const padX = 24;
    const barY = 38;
    const barW = width - padX * 2;
    const barH = 46;

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 14px sans-serif';
    ctx.fillText(`Value Stream Lead Time Composition (Total: ${analytics.totalLeadTimeSec.toFixed(1)} sec)`, padX, 24);

    // Stacked bar
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.roundRect(padX, barY, barW, barH, 8);
    ctx.fill();

    let curX = padX;
    for (const cat of analytics.categories) {
      const segW = analytics.totalLeadTimeSec > 0 ? (cat.seconds / analytics.totalLeadTimeSec) * barW : 0;
      if (segW <= 0) continue;
      ctx.fillStyle = cat.color;
      ctx.fillRect(curX, barY, segW, barH);
      if (segW >= 54) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${cat.percentage.toFixed(1)}%`, curX + segW / 2, barY + 28);
      }
      curX += segW;
    }

    // Legend / Category cards row below bar
    ctx.textAlign = 'left';
    const cardW = (barW - 36) / 4;
    analytics.categories.forEach((cat, idx) => {
      const cx = padX + idx * (cardW + 12);
      const cy = 108;
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, 86, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = cat.color;
      ctx.fillRect(cx, cy, 5, 86);

      ctx.fillStyle = '#334155';
      ctx.font = '700 12px sans-serif';
      ctx.fillText(`${cat.label}`, cx + 14, cy + 24);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 18px monospace';
      ctx.fillText(`${cat.seconds.toFixed(1)} s`, cx + 14, cy + 52);

      ctx.fillStyle = '#64748B';
      ctx.font = '600 11px monospace';
      ctx.fillText(`${cat.percentage.toFixed(2)}% of Lead Time`, cx + 14, cy + 72);
    });

    return canvas.toDataURL('image/png');
  }

  /**
   * Draws standard CyclePulse header + KPI summary cards on Page 1.
   */
  function drawPdfHeaderAndKpis(doc, { reportTitle, subjectName, dateStr, generatedBy, isReadOnly, kpis }) {
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;

    // Deep Slate Navy Top Accent Bar
    doc.setFillColor(...COLORS.navy);
    doc.rect(0, 0, pageW, 5, 'F');

    // Logo
    const logoUrl = getBrandLogoDataUrl();
    doc.addImage(logoUrl, 'PNG', margin, 9, 13, 13);

    // Brand Wordmark
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...COLORS.navy);
    doc.text('Cycle', margin + 16, 15.5);
    const cycleW = doc.getTextWidth('Cycle');
    doc.setTextColor(...COLORS.blue);
    doc.text('Pulse', margin + 16 + cycleW, 15.5);

    // Report Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...COLORS.navy);
    doc.text(reportTitle, margin + 16, 22);

    // Right metadata block
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`Style / Line: ${subjectName}`, pageW - margin, 13, { align: 'right' });
    doc.text(`Date: ${dateStr}   |   Generated By: ${generatedBy}`, pageW - margin, 18, { align: 'right' });
    if (isReadOnly) {
      doc.setTextColor(...COLORS.amberDark);
      doc.text('Source: Archived History Record (Read-Only)', pageW - margin, 23, { align: 'right' });
    }

    // Divider line
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.4);
    doc.line(margin, 26.5, pageW - margin, 26.5);

    // KPI Summary Cards Row
    let cursorY = 31;
    if (Array.isArray(kpis) && kpis.length > 0) {
      const gap = 3.5;
      const usableW = pageW - margin * 2;
      const boxW = (usableW - gap * (kpis.length - 1)) / kpis.length;
      const boxH = 17;

      kpis.forEach((kpi, idx) => {
        const bx = margin + idx * (boxW + gap);
        const isAlert = kpi.tone === 'danger';

        doc.setFillColor(...(isAlert ? COLORS.redTint : COLORS.slate50));
        doc.setDrawColor(...(isAlert ? COLORS.redText : COLORS.slate200));
        doc.setLineWidth(0.35);
        doc.roundedRect(bx, cursorY, boxW, boxH, 2, 2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...(isAlert ? COLORS.redDark : COLORS.slate500));
        doc.text(String(kpi.label).toUpperCase(), bx + 3, cursorY + 5);

        doc.setFont('courier', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...(isAlert ? COLORS.redDark : kpi.tone === 'accent' ? COLORS.blue : COLORS.navy));
        doc.text(String(kpi.value), bx + 3, cursorY + 11.5);

        if (kpi.sub) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(...COLORS.slate500);
          doc.text(String(kpi.sub).slice(0, 32), bx + 3, cursorY + 15.2);
        }
      });
      cursorY += boxH + 6;
    }

    return cursorY;
  }

  /**
   * Stamps Page X of Y, timestamp, and CyclePulse attribution footer on every page.
   */
  function applyFooters(doc) {
    const totalPages = doc.internal.getNumberOfPages();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;
    const stamp = new Date().toLocaleString();

    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.3);
      doc.line(margin, pageH - 12, pageW - margin, pageH - 12);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.slate500);
      doc.text('Generated by CyclePulse IE Toolkit', margin, pageH - 7);
      doc.text(stamp, pageW / 2, pageH - 7, { align: 'center' });
      doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 7, { align: 'right' });
    }
  }

  function defaultTableTheme(bottleneckRowIndices = new Set()) {
    return {
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        cellPadding: 2.5,
        lineColor: COLORS.slate200,
        lineWidth: 0.25,
        textColor: COLORS.navy
      },
      headStyles: {
        fillColor: COLORS.navy,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.3
      },
      alternateRowStyles: {
        fillColor: COLORS.slate50
      },
      didParseCell(hookData) {
        if (hookData.section === 'body' && bottleneckRowIndices.has(hookData.row.index)) {
          hookData.cell.styles.fillColor = COLORS.redTint;
          hookData.cell.styles.textColor = COLORS.redDark;
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    };
  }

  /**
   * Builds and downloads the PDF for a specific module + data payload.
   */
  async function generatePdfReport({ moduleKey, data, analytics, isReadOnly = false }) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      global.CyclePulse.App?.showToast('PDF library failed to load. Check network connection.', 'warning');
      return;
    }

    const { jsPDF } = global.jspdf;
    const session = Auth?.getActiveSession();
    const generatedBy = session
      ? `${session.fullName}${session.factoryDept ? ` (${session.factoryDept})` : ''}`
      : 'CyclePulse IE Officer';
    const today = new Date().toISOString().slice(0, 10);

    // Yield one frame so the loading spinner renders before heavy PDF work
    await new Promise((resolve) => setTimeout(resolve, 40));

    let doc;
    let filename;

    if (moduleKey === 'bulletin') {
      doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const b = analytics;
      const startY = drawPdfHeaderAndKpis(doc, {
        reportTitle: 'SMV & Operation Bulletin Report',
        subjectName: `${data.modelName} (${data.sectionName || 'Stitching'})`,
        dateStr: data.date || today,
        generatedBy,
        isReadOnly,
        kpis: [
          { label: 'Operations', value: String(b.totalOperations), sub: `${b.totalMachines} machines` },
          { label: 'Total Workers', value: `${b.totalManpower} MP`, sub: `Rating ${b.ratingPct}% · Allow ${b.allowancePct}%` },
          { label: 'Total Pair SMV', value: `${b.totalPairSmv.toFixed(4)} m`, sub: `1-pc CT: ${b.totalCtOnePiece.toFixed(1)}s`, tone: 'accent' },
          { label: 'Target (100% / 80%)', value: `${b.target100PairsHr.toFixed(1)} / ${b.target80PairsHr.toFixed(1)}`, sub: 'pairs per hour' },
          { label: 'Bottlenecks', value: `${b.bottlenecks.length} ops`, sub: b.slowestOp ? `Slowest: Op ${b.slowestOp.no} (${b.slowestOp.avgCt}s)` : 'None', tone: b.bottlenecks.length > 0 ? 'danger' : 'normal' }
        ]
      });

      const bnRows = new Set();
      const body = b.operations.map((op, idx) => {
        if (op.status.key === 'BOTTLENECK') bnRows.add(idx);
        return [
          op.no,
          op.name,
          op.machineType,
          String(op.manpower),
          `${op.avgCt.toFixed(1)} s`,
          `${op.pairSmv.toFixed(4)} m`,
          op.status.label
        ];
      });

      doc.autoTable({
        startY,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [['No.', 'Operation Name', 'Machine Type', 'MP', 'Avg CT', 'Pair SMV', 'Status']],
        body: body.length > 0 ? body : [['—', 'No operations recorded', '—', '0', '0.0 s', '0.0000 m', '—']],
        columnStyles: {
          0: { halign: 'center', cellWidth: 11 },
          3: { halign: 'right', cellWidth: 12 },
          4: { halign: 'right', cellWidth: 18 },
          5: { halign: 'right', cellWidth: 22 },
          6: { halign: 'center', cellWidth: 24 }
        },
        ...defaultTableTheme(bnRows)
      });

      filename = `CyclePulse_SMV_${sanitizeFilenamePart(data.modelName)}_${data.date || today}.pdf`;
    } else if (moduleKey === 'harmonic') {
      doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const h = analytics;
      let cursorY = drawPdfHeaderAndKpis(doc, {
        reportTitle: 'Line Balancing (Harmonic Average) Report',
        subjectName: h.modelName,
        dateStr: today,
        generatedBy,
        isReadOnly,
        kpis: [
          { label: 'Processes', value: String(h.processes.length), sub: `${h.totalOperators} total workers` },
          { label: 'Harmonic Sum', value: `${h.totalHarmonicAvg.toFixed(2)} s`, sub: 'Sum of harmonic means' },
          { label: 'Basic Pitch (BPT)', value: `${h.bpt.toFixed(2)} s`, sub: `±${h.controlLimitPct}%: ${h.lcl.toFixed(2)}–${h.ucl.toFixed(2)}s`, tone: 'accent' },
          { label: 'Balance Rate (LBR)', value: `${h.lbr.toFixed(2)}%`, sub: 'Harmonic balance rate' },
          { label: 'Bottleneck', value: h.bottleneckProcess ? `#${h.bottleneckProcess.no} (${h.bottleneckProcess.graphTime.toFixed(2)}s)` : 'None', sub: h.bottleneckProcess ? h.bottleneckProcess.name : '', tone: h.bottleneckProcess ? 'danger' : 'normal' }
        ]
      });

      const chartImg = renderHarmonicChartDataUrl(h);
      if (chartImg) {
        const imgW = 182;
        const imgH = 66;
        doc.setDrawColor(...COLORS.slate200);
        doc.rect(14, cursorY, imgW, imgH);
        doc.addImage(chartImg, 'PNG', 14.5, cursorY + 0.5, imgW - 1, imgH - 1);
        cursorY += imgH + 6;
      }

      const bnRows = new Set();
      const body = h.processes.map((p, idx) => {
        if (p.isBottleneck) bnRows.add(idx);
        return [
          p.no,
          p.name,
          p.observations.map((v) => v.toFixed(2)).join(', '),
          `${p.avgCt.toFixed(2)} s`,
          `${p.harmonicAvg.toFixed(2)} s`,
          String(p.operators),
          `${p.graphTime.toFixed(2)} s`,
          p.isBottleneck ? 'BOTTLENECK' : p.aboveUcl ? 'ABOVE UCL' : p.belowLcl ? 'BELOW LCL' : 'IN CONTROL'
        ];
      });

      doc.autoTable({
        startY: cursorY,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [['No.', 'Process', 'Observations (sec)', 'Avg CT', 'Harmonic', 'Ops', 'Graph Time', 'Flag']],
        body: body.length > 0 ? body : [['—', 'No processes recorded', '—', '—', '—', '0', '—', '—']],
        columnStyles: {
          0: { halign: 'center', cellWidth: 11 },
          2: { cellWidth: 46 },
          3: { halign: 'right', cellWidth: 16 },
          4: { halign: 'right', cellWidth: 18 },
          5: { halign: 'right', cellWidth: 11 },
          6: { halign: 'right', cellWidth: 20 },
          7: { halign: 'center', cellWidth: 24 }
        },
        ...defaultTableTheme(bnRows)
      });

      filename = `CyclePulse_LineBalance_${sanitizeFilenamePart(h.modelName)}_${today}.pdf`;
    } else if (moduleKey === 'layout') {
      doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const l = analytics;
      const bn = l.slowestEffectiveStation;
      let cursorY = drawPdfHeaderAndKpis(doc, {
        reportTitle: 'Factory Layout & Assembly Line Balancing Report',
        subjectName: l.lineName,
        dateStr: today,
        generatedBy,
        isReadOnly,
        kpis: [
          { label: 'Target Pitch', value: `${l.targetPitchSec.toFixed(1)} s`, sub: `${l.totalStations} stations · ${l.phases.length} phases` },
          { label: 'Total Manpower', value: `${l.totalManpower} MP`, sub: `${l.directManpower} direct + ${l.supportTotal} support` },
          { label: 'Capacity (100% / 80%)', value: `${l.capacity100Hr.toFixed(0)} / ${l.target80Hr.toFixed(0)}`, sub: `${l.target80Shift.toLocaleString()} prs / ${l.shiftHours}h shift`, tone: 'accent' },
          { label: 'Line Efficiency', value: `${l.lineEfficiency.toFixed(1)}%`, sub: `Manpower Eff: ${l.manpowerEfficiency.toFixed(1)}%` },
          { label: 'Bottleneck', value: bn ? `#${bn.no} (${bn.effectiveCt.toFixed(2)}s)` : 'None', sub: `${l.bottleneckStations.length} station(s) > pitch`, tone: l.bottleneckStations.length > 0 ? 'danger' : 'normal' }
        ]
      });

      // Embedded Factory Layout Canvas image
      const layoutImg = renderFactoryLayoutDataUrl(data, l);
      const maxImgW = 269;
      const maxImgH = 98;
      doc.setDrawColor(...COLORS.slate200);
      doc.rect(14, cursorY, maxImgW, maxImgH);
      doc.addImage(layoutImg, 'PNG', 14.5, cursorY + 0.5, maxImgW - 1, maxImgH - 1);
      cursorY += maxImgH + 5;

      // Phase-wise Summary Table
      const phaseBody = l.phaseBreakdown.map((ph) => {
        const bns = l.stations.filter((s) => s.phase === ph.id && s.status.key === 'BOTTLENECK');
        return [
          ph.name,
          String(ph.stationCount),
          `${ph.manpower} MP`,
          `${ph.totalCt.toFixed(1)} s`,
          bns.length > 0 ? bns.map((s) => `#${s.no} ${s.name} (${s.effectiveCt.toFixed(2)}s)`).join(', ') : 'None'
        ];
      });

      doc.autoTable({
        startY: cursorY,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [['Phase', 'Stations', 'Direct Manpower', 'Total Phase CT', 'Bottleneck Stations']],
        body: phaseBody,
        ...defaultTableTheme(new Set())
      });

      // Full Station Table on next page
      if (l.stations.length > 0) {
        doc.addPage('a4', 'landscape');
        const bnRows = new Set();
        const stBody = l.stations.map((st, idx) => {
          if (st.status.key === 'BOTTLENECK') bnRows.add(idx);
          return [
            String(st.no),
            st.phaseInfo.shortName || `Phase ${st.phase}`,
            st.name,
            `${st.normalizedCt.toFixed(1)} s`,
            String(st.manpower),
            `${st.effectiveCt.toFixed(2)} s`,
            st.offLine ? 'Off-line' : 'In-line',
            st.status.label
          ];
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(...COLORS.navy);
        doc.text(`${l.lineName} — Complete Station Breakdown`, 14, 16);

        doc.autoTable({
          startY: 20,
          margin: { left: 14, right: 14, bottom: 18 },
          head: [['No.', 'Phase', 'Station Name', 'Station CT', 'MP', 'Effective CT/Op', 'Flow', 'Status']],
          body: stBody,
          ...defaultTableTheme(bnRows)
        });
      }

      filename = `CyclePulse_Layout_${sanitizeFilenamePart(l.lineName)}_${today}.pdf`;
    } else if (moduleKey === 'downtime') {
      doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const d = analytics;
      const startY = drawPdfHeaderAndKpis(doc, {
        reportTitle: 'Downtime & Pair Loss Report',
        subjectName: d.modelName,
        dateStr: d.date || today,
        generatedBy,
        isReadOnly,
        kpis: [
          { label: 'Style SMV Ref', value: `${d.pairSmv.toFixed(4)} m`, sub: 'Minutes per pair' },
          { label: 'Events Logged', value: String(d.events.length), sub: `Target Eff: ${d.targetEfficiencyPct}%` },
          { label: 'Man-Minutes Lost', value: `${d.totalManMinutesLost.toLocaleString()} m`, sub: 'Duration × Idle Ops', tone: 'accent' },
          { label: 'Pair Loss (100%)', value: `${d.totalPairLoss100.toFixed(2)} prs`, sub: 'At 100% capacity' },
          { label: `Pair Loss (${d.targetEfficiencyPct}%)`, value: `${d.totalPairLossTarget.toFixed(2)} prs`, sub: 'Planned pair loss', tone: 'danger' }
        ]
      });

      const body = d.events.map((ev) => [
        `${ev.date ? ev.date + '\n' : ''}${ev.timeRange}`,
        `${ev.durationMinutes} m`,
        `${ev.machinesStopped}${ev.machineDetail && ev.machineDetail !== 'None' ? ` (${ev.machineDetail})` : ''}`,
        String(ev.idleOperators),
        String(ev.manMinutesLost),
        ev.pairLoss100.toFixed(2),
        ev.pairLossTarget.toFixed(2),
        ev.reason,
        ev.responsibleDept
      ]);

      doc.autoTable({
        startY,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [['Date / Time', 'Dur.', 'Machines', 'Idle', 'Man-Min', 'Loss 100%', `Loss ${d.targetEfficiencyPct}%`, 'Reason', 'Resp. Dept']],
        body: body.length > 0 ? body : [['—', '0 m', '0', '0', '0', '0.00', '0.00', 'No downtime events logged', '—']],
        columnStyles: {
          1: { halign: 'right', cellWidth: 12 },
          3: { halign: 'right', cellWidth: 11 },
          4: { halign: 'right', cellWidth: 16 },
          5: { halign: 'right', cellWidth: 17 },
          6: { halign: 'right', cellWidth: 17 }
        },
        ...defaultTableTheme(new Set())
      });

      filename = `CyclePulse_Downtime_${sanitizeFilenamePart(d.modelName)}_${d.date || today}.pdf`;
    } else if (moduleKey === 'vsm') {
      doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const v = analytics;
      let cursorY = drawPdfHeaderAndKpis(doc, {
        reportTitle: 'Value Stream Mapping (VSM) Report',
        subjectName: v.modelName,
        dateStr: today,
        generatedBy,
        isReadOnly,
        kpis: [
          { label: 'Total Lead Time', value: `${v.totalLeadTimeSec.toFixed(1)} s`, sub: 'End-to-end duration' },
          { label: 'Value Added', value: `${v.categories[0].seconds.toFixed(1)} s`, sub: `${v.categories[0].percentage.toFixed(2)}% of total` },
          { label: 'Non-Value Added', value: `${v.categories[1].seconds.toFixed(1)} s`, sub: `${v.categories[1].percentage.toFixed(2)}% waste`, tone: 'danger' },
          { label: 'Org. Efficiency', value: `${v.orgEfficiencyPct.toFixed(2)}%`, sub: `~${v.approxEfficiencyPct}% Value-Added Ratio`, tone: 'accent' }
        ]
      });

      const vsmImg = renderVsmChartDataUrl(v);
      const imgW = 182;
      const imgH = 44;
      doc.setDrawColor(...COLORS.slate200);
      doc.rect(14, cursorY, imgW, imgH);
      doc.addImage(vsmImg, 'PNG', 14.5, cursorY + 0.5, imgW - 1, imgH - 1);
      cursorY += imgH + 7;

      const symAscii = { va: '(O) Value Added', nva: '(X) Non-Value Added', control: '([]) Control / Inspection', transport: '(=>) Transportation' };
      const body = v.categories.map((cat) => [
        symAscii[cat.key] || cat.label,
        `${cat.seconds.toFixed(1)} sec`,
        `${cat.percentage.toFixed(2)}%`
      ]);
      body.push(['Total Lead Time', `${v.totalLeadTimeSec.toFixed(1)} sec`, '100.00%']);

      doc.autoTable({
        startY: cursorY,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [['VSM Category', 'Duration (sec)', 'Share (%)']],
        body,
        columnStyles: {
          1: { halign: 'right', cellWidth: 40 },
          2: { halign: 'right', cellWidth: 35 }
        },
        ...defaultTableTheme(new Set())
      });

      filename = `CyclePulse_VSM_${sanitizeFilenamePart(v.modelName)}_${today}.pdf`;
    }

    if (!doc) return;
    applyFooters(doc);
    doc.save(filename);
    global.CyclePulse.App?.showToast(`Downloaded ${filename}`);
  }

  /**
   * Handles button click with immediate loading spinner state.
   */
  async function handlePdfButtonClick(btn, moduleKeyOverride, historyIdOverride) {
    const prevHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"></span><span>Generating PDF...</span>';
    }

    try {
      const ctx = Store.getViewContext();
      if (historyIdOverride) {
        const rec = ctx.historyRecords.find((r) => r.id === historyIdOverride);
        if (!rec) return;
        const bulletinRef = ctx.getModuleData('bulletin');
        const analytics = computeSingleModuleAnalytics(rec.module, rec.data, bulletinRef);
        await generatePdfReport({
          moduleKey: rec.module,
          data: rec.data,
          analytics,
          isReadOnly: true
        });
        return;
      }

      const modKey =
        moduleKeyOverride ||
        (MODULE_META[ctx.effectiveModule] && ctx.effectiveModule !== 'home' ? ctx.effectiveModule : 'bulletin');

      await generatePdfReport({
        moduleKey: modKey,
        data: ctx.getModuleData(modKey),
        analytics: ctx.analytics[modKey],
        isReadOnly: ctx.isReadOnly
      });
    } catch (_err) {
      global.CyclePulse.App?.showToast('Could not generate PDF report.', 'warning');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = prevHtml;
        if (global.lucide) global.lucide.createIcons();
      }
    }
  }

  function bindEvents() {
    document.body.addEventListener('click', (e) => {
      const modPdfBtn = e.target.closest('[data-download-pdf]');
      if (modPdfBtn) {
        const mod = modPdfBtn.dataset.downloadPdf || '';
        handlePdfButtonClick(modPdfBtn, mod || null, null);
        return;
      }

      const histPdfBtn = e.target.closest('[data-history-pdf]');
      if (histPdfBtn) {
        handlePdfButtonClick(histPdfBtn, null, histPdfBtn.dataset.historyPdf);
      }
    });

    document.getElementById('btn-export-pdf')?.addEventListener('click', (e) => {
      handlePdfButtonClick(e.currentTarget, null, null);
    });
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.PdfExport = {
    init,
    generatePdfReport,
    handlePdfButtonClick
  };
})(window);
