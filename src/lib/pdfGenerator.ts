import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import heroPlantationUrl from '../assets/images/coffee_hero_plantation_1797351340493.jpg';
import dryingParchmentUrl from '../assets/images/coffee_parchment_drying_1797351342478.jpg';
import {
  MONTH_FULL_ID,
  sanitizeReportApproval,
  type FarmerCashflowPdfModel,
  type FarmerCategoryBreakdown,
  type ReportApprovalOptions,
  type ResearcherPdfModel,
} from '../domain/pdfReportData';
import { formatIdr, formatNumber, formatShortDate } from '../utils/formatters';

const BRAND_GREEN: [number, number, number] = [27, 67, 50]; // #1B4332
const BRAND_DARK: [number, number, number] = [15, 41, 30]; // #0F291E
const BRAND_GOLD: [number, number, number] = [181, 131, 40]; // #B58328
const BRAND_CHERRY: [number, number, number] = [155, 34, 38]; // #9B2226
const BRAND_CREAM: [number, number, number] = [245, 238, 228]; // #F5EEE4
const SLATE_TEXT: [number, number, number] = [30, 41, 59];
const SLATE_MUTED: [number, number, number] = [100, 116, 139];
const BORDER_LIGHT: [number, number, number] = [226, 232, 240];

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const maybe = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof maybe?.finalY === 'number' ? maybe.finalY : fallbackY;
}

function formatCompactRp(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
  return `${sign}${Math.round(abs)}`;
}

async function loadImageAsDataUrl(url: string, mime = 'image/jpeg'): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(mime, 0.82));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function renderGroupedBarChart(params: {
  title: string;
  labels: string[];
  seriesA: { name: string; color: string; values: number[] };
  seriesB?: { name: string; color: string; values: number[] };
  isCurrency?: boolean;
  unit?: string;
}): string | null {
  if (typeof document === 'undefined' || params.labels.length === 0) return null;
  const W = 1200;
  const H = 430;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // Title
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.title, 34, 42);

  // Legend
  let lx = 34;
  ctx.fillStyle = params.seriesA.color;
  ctx.fillRect(lx, 62, 22, 14);
  ctx.fillStyle = '#334155';
  ctx.font = '600 19px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.seriesA.name, lx + 30, 75);
  lx += ctx.measureText(params.seriesA.name).width + 62;
  if (params.seriesB) {
    ctx.fillStyle = params.seriesB.color;
    ctx.fillRect(lx, 62, 22, 14);
    ctx.fillStyle = '#334155';
    ctx.fillText(params.seriesB.name, lx + 30, 75);
  }

  const padL = 96;
  const padR = 34;
  const padT = 104;
  const padB = 64;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allVals = [...params.seriesA.values, ...(params.seriesB ? params.seriesB.values : [])];
  const maxVal = Math.max(1, ...allVals);

  // Grid lines
  ctx.font = '500 17px system-ui, -apple-system, sans-serif';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const ratio = i / ticks;
    const y = padT + plotH - ratio * plotH;
    ctx.strokeStyle = i === 0 ? '#94A3B8' : '#E2E8F0';
    ctx.lineWidth = i === 0 ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    const tickVal = maxVal * ratio;
    const tickLabel = params.isCurrency
      ? formatCompactRp(tickVal)
      : `${Math.round(tickVal)}${params.unit ? ` ${params.unit}` : ''}`;
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.fillText(tickLabel, padL - 12, y + 6);
  }

  const n = params.labels.length;
  const slotW = plotW / n;
  const barGap = 6;
  const maxBarW = params.seriesB ? 38 : 54;
  const barW = Math.min(maxBarW, Math.max(8, (slotW * (params.seriesB ? 0.68 : 0.56) - (params.seriesB ? barGap : 0)) / (params.seriesB ? 2 : 1)));

  ctx.textAlign = 'center';
  for (let i = 0; i < n; i++) {
    const cx = padL + i * slotW + slotW / 2;
    const valA = Math.max(0, params.seriesA.values[i] || 0);
    const hA = (valA / maxVal) * plotH;
    const xA = params.seriesB ? cx - barW - barGap / 2 : cx - barW / 2;
    const yA = padT + plotH - hA;

    ctx.fillStyle = params.seriesA.color;
    ctx.fillRect(xA, yA, barW, Math.max(valA > 0 ? 3 : 0, hA));

    if (params.seriesB) {
      const valB = Math.max(0, params.seriesB.values[i] || 0);
      const hB = (valB / maxVal) * plotH;
      const xB = cx + barGap / 2;
      const yB = padT + plotH - hB;
      ctx.fillStyle = params.seriesB.color;
      ctx.fillRect(xB, yB, barW, Math.max(valB > 0 ? 3 : 0, hB));
    }

    ctx.fillStyle = '#475569';
    ctx.font = n > 10 ? '500 14px system-ui, -apple-system, sans-serif' : '500 17px system-ui, -apple-system, sans-serif';
    const lbl = params.labels[i].length > 16 ? `${params.labels[i].slice(0, 15)}…` : params.labels[i];
    ctx.fillText(lbl, cx, padT + plotH + 30);
  }

  return canvas.toDataURL('image/png');
}

function renderDonutBreakdownChart(
  title: string,
  items: FarmerCategoryBreakdown[],
  palette: string[]
): string | null {
  if (typeof document === 'undefined' || items.length === 0) return null;
  const top = items.slice(0, 6);
  const total = top.reduce((s, x) => s + x.totalIdr, 0);
  if (total <= 0) return null;

  const W = 1200;
  const H = 380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 34, 42);

  // Donut on left
  const cx = 210;
  const cy = 215;
  const rOuter = 122;
  const rInner = 68;
  let start = -Math.PI / 2;
  top.forEach((item, idx) => {
    const angle = (item.totalIdr / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rOuter, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = palette[idx % palette.length];
    ctx.fill();
    start += angle;
  });
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatCompactRp(total), cx, cy + 2);
  ctx.fillStyle = '#64748B';
  ctx.font = '500 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('Total', cx, cy + 24);

  // Legend + proportional bars on right
  ctx.textAlign = 'left';
  const lx = 395;
  let ly = 104;
  top.forEach((item, idx) => {
    const col = palette[idx % palette.length];
    ctx.fillStyle = col;
    ctx.fillRect(lx, ly - 14, 18, 18);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
    const label = item.category.length > 34 ? `${item.category.slice(0, 33)}…` : item.category;
    ctx.fillText(label, lx + 28, ly + 2);
    ctx.fillStyle = '#475569';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${formatIdr(item.totalIdr)} (${item.sharePercent}%)`, W - 40, ly + 2);
    ctx.textAlign = 'left';

    // Thin progress bar
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(lx + 28, ly + 10, W - 40 - (lx + 28), 7);
    ctx.fillStyle = col;
    ctx.fillRect(lx + 28, ly + 10, Math.max(4, ((W - 40 - (lx + 28)) * item.sharePercent) / 100), 7);

    ly += 44;
  });

  return canvas.toDataURL('image/png');
}

function drawSectionHeading(doc: jsPDF, title: string, y: number, marginX: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y > pageHeight - 36) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(...BRAND_GREEN);
  doc.rect(marginX, y - 3.6, 2.2, 5.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...BRAND_DARK);
  doc.text(title, marginX + 4.5, y + 0.5);
  return y + 5.5;
}

function drawApprovalSection(doc: jsPDF, rawApproval: ReportApprovalOptions | undefined, marginX: number): void {
  const approval = sanitizeReportApproval(rawApproval);
  if (approval.signatories.length === 0) return; // Strictly omit PENGESAHAN LAPORAN when empty

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentW = pageWidth - marginX * 2;
  const cols = approval.signatories.length === 1 ? 1 : approval.signatories.length === 2 ? 2 : 3;
  const colW = contentW / cols;
  const rowHeight = 36;
  const rowsCount = Math.ceil(approval.signatories.length / cols);

  let y = getLastAutoTableY(doc, 30) + 12;
  const firstBlockNeeded = 26 + Math.min(rowsCount, 1) * rowHeight;
  if (y + firstBlockNeeded > pageHeight - 20) {
    doc.addPage();
    y = 20;
  }

  // Header line
  doc.setDrawColor(...BRAND_GOLD);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...BRAND_DARK);
  doc.text('PENGESAHAN LAPORAN', pageWidth / 2, y, { align: 'center' });
  y += 5;

  const placeAndDate = [
    approval.city ? approval.city : '',
    approval.dateIso ? formatShortDate(approval.dateIso) : '',
  ]
    .filter(Boolean)
    .join(', ');
  if (placeAndDate) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(placeAndDate, pageWidth / 2, y, { align: 'center' });
    y += 5;
  } else {
    y += 3;
  }

  for (let i = 0; i < approval.signatories.length; i += cols) {
    if (y + rowHeight > pageHeight - 18) {
      doc.addPage();
      y = 22;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...SLATE_MUTED);
      doc.text('PENGESAHAN LAPORAN (Lanjutan)', pageWidth / 2, y, { align: 'center' });
      y += 8;
    }

    const slice = approval.signatories.slice(i, i + cols);
    const totalSliceW = slice.length * colW;
    const startX =
      cols === 1
        ? pageWidth - marginX - colW
        : slice.length < cols
          ? marginX + (contentW - totalSliceW) / 2
          : marginX;

    slice.forEach((sig, sIdx) => {
      const centerX = startX + sIdx * colW + colW / 2;
      const roleText = sig.role || 'Penandatangan';
      const nameText = sig.name || '................................';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...SLATE_MUTED);
      const roleLines = doc.splitTextToSize(roleText, colW - 8) as string[];
      doc.text(roleLines.slice(0, 2), centerX, y + 3, { align: 'center' });

      // Signature space & line
      const lineY = y + 23;
      doc.setDrawColor(...SLATE_TEXT);
      doc.setLineWidth(0.35);
      const lineHalf = Math.min(26, colW * 0.34);
      doc.line(centerX - lineHalf, lineY, centerX + lineHalf, lineY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...SLATE_TEXT);
      const nameLines = doc.splitTextToSize(nameText, colW - 6) as string[];
      doc.text(nameLines.slice(0, 2), centerX, lineY + 4.5, { align: 'center' });
    });

    y += rowHeight;
  }
}

function addPageFooters(doc: jsPDF, leftText: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(leftText, 14, pageHeight - 7.5);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - 14, pageHeight - 7.5, { align: 'right' });
  }
}

function setLastY(doc: jsPDF, y: number): void {
  (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable = { finalY: y };
}

export async function generateFarmerCashflowPdf(
  model: FarmerCashflowPdfModel,
  approval?: ReportApprovalOptions
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  const [logoData, heroData, dryingData] = await Promise.all([
    loadImageAsDataUrl('/pwa-192x192.png', 'image/png'),
    loadImageAsDataUrl(heroPlantationUrl, 'image/jpeg'),
    loadImageAsDataUrl(dryingParchmentUrl, 'image/jpeg'),
  ]);

  // Top Header Banner
  doc.setFillColor(...BRAND_GREEN);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setFillColor(...BRAND_GOLD);
  doc.rect(0, 38, pageW, 1.8, 'F');

  if (logoData) {
    doc.setFillColor(...BRAND_CREAM);
    doc.roundedRect(marginX, 7, 22, 22, 3, 3, 'F');
    doc.addImage(logoData, 'PNG', marginX + 1.2, 8.2, 19.6, 19.6, undefined, 'FAST');
  }

  const titleX = logoData ? marginX + 27 : marginX;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('LAPORAN ARUS KAS KEUANGAN KEBUN KOPI', titleX, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(214, 240, 225);
  doc.text(`${model.block.blockName} · ${model.block.farmerName}`, titleX, 22.5);
  doc.setFontSize(8.5);
  doc.text(`Periode: ${model.periodLabel}  |  Dicetak: ${formatShortDate(model.generatedAtIso.slice(0, 10))}`, titleX, 28.5);

  if (heroData) {
    doc.addImage(heroData, 'JPEG', pageW - marginX - 36, 7, 36, 23, undefined, 'FAST');
    doc.setDrawColor(...BRAND_GOLD);
    doc.setLineWidth(0.5);
    doc.rect(pageW - marginX - 36, 7, 36, 23);
  }

  // Block profile card
  let y = 45;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(marginX, y, contentW, 19, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_GREEN);
  doc.text('PROFIL BLOK KEBUN', marginX + 4, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(
    `Desa: ${model.block.villageName}  |  Poktan: ${model.block.farmerGroup}  |  Spesies: ${model.block.speciesLabel} (${model.block.cultivarName})`,
    marginX + 4,
    y + 11
  );
  doc.text(
    `Luas: ${formatNumber(model.block.areaHa, 2)} ha  |  Populasi: ${formatNumber(model.block.treeCount, 0)} pokok  |  Elevasi: ${model.block.elevationMdpl} mdpl`,
    marginX + 4,
    y + 15.8
  );
  y += 24;

  // Dynamic KPI strip (only real inputs)
  const kpiCards = [
    {
      label: 'SALDO / LABA BERSIH',
      value: `${model.totals.netProfitIdr >= 0 ? '' : '-'}${formatIdr(Math.abs(model.totals.netProfitIdr))}`,
      sub: model.totals.savingsRatePercent !== null ? `Margin bersih ${model.totals.savingsRatePercent}%` : `${model.totals.transactionCount} transaksi tercatat`,
      accent: model.totals.netProfitIdr >= 0 ? BRAND_GREEN : BRAND_CHERRY,
    },
    {
      label: 'TOTAL PEMASUKAN',
      value: formatIdr(model.totals.incomeIdr),
      sub: `${model.totals.incomeCount} transaksi masuk`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'TOTAL PENGELUARAN',
      value: formatIdr(model.totals.expenseIdr),
      sub: `${model.totals.expenseCount} transaksi keluar`,
      accent: BRAND_GOLD,
    },
    ...(model.totals.harvestCount > 0
      ? [
          {
            label: 'GREEN BEAN (12,5% KA)',
            value: `${formatNumber(model.totals.totalGreenBeanKg, 1)} kg`,
            sub: `${formatNumber(model.totals.yieldGreenBeanKgPerHa, 0)} kg/ha · HPP ${formatIdr(model.totals.hppPerKgGreenBean)}/kg`,
            accent: BRAND_CHERRY,
          },
        ]
      : [
          {
            label: 'TOTAL TRANSAKSI REAL',
            value: String(model.totals.transactionCount),
            sub: 'Berdasarkan input petani',
            accent: BRAND_GREEN,
          },
        ]),
  ];

  const cardGap = 3.5;
  const cardW = (contentW - cardGap * (kpiCards.length - 1)) / kpiCards.length;
  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (cardW + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(cx, y, cardW, 20, 2, 2, 'FD');
    doc.setFillColor(...card.accent);
    doc.rect(cx, y, cardW, 1.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(card.label, cx + 3, y + 6);
    doc.setFontSize(9.5);
    doc.setTextColor(...card.accent);
    doc.text(card.value, cx + 3, y + 12.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(card.sub, cx + 3, y + 17);
  });
  y += 26;

  // Honest dynamic empty state when farmer has no records on selected filter
  if (!model.hasAnyData) {
    doc.setFillColor(...BRAND_CREAM);
    doc.setDrawColor(...BRAND_GOLD);
    doc.roundedRect(marginX, y, contentW, 28, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...BRAND_DARK);
    doc.text('Belum Ada Data Input pada Periode Ini', marginX + 6, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_TEXT);
    const lines = doc.splitTextToSize(
      'Laporan ini hanya menyajikan data nyata yang Anda masukkan di aplikasi tanpa angka contoh atau template paksa. Silakan catat panen atau transaksi buku kas pada periode yang dipilih, lalu unduh kembali PDF ini.',
      contentW - 12
    ) as string[];
    doc.text(lines, marginX + 6, y + 16.5);
    setLastY(doc, y + 32);
    drawApprovalSection(doc, approval, marginX);
    addPageFooters(doc, `Buku Pakar Kopi · Laporan Arus Kas ${model.block.blockName}`);
    doc.save(`laporan_arus_kas_${model.block.blockName.replace(/\s+/g, '_')}.pdf`);
    return;
  }

  // Monthly Cashflow Chart (only when there are real monthly points)
  if (model.monthlySeries.length > 0) {
    const cfChart = renderGroupedBarChart({
      title: 'Grafik Arus Kas Bulanan (Pemasukan vs Pengeluaran)',
      labels: model.monthlySeries.map((m) => m.label),
      seriesA: {
        name: 'Pemasukan (Rp)',
        color: '#1B4332',
        values: model.monthlySeries.map((m) => m.incomeIdr),
      },
      seriesB: {
        name: 'Pengeluaran (Rp)',
        color: '#B58328',
        values: model.monthlySeries.map((m) => m.expenseIdr),
      },
      isCurrency: true,
    });
    if (cfChart) {
      const chH = 56;
      if (y + chH > pageH - 18) {
        doc.addPage();
        y = 18;
      }
      doc.addImage(cfChart, 'PNG', marginX, y, contentW, chH, undefined, 'FAST');
      y += chH + 5;
    }
  }

  // Expense Breakdown Donut Chart (strictly real categories)
  if (model.expenseCategories.length > 0) {
    const expChart = renderDonutBreakdownChart(
      'Komposisi Pengeluaran Berdasarkan Kategori Input Anda',
      model.expenseCategories,
      ['#9B2226', '#B58328', '#1B4332', '#2D6A4F', '#64748B', '#0284C7']
    );
    if (expChart) {
      const chH = 50;
      if (y + chH > pageH - 18) {
        doc.addPage();
        y = 18;
      }
      doc.addImage(expChart, 'PNG', marginX, y, contentW, chH, undefined, 'FAST');
      y += chH + 6;
    }
  }

  // Income Breakdown Donut Chart (only when >1 category so chart adds value)
  if (model.incomeCategories.length > 1) {
    const incChart = renderDonutBreakdownChart(
      'Komposisi Pemasukan Berdasarkan Kategori Input Anda',
      model.incomeCategories,
      ['#1B4332', '#059669', '#0D9488', '#B58328', '#0284C7', '#64748B']
    );
    if (incChart) {
      const chH = 48;
      if (y + chH > pageH - 18) {
        doc.addPage();
        y = 18;
      }
      doc.addImage(incChart, 'PNG', marginX, y, contentW, chH, undefined, 'FAST');
      y += chH + 6;
    }
  }

  // Real Harvest Chart + Drying visual strip (only when farmer actually logged harvests)
  if (model.harvests.length > 0) {
    const harvestMonths = model.monthlySeries.filter((m) => m.cherryKg > 0 || m.greenBeanKg > 0);
    if (harvestMonths.length > 0) {
      const hChart = renderGroupedBarChart({
        title: 'Tren Tonase Panen Bulanan (Cherry vs Green Bean 12,5% KA)',
        labels: harvestMonths.map((m) => m.label),
        seriesA: {
          name: 'Cherry Segar (kg)',
          color: '#9B2226',
          values: harvestMonths.map((m) => m.cherryKg),
        },
        seriesB: {
          name: 'Green Bean (kg)',
          color: '#1B4332',
          values: harvestMonths.map((m) => m.greenBeanKg),
        },
        unit: 'kg',
      });
      if (hChart) {
        const chH = 54;
        if (y + chH > pageH - 22) {
          doc.addPage();
          y = 18;
        }
        doc.addImage(hChart, 'PNG', marginX, y, contentW, chH, undefined, 'FAST');
        y += chH + 5;
      }
    }

    // Small visual banner highlighting farmer's real harvest conversion
    if (y + 24 > pageH - 18) {
      doc.addPage();
      y = 18;
    }
    doc.setFillColor(...BRAND_CREAM);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(marginX, y, contentW, 22, 2, 2, 'FD');
    if (dryingData) {
      doc.addImage(dryingData, 'JPEG', marginX + 2.5, y + 2.5, 29, 17, undefined, 'FAST');
    }
    const hx = dryingData ? marginX + 35 : marginX + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...BRAND_DARK);
    doc.text('Ringkasan Hasil Panen Nyata Petani', hx, y + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(
      `Total Panen: ${model.totals.harvestCount} kali · Cherry Segar: ${formatNumber(model.totals.totalCherryKg, 1)} kg · Gabah HS: ${formatNumber(model.totals.totalParchmentHsKg, 1)} kg`,
      hx,
      y + 12.5
    );
    doc.text(
      `Green Bean 12,5% KA: ${formatNumber(model.totals.totalGreenBeanKg, 1)} kg · Rata-rata Petik Merah: ${model.totals.avgRedCherryPercent}% · HPP: ${formatIdr(model.totals.hppPerKgGreenBean)}/kg`,
      hx,
      y + 17.5
    );
    y += 27;
  }

  // Real Category Summary Table
  if (model.incomeCategories.length > 0 || model.expenseCategories.length > 0) {
    y = drawSectionHeading(doc, 'Ringkasan Arus Kas per Kategori (Data Input Real)', y, marginX);
    const catBody = [
      ...model.incomeCategories.map((c) => ['Pemasukan', c.category, `${c.count}x`, `${c.sharePercent}%`, formatIdr(c.totalIdr)]),
      ...model.expenseCategories.map((c) => ['Pengeluaran', c.category, `${c.count}x`, `${c.sharePercent}%`, formatIdr(c.totalIdr)]),
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Jenis', 'Kategori', 'Frekuensi', 'Porsi', 'Total (Rp)']],
      body: catBody,
      styles: { fontSize: 8, cellPadding: 2.5, textColor: SLATE_TEXT },
      headStyles: { fillColor: BRAND_GREEN, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY(doc, y) + 7;
  }

  // Real Cashbook Transactions Table
  if (model.transactions.length > 0) {
    y = drawSectionHeading(doc, `Rincian Transaksi Buku Kas (${model.transactions.length} Baris)`, y, marginX);
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Tanggal', 'Jenis', 'Kategori', 'Uraian', 'Nominal (Rp)', 'Saldo (Rp)']],
      body: model.transactions.map((t) => [
        formatShortDate(t.date),
        t.type === 'income' ? 'Masuk' : 'Keluar',
        t.category,
        t.description,
        `${t.type === 'income' ? '+' : '-'}${formatIdr(t.amountIdr)}`,
        formatIdr(t.runningBalanceIdr),
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.2, textColor: SLATE_TEXT },
      headStyles: { fillColor: BRAND_DARK, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 14, halign: 'center' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.index === 4) {
          const raw = String(hookData.cell.raw || '');
          hookData.cell.styles.textColor = raw.startsWith('+') ? [21, 128, 61] : BRAND_CHERRY;
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
    });
    y = getLastAutoTableY(doc, y) + 7;
  }

  // Real Harvest Records Table
  if (model.harvests.length > 0) {
    y = drawSectionHeading(doc, `Rincian Catatan Panen (${model.harvests.length} Lot)`, y, marginX);
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Tanggal', 'Cherry (kg)', 'HS (kg)', 'GB 12,5% (kg)', 'Petik Merah', 'Proses', 'Omzet (Rp)']],
      body: model.harvests.map((h) => [
        formatShortDate(h.date),
        formatNumber(h.cherryKg, 1),
        formatNumber(h.parchmentHsKg, 1),
        formatNumber(h.greenBeanKg, 1),
        `${h.redCherryPercent}%`,
        h.processMethod,
        formatIdr(h.grossRevenueIdr),
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.2, textColor: SLATE_TEXT },
      headStyles: { fillColor: BRAND_CHERRY, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [255, 247, 247] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'center' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY(doc, y) + 5;
  }

  // Optional real fertilization summary note (only if logged)
  if (model.fertilizationsSummary.count > 0) {
    if (y + 12 > pageH - 18) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Catatan pendukung pemupukan pada periode ini: ${model.fertilizationsSummary.count} aplikasi (${formatNumber(model.fertilizationsSummary.totalKg, 1)} kg, total biaya ${formatIdr(model.fertilizationsSummary.totalCostIdr)}).`,
      marginX,
      y + 3
    );
    setLastY(doc, y + 6);
  }

  // Optional PENGESAHAN LAPORAN (completely omitted if no signatories)
  drawApprovalSection(doc, approval, marginX);

  addPageFooters(
    doc,
    `Buku Pakar Kopi · Laporan Arus Kas Real · ${model.block.blockName} (${model.periodLabel})`
  );
  doc.save(`laporan_arus_kas_${model.block.blockName.replace(/\s+/g, '_')}.pdf`);
}

export async function generateResearcherReportPdf(
  model: ResearcherPdfModel,
  approval?: ReportApprovalOptions
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageW - marginX * 2;

  const logoData = await loadImageAsDataUrl('/pwa-192x192.png', 'image/png');

  // Header Banner
  doc.setFillColor(...BRAND_DARK);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setFillColor(...BRAND_GOLD);
  doc.rect(0, 30, pageW, 1.5, 'F');

  if (logoData) {
    doc.setFillColor(...BRAND_CREAM);
    doc.roundedRect(marginX, 5, 19, 19, 2.5, 2.5, 'F');
    doc.addImage(logoData, 'PNG', marginX + 1, 6, 17, 17, undefined, 'FAST');
  }

  const tx = logoData ? marginX + 24 : marginX;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`LAPORAN MONITORING RISET & KOPERASI — ${model.coopSettings.coopName.toUpperCase()}`, tx, 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(214, 240, 225);
  doc.text(
    `Periode Benchmark: ${model.benchmarkPeriodLabel}  |  Filter Spesies: ${model.speciesFilterLabel}  |  Tahun Iuran: ${model.duesYear}  |  Auto-sinkron: ${new Date(model.generatedAtIso).toLocaleString('id-ID')}`,
    tx,
    20.5
  );
  doc.text(
    `Iuran Standar: ${formatIdr(model.coopSettings.defaultMonthlyAmountIdr)}/bulan (Jatuh tempo tgl ${model.coopSettings.dueDayOfMonth})`,
    tx,
    25.5
  );

  // Executive KPI Strip
  let y = 36;
  const kpis = [
    { label: 'ANGGOTA AKTIF', value: `${model.summary.approvedMembers}/${model.summary.totalMembers}`, sub: `${model.summary.pendingMembers} tunggu · ${model.summary.suspendedMembers} beku`, color: BRAND_GREEN },
    { label: 'BLOK & LUAS LAHAN', value: `${model.summary.totalBlocks} blok`, sub: `${formatNumber(model.summary.totalAreaHa, 2)} ha (${model.summary.archivedBlocks} arsip)`, color: BRAND_GREEN },
    { label: 'TOTAL GREEN BEAN', value: `${formatNumber(model.summary.totalGreenBeanKg, 1)} kg`, sub: `Cherry: ${formatNumber(model.summary.totalCherryKg, 0)} kg`, color: BRAND_CHERRY },
    { label: 'RATA-RATA HASIL', value: `${formatNumber(model.summary.avgYieldGreenBeanKgPerHa, 0)} kg/ha`, sub: `${formatNumber(model.summary.totalTrees, 0)} pokok total`, color: BRAND_GREEN },
    { label: 'LABA BERSIH KUMULATIF', value: formatCompactRp(model.summary.totalNetProfitIdr), sub: formatIdr(model.summary.totalNetProfitIdr), color: model.summary.totalNetProfitIdr >= 0 ? BRAND_GREEN : BRAND_CHERRY },
    { label: `IURAN TERKUMPUL ${model.duesYear}`, value: formatCompactRp(model.summary.totalDuesCollectedYearIdr), sub: `${model.summary.membersWithArrearsCount} anggota nunggak`, color: BRAND_GOLD },
    { label: 'KASUS OPT AKTIF', value: String(model.summary.activeOptCases), sub: 'Lintas blok & desa', color: model.summary.activeOptCases > 0 ? BRAND_CHERRY : BRAND_GREEN },
  ];

  const gap = 2.5;
  const cw = (contentW - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, idx) => {
    const cx = marginX + idx * (cw + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(cx, y, cw, 18, 1.5, 1.5, 'FD');
    doc.setFillColor(...k.color);
    doc.rect(cx, y, cw, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(k.label, cx + 2.5, y + 5.2);
    doc.setFontSize(8.8);
    doc.setTextColor(...k.color);
    doc.text(k.value, cx + 2.5, y + 10.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(k.sub, cx + 2.5, y + 15.2);
  });
  y += 23;

  // Two side-by-side charts
  const chartTreat = renderGroupedBarChart({
    title: 'Rata-rata Produktivitas per Kelompok Perlakuan (kg GB/ha)',
    labels: model.treatmentSummary.map((t) => t.label.replace('Paket Agronomi ', '').replace('Petak ', '')),
    seriesA: {
      name: 'kg Green Bean / ha',
      color: '#1B4332',
      values: model.treatmentSummary.map((t) => t.avgYieldGreenBeanKgPerHa),
    },
    unit: 'kg',
  });
  const chartMembers = renderGroupedBarChart({
    title: 'Distribusi Status Verifikasi Anggota & Kepatuhan Iuran',
    labels: ['Aktif', 'Menunggu', 'Dibekukan', 'Ditolak', 'Nunggak Iuran'],
    seriesA: {
      name: 'Jumlah Anggota',
      color: '#B58328',
      values: [
        model.summary.approvedMembers,
        model.summary.pendingMembers,
        model.summary.suspendedMembers,
        model.summary.rejectedMembers,
        model.summary.membersWithArrearsCount,
      ],
    },
    unit: 'org',
  });

  if (chartTreat || chartMembers) {
    const halfW = (contentW - 4) / 2;
    const chH = 48;
    if (chartTreat) doc.addImage(chartTreat, 'PNG', marginX, y, halfW, chH, undefined, 'FAST');
    if (chartMembers) doc.addImage(chartMembers, 'PNG', marginX + halfW + 4, y, halfW, chH, undefined, 'FAST');
    y += chH + 6;
  }

  // 1. Treatment Summary Table
  y = drawSectionHeading(doc, '1. Perbandingan Kelompok Perlakuan Riset', y, marginX);
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Program Perlakuan', 'Jumlah Blok', 'Total Luas (ha)', 'Rata-rata Hasil (kg GB/ha)', 'Rata-rata Petik Merah (%)', 'Rata-rata Laba/ha (Rp)']],
    body: model.treatmentSummary.map((t) => [
      t.label,
      String(t.blockCount),
      formatNumber(t.totalAreaHa, 2),
      formatNumber(t.avgYieldGreenBeanKgPerHa, 1),
      `${t.avgRedCherryPercent}%`,
      formatIdr(t.avgNetProfitPerHa),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: SLATE_TEXT },
    headStyles: { fillColor: BRAND_GREEN, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'center' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });
  y = getLastAutoTableY(doc, y) + 7;

  // 2. Complete Blocks Detail Table
  y = drawSectionHeading(doc, `2. Detail Profil & Kinerja Seluruh Blok Kebun (${model.blocksDetail.length} Blok)`, y, marginX);
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Blok', 'Petani / Desa', 'Spesies / Kultivar', 'Luas / Pohon', 'Mdpl / Tanah / pH', 'Naungan', 'Perlakuan', 'Cherry (kg)', 'GB (kg)', 'kg/ha', 'Merah %', 'Laba Bersih', 'HPP/kg', 'OPT']],
    body:
      model.blocksDetail.length > 0
        ? model.blocksDetail.map((b) => [
            `${b.blockName}${b.isArchived ? ' (Arsip)' : ''}`,
            `${b.farmerName}\n${b.villageName}`,
            `${b.species}\n${b.cultivarName}`,
            `${formatNumber(b.areaHa, 2)} ha\n${formatNumber(b.treeCount, 0)} phn`,
            `${b.elevationMdpl} mdpl\n${b.soilType} (pH ${b.soilPh})`,
            b.shadePercent,
            b.treatmentProgram,
            formatNumber(b.totalCherryKg, 0),
            formatNumber(b.totalGreenBeanKg, 1),
            formatNumber(b.yieldGreenBeanKgPerHa, 0),
            `${b.avgRedCherryPercent}%`,
            formatIdr(b.netProfitIdr),
            formatIdr(b.hppPerKgGreenBean),
            String(b.activeOptCount),
          ])
        : [['Belum ada blok kebun terdaftar pada filter ini.', '', '', '', '', '', '', '', '', '', '', '', '', '']],
    styles: { fontSize: 6.4, cellPadding: 1.8, textColor: SLATE_TEXT, overflow: 'linebreak' },
    headStyles: { fillColor: BRAND_DARK, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
      9: { halign: 'right', fontStyle: 'bold' },
      10: { halign: 'center' },
      11: { halign: 'right' },
      12: { halign: 'right' },
      13: { halign: 'center' },
    },
  });
  y = getLastAutoTableY(doc, y) + 7;

  // 3. Members Directory
  y = drawSectionHeading(doc, `3. Daftar Anggota & Status Verifikasi (${model.membersDetail.length} Anggota)`, y, marginX);
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Nama', 'Email', 'Desa', 'Kelompok Tani', 'Peran', 'Status', `Tunggak ${model.duesYear}`, 'Catatan / Alasan']],
    body: model.membersDetail.map((m) => [
      m.name,
      m.email,
      m.villageName,
      m.farmerGroup,
      m.roleLabel,
      m.statusLabel,
      m.overdueMonthsCount > 0 ? `${m.overdueMonthsCount} bln` : '0',
      m.rejectionReason || '-',
    ]),
    styles: { fontSize: 6.9, cellPadding: 1.9, textColor: SLATE_TEXT },
    headStyles: { fillColor: BRAND_GREEN, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      6: { halign: 'center' },
    },
  });
  y = getLastAutoTableY(doc, y) + 7;

  // 4. Dues Matrix
  y = drawSectionHeading(doc, `4. Matriks Iuran Kas Bulanan Anggota (Jan–Des ${model.duesYear}) — L=Lunas, B=Dibebaskan, !=Tunggak, ·=Belum`, y, marginX);
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Anggota', 'Desa', ...MONTH_FULL_ID.map((m) => m.slice(0, 3)), 'L', 'B', '!', 'Total Dibayar']],
    body:
      model.duesMatrix.length > 0
        ? model.duesMatrix.map((d) => [
            d.name,
            d.villageName,
            ...d.months.map((st) => (st === 'paid' ? 'L' : st === 'waived' ? 'B' : st === 'overdue' ? '!' : '·')),
            String(d.paidCount),
            String(d.waivedCount),
            String(d.overdueCount),
            formatIdr(d.totalPaidIdr),
          ])
        : [['Belum ada anggota petani binaan.', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']],
    styles: { fontSize: 6.6, cellPadding: 1.6, textColor: SLATE_TEXT, halign: 'center' },
    headStyles: { fillColor: BRAND_DARK, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'left', cellWidth: 42 },
      1: { halign: 'left', cellWidth: 28 },
      17: { halign: 'right', fontStyle: 'bold', cellWidth: 26 },
    },
  });
  y = getLastAutoTableY(doc, y) + 7;

  // 5. Active OPT Cases Cross-Village
  y = drawSectionHeading(doc, `5. Daftar Kasus OPT Aktif Lintas Desa (${model.optCases.length} Kasus)`, y, marginX);
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Tanggal', 'Target OPT', 'Blok', 'Desa', 'Keparahan', 'Skor Bukti', 'Pohon', 'Status', 'Tindakan', 'Cek Ulang']],
    body:
      model.optCases.length > 0
        ? model.optCases.map((c) => [
            formatShortDate(c.date),
            c.targetName,
            c.blockName,
            c.villageName,
            c.severity,
            `${c.evidenceScore}%`,
            String(c.affectedTreesCount),
            c.status,
            c.actionTaken,
            c.recheckDate === '-' ? '-' : formatShortDate(c.recheckDate),
          ])
        : [['Tidak ada kasus OPT aktif tercatat.', '', '', '', '', '', '', '', '', '']],
    styles: { fontSize: 6.8, cellPadding: 1.9, textColor: SLATE_TEXT },
    headStyles: { fillColor: BRAND_CHERRY, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [255, 247, 247] },
    columnStyles: {
      5: { halign: 'center' },
      6: { halign: 'center' },
    },
  });
  y = getLastAutoTableY(doc, y) + 7;

  // 6. Announcements Summary
  if (model.announcements.length > 0) {
    y = drawSectionHeading(doc, `6. Rekap Pengumuman Koperasi (${model.announcements.length})`, y, marginX);
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Judul', 'Kategori', 'Sasaran Poktan', 'Tanggal', 'Lokasi', 'Isi']],
      body: model.announcements.map((a) => [a.title, a.category, a.targetGroup, a.eventDate, a.location, a.body]),
      styles: { fontSize: 6.8, cellPadding: 1.9, textColor: SLATE_TEXT, overflow: 'linebreak' },
      headStyles: { fillColor: BRAND_GREEN, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = getLastAutoTableY(doc, y) + 4;
  }

  // Ensure lastY tracks correctly even if announcements was skipped
  if (y > pageH - 12) {
    setLastY(doc, pageH - 12);
  }

  // Optional PENGESAHAN LAPORAN (omitted completely if empty)
  drawApprovalSection(doc, approval, marginX);

  addPageFooters(
    doc,
    `Buku Pakar Kopi · Laporan Monitoring Riset & Koperasi (${model.coopSettings.coopName}) · Periode ${model.benchmarkPeriodLabel}`
  );
  doc.save(`laporan_riset_${model.coopSettings.coopName.replace(/\s+/g, '_')}_${model.duesYear}.pdf`);
}
