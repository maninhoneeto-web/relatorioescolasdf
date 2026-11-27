import jsPDF from 'jspdf';
import {
  AppSettings,
  AttachmentItem,
  DiagramItem,
  PhotoItem,
  Report,
  School,
  TechnicalRecord,
} from '../types';
import { api, blobToDataUrl, fetchPrivateBlob } from './api';
import { renderDiagramToDataUrl } from './diagramRenderer';

export type PdfExportMode =
  | 'completo'
  | 'individual_escola'
  | 'consolidado'
  | 'fotografico'
  | 'tecnica'
  | 'anexos';

export interface PdfGenerationInput {
  mode: PdfExportMode;
  report?: Report | null;
  schools: School[];
  selectedSchoolIds: string[];
  photos: PhotoItem[];
  diagrams: DiagramItem[];
  attachments: AttachmentItem[];
  selectedAttachmentIds: string[];
  technicalBySchool: Record<string, TechnicalRecord[]>;
  settings: AppSettings;
}

interface TocEntry {
  title: string;
  page: number;
  level: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [11, 30, 54];
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [11, 30, 54];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function drawInstitutionalEmblem(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  primaryRgb: [number, number, number],
  accentRgb: [number, number, number]
) {
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.7);
  doc.circle(cx, cy, radius, 'S');

  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.circle(cx, cy, radius * 0.65, 'S');

  // Crosshair geometric lines
  doc.line(cx - radius, cy, cx - radius * 0.35, cy);
  doc.line(cx + radius * 0.35, cy, cx + radius, cy);
  doc.line(cx, cy - radius, cx, cy - radius * 0.35);
  doc.line(cx, cy + radius * 0.35, cx, cy + radius);

  doc.setFillColor(...accentRgb);
  doc.circle(cx, cy, radius * 0.18, 'F');
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'table' | 'img';
  text?: string;
  orderedIndex?: number;
  rows?: string[][];
  hasHeader?: boolean;
  imgSrc?: string;
  imgPhotoId?: string;
  caption?: string;
}

function parseHtmlBlocks(html: string): ParsedBlock[] {
  const container = document.createElement('div');
  container.innerHTML = html || '';
  const blocks: ParsedBlock[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: 'p', text: t });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1') {
      blocks.push({ kind: 'h1', text: el.innerText.trim() });
    } else if (tag === 'h2') {
      blocks.push({ kind: 'h2', text: el.innerText.trim() });
    } else if (tag === 'h3') {
      blocks.push({ kind: 'h3', text: el.innerText.trim() });
    } else if (tag === 'ul') {
      el.querySelectorAll(':scope > li').forEach((li) => {
        const t = (li as HTMLElement).innerText.trim();
        if (t) blocks.push({ kind: 'li', text: t });
      });
    } else if (tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) => {
        const t = (li as HTMLElement).innerText.trim();
        if (t) blocks.push({ kind: 'li', text: t, orderedIndex: idx + 1 });
      });
    } else if (tag === 'table') {
      const rows: string[][] = [];
      let hasHeader = false;
      el.querySelectorAll('tr').forEach((tr, rIdx) => {
        const cells: string[] = [];
        const ths = tr.querySelectorAll('th');
        if (rIdx === 0 && ths.length > 0) hasHeader = true;
        tr.querySelectorAll('th, td').forEach((cell) => {
          cells.push((cell as HTMLElement).innerText.trim());
        });
        if (cells.length > 0) rows.push(cells);
      });
      if (rows.length > 0) blocks.push({ kind: 'table', rows, hasHeader });
    } else if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      const photoId = el.getAttribute('data-photo-id') || undefined;
      const alt = el.getAttribute('alt') || '';
      if (src || photoId) {
        blocks.push({ kind: 'img', imgSrc: src, imgPhotoId: photoId, caption: alt });
      }
    } else if (tag === 'figure') {
      const img = el.querySelector('img');
      const cap = el.querySelector('figcaption');
      if (img) {
        const src = img.getAttribute('src') || '';
        const photoId = img.getAttribute('data-photo-id') || undefined;
        if (src || photoId) {
          blocks.push({
            kind: 'img',
            imgSrc: src,
            imgPhotoId: photoId,
            caption: cap?.innerText.trim() || img.getAttribute('alt') || '',
          });
        }
      }
    } else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
      const hasRichChild = el.querySelector('img, table, figure');
      if (hasRichChild) {
        el.childNodes.forEach(walk);
      } else {
        const t = el.innerText.trim();
        if (t) blocks.push({ kind: 'p', text: t });
      }
    } else {
      el.childNodes.forEach(walk);
    }
  };

  container.childNodes.forEach(walk);
  return blocks;
}

interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
  format: 'JPEG' | 'PNG';
}

async function rasterizeDataUrlForPdf(
  rawDataUrl: string,
  preferPng = false
): Promise<LoadedPdfImage | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 800;
      const h = img.naturalHeight || 600;
      try {
        const maxDim = 1800;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: rawDataUrl,
            width: w,
            height: h,
            format: preferPng ? 'PNG' : 'JPEG',
          });
          return;
        }
        if (!preferPng) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, cw, ch);
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const outFmt: 'JPEG' | 'PNG' = preferPng ? 'PNG' : 'JPEG';
        const outUrl = canvas.toDataURL(preferPng ? 'image/png' : 'image/jpeg', 0.9);
        resolve({ dataUrl: outUrl, width: cw, height: ch, format: outFmt });
      } catch {
        resolve({
          dataUrl: rawDataUrl,
          width: w,
          height: h,
          format: preferPng ? 'PNG' : 'JPEG',
        });
      }
    };
    img.onerror = () => resolve(null);
    img.src = rawDataUrl;
  });
}

async function loadPhotoDataUrl(
  photoId: string,
  cache: Map<string, LoadedPdfImage>
): Promise<LoadedPdfImage | null> {
  if (cache.has(photoId)) return cache.get(photoId)!;
  try {
    const blob = await fetchPrivateBlob(api.photos.contentUrl(photoId));
    const rawDataUrl = await blobToDataUrl(blob);
    const entry = await rasterizeDataUrlForPdf(rawDataUrl, blob.type.includes('png'));
    if (entry) cache.set(photoId, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function generateInstitutionalPdf(input: PdfGenerationInput): Promise<{
  blob: Blob;
  filename: string;
  pageCount: number;
  saveFile: () => void;
}> {
  const {
    mode,
    report,
    schools,
    selectedSchoolIds,
    photos,
    diagrams,
    attachments,
    selectedAttachmentIds,
    technicalBySchool,
    settings,
  } = input;

  const fmt = report?.formatting;
  const format = fmt?.pageFormat || settings.pageFormat || 'a4';
  const orientation = fmt?.pageOrientation || settings.pageOrientation || 'portrait';

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginLeft = fmt?.marginLeftMm ?? 20;
  const marginRight = fmt?.marginRightMm ?? 20;
  const marginTop = fmt?.marginTopMm ?? 22;
  const marginBottom = fmt?.marginBottomMm ?? 20;
  const contentWidth = pageWidth - marginLeft - marginRight;

  const primaryColor = fmt?.primaryColor || settings.primaryColor || '#0B1E36';
  const secondaryColor = fmt?.secondaryColor || settings.secondaryColor || '#1D5FD6';
  const primaryRgb = hexToRgb(primaryColor);
  const accentRgb = hexToRgb(secondaryColor);

  const headerText = fmt?.headerText || settings.headerText || 'RELATÓRIO 360 DF · Projeto DF360';
  const footerText = fmt?.footerText || settings.footerText || 'Documentação Técnica Institucional';

  const modeLabels: Record<PdfExportMode, string> = {
    completo: report?.title || settings.reportName || 'RELATÓRIO 360 DF',
    individual_escola: 'Relatório Técnico Individual de Unidade Escolar',
    consolidado: 'Relatório Técnico Consolidado de Unidades Escolares',
    fotografico: 'Caderno de Registro Fotográfico',
    tecnica: 'Dossiê de Documentação Técnica de Campo',
    anexos: 'Caderno de Anexos e Documentos Complementares',
  };

  const coverTitle = report?.cover.reportTitle || settings.reportName || 'RELATÓRIO 360 DF';
  const coverProject =
    report?.cover.projectName ||
    settings.projectTitle ||
    'Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE';
  const coverSubtitle = report?.cover.subtitle || modeLabels[mode];
  const coverRegion = report?.cover.region || settings.defaultRegion || 'Recanto das Emas – DF';
  const coverPeriod = report?.cover.executionPeriod || settings.executionPeriod || 'Não especificado';
  const coverLead = report?.cover.technicalLead || settings.defaultTechnicalLead || 'Não especificado';
  const coverBody = report?.cover.responsibleBody || settings.responsibleBody || '';
  const coverDate =
    report?.cover.emissionDate || new Date().toLocaleDateString('pt-BR');
  const coverTemplate = report?.cover.coverTemplate || settings.coverTemplate || 'executivo';

  const photoCache = new Map<string, LoadedPdfImage>();
  const tocEntries: TocEntry[] = [];

  // ============ PAGE 1: COVER ============
  if (coverTemplate === 'executivo') {
    doc.setFillColor(...primaryRgb);
    doc.rect(0, 0, pageWidth, 88, 'F');

    doc.setFillColor(...accentRgb);
    doc.rect(0, 88, pageWidth, 3, 'F');

    drawInstitutionalEmblem(doc, marginLeft + 11, 28, 10, [255, 255, 255], [147, 197, 253]);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text(coverTitle, marginLeft + 27, 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(203, 213, 225);
    doc.text(settings.subtitle || 'GESTÃO, DOCUMENTAÇÃO E RELATÓRIOS TÉCNICOS', marginLeft + 27, 34);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    const projLines = doc.splitTextToSize(coverProject, contentWidth);
    doc.text(projLines, marginLeft, 56);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    const subLines = doc.splitTextToSize(coverSubtitle, contentWidth);
    doc.text(subLines, marginLeft, 114);
  } else {
    doc.setDrawColor(...primaryRgb);
    doc.setLineWidth(1.2);
    doc.line(marginLeft, 24, pageWidth - marginRight, 24);
    drawInstitutionalEmblem(doc, marginLeft + 10, 42, 9, primaryRgb, accentRgb);

    doc.setTextColor(...primaryRgb);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text(coverTitle, marginLeft + 24, 41);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.subtitle || 'GESTÃO, DOCUMENTAÇÃO E RELATÓRIOS TÉCNICOS', marginLeft + 24, 48);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(doc.splitTextToSize(coverProject, contentWidth), marginLeft, 82);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(...accentRgb);
    doc.text(doc.splitTextToSize(coverSubtitle, contentWidth), marginLeft, 106);
  }

  // Cover Metadata Block
  const metaRows: [string, string][] = [
    ...(report?.cover.schoolName ? ([['Unidade Escolar:', report.cover.schoolName]] as [string, string][]) : []),
    ...(report?.cover.integrationStatus
      ? ([['Situação da Integração:', report.cover.integrationStatus]] as [string, string][])
      : []),
    ['Região de execução:', coverRegion],
    ['Período / Data ref.:', coverPeriod],
    ['Órgão / Coordenação:', coverBody || 'Não informado'],
    ['Responsável técnico:', coverLead],
    ['Data de emissão:', coverDate],
  ];

  const boxH = 12 + metaRows.length * 9.2;
  const metaStartY = pageHeight - boxH - 26;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginLeft, metaStartY, contentWidth, boxH, 2, 2, 'FD');

  let my = metaStartY + 10;
  for (const [k, v] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(k, marginLeft + 6, my);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(doc.splitTextToSize(v || '—', contentWidth - 52)[0], marginLeft + 52, my);
    my += 9.2;
  }

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Plataforma Institucional RELATÓRIO 360 DF', pageWidth / 2, pageHeight - 14, {
    align: 'center',
  });

  // ============ PAGE 2: PLACEHOLDER FOR TABLE OF CONTENTS ============
  doc.addPage();
  const tocPageNumber = doc.getNumberOfPages();

  // Helper cursor state for body pages
  doc.addPage();
  let cursorY = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - marginBottom) {
      doc.addPage();
      cursorY = marginTop;
    }
  };

  const addSectionHeading = (title: string, level = 1, forcePageBreak = false) => {
    if (forcePageBreak && cursorY > marginTop + 2) {
      doc.addPage();
      cursorY = marginTop;
    } else {
      ensureSpace(16);
    }

    const currentPage = doc.getNumberOfPages();
    tocEntries.push({ title, page: currentPage, level });

    if (level === 1) {
      doc.setFillColor(...primaryRgb);
      doc.rect(marginLeft, cursorY, 3, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(...primaryRgb);
      const lines = doc.splitTextToSize(title, contentWidth - 6);
      doc.text(lines, marginLeft + 6, cursorY + 5);
      cursorY += lines.length * 6 + 4;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(marginLeft, cursorY - 1.5, pageWidth - marginRight, cursorY - 1.5);
      cursorY += 3;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...accentRgb);
      const lines = doc.splitTextToSize(title, contentWidth);
      doc.text(lines, marginLeft, cursorY + 4);
      cursorY += lines.length * 5.2 + 3;
    }
  };

  const drawParagraph = (text: string, fontSize = fmt?.fontSizePt || 10.5, bold = false) => {
    if (!text.trim()) return;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(30, 41, 59);
    const lineHeight = fontSize * 0.42 * ((fmt?.lineSpacing || 1.4) / 1.4);
    const lines = doc.splitTextToSize(text, contentWidth);
    for (const line of lines) {
      ensureSpace(lineHeight + 1);
      doc.text(line, marginLeft, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 2.2;
  };

  const drawTable = (rows: string[][], hasHeader = true) => {
    if (rows.length === 0) return;
    const colCount = Math.max(...rows.map((r) => r.length));
    const colWidth = contentWidth / colCount;
    const padX = 2.2;
    const padY = 2.2;

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      const isHeader = hasHeader && rIdx === 0;
      doc.setFont('helvetica', isHeader ? 'bold' : 'normal');
      doc.setFontSize(8.8);

      const cellLines = row.map((cell) => doc.splitTextToSize(cell || '—', colWidth - padX * 2));
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowHeight = maxLines * 4.1 + padY * 2;

      ensureSpace(rowHeight + 1);

      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const x = marginLeft + cIdx * colWidth;
        if (isHeader) {
          doc.setFillColor(...primaryRgb);
          doc.rect(x, cursorY, colWidth, rowHeight, 'F');
          doc.setTextColor(255, 255, 255);
        } else {
          doc.setFillColor(rIdx % 2 === 0 ? 255 : 248, rIdx % 2 === 0 ? 255 : 250, rIdx % 2 === 0 ? 255 : 252);
          doc.rect(x, cursorY, colWidth, rowHeight, 'FD');
          doc.setTextColor(30, 41, 59);
        }
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.rect(x, cursorY, colWidth, rowHeight, 'S');

        const lines = cellLines[cIdx] || [''];
        let ty = cursorY + padY + 3.2;
        for (const l of lines) {
          doc.text(l, x + padX, ty);
          ty += 4.1;
        }
      }
      cursorY += rowHeight;
    }
    cursorY += 4;
  };

  const drawInlineImage = async (imgData: LoadedPdfImage, caption: string) => {
    const maxBoxW = contentWidth;
    const maxBoxH = 95;
    const ratio = imgData.width / imgData.height;
    let drawW = maxBoxW - 6;
    let drawH = drawW / ratio;
    if (drawH > maxBoxH) {
      drawH = maxBoxH;
      drawW = drawH * ratio;
    }
    const capLines = caption ? doc.splitTextToSize(caption, contentWidth - 8).slice(0, 2) : [];
    const capH = capLines.length > 0 ? capLines.length * 4.5 + 4 : 0;
    const totalH = drawH + capH + 6;
    ensureSpace(totalH + 2);

    const frameY = cursorY;
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(marginLeft, frameY, contentWidth, drawH + capH + 4, 'FD');

    const ox = marginLeft + (contentWidth - drawW) / 2;
    const oy = frameY + 2;
    doc.addImage(imgData.dataUrl, imgData.format, ox, oy, drawW, drawH);

    if (capLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(capLines, marginLeft + contentWidth / 2, frameY + drawH + 7, { align: 'center' });
    }
    cursorY += totalH + 2;
  };

  const drawPhotoGrid = async (
    entries: { photo: PhotoItem; caption: string }[],
    cols: number
  ) => {
    if (entries.length === 0) {
      drawParagraph('Nenhuma fotografia vinculada a esta seção.');
      return;
    }

    const gap = 5;
    const cellW = (contentWidth - gap * (cols - 1)) / cols;
    const imgH = cols === 1 ? 110 : cols === 2 ? 62 : 46;
    const captionBlockH = 16;
    const rowH = imgH + captionBlockH + 4;

    for (let i = 0; i < entries.length; i += cols) {
      ensureSpace(rowH);
      const slice = entries.slice(i, i + cols);

      for (let j = 0; j < slice.length; j++) {
        const { photo, caption } = slice[j];
        const x = marginLeft + j * (cellW + gap);
        const y = cursorY;

        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.rect(x, y, cellW, imgH + captionBlockH, 'FD');

        const imgData = await loadPhotoDataUrl(photo.id, photoCache);
        if (imgData) {
          const ratio = imgData.width / imgData.height;
          let drawW = cellW - 4;
          let drawH = drawW / ratio;
          if (drawH > imgH - 4) {
            drawH = imgH - 4;
            drawW = drawH * ratio;
          }
          const ox = x + (cellW - drawW) / 2;
          const oy = y + (imgH - drawH) / 2;
          doc.addImage(imgData.dataUrl, imgData.format, ox, oy, drawW, drawH);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        const capLines = doc.splitTextToSize(
          caption || photo.caption || photo.title || 'Registro fotográfico',
          cellW - 4
        ).slice(0, 2);
        doc.text(capLines, x + 2, y + imgH + 4);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(100, 116, 139);
        const meta = [photo.category, photo.capturedDate].filter(Boolean).join(' · ');
        doc.text(doc.splitTextToSize(meta, cellW - 4)[0] || '', x + 2, y + imgH + 12.5);
      }
      cursorY += rowH + 3;
    }
  };

  // ============ CONTENT RENDERING BY MODE ============
  const targetSchools =
    selectedSchoolIds.length > 0
      ? schools.filter((s) => selectedSchoolIds.includes(s.id))
      : schools;

  if (mode === 'completo' && report) {
    for (const sec of report.sections) {
      addSectionHeading(sec.title, 1, sec.pageBreakBefore);

      if (sec.contentHtml) {
        const blocks = parseHtmlBlocks(sec.contentHtml);
        for (const b of blocks) {
          if (b.kind === 'h1') addSectionHeading(b.text || '', 2);
          else if (b.kind === 'h2' || b.kind === 'h3') drawParagraph(b.text || '', 11, true);
          else if (b.kind === 'li') {
            const prefix = b.orderedIndex ? `${b.orderedIndex}. ` : '• ';
            drawParagraph(`${prefix}${b.text || ''}`);
          } else if (b.kind === 'table' && b.rows) {
            drawTable(b.rows, b.hasHeader);
          } else if (b.kind === 'img') {
            const srcPhotoId =
              b.imgPhotoId ||
              b.imgSrc?.match(/\/api\/photos\/([^/?#]+)\/content/)?.[1];
            if (srcPhotoId) {
              const pObj = photos.find((p) => p.id === srcPhotoId);
              const imgData = await loadPhotoDataUrl(srcPhotoId, photoCache);
              if (imgData) {
                await drawInlineImage(imgData, b.caption || pObj?.caption || pObj?.title || '');
              }
            } else if (b.imgSrc && b.imgSrc.startsWith('data:image/')) {
              const imgData = await rasterizeDataUrlForPdf(
                b.imgSrc,
                b.imgSrc.startsWith('data:image/png')
              );
              if (imgData) {
                await drawInlineImage(imgData, b.caption || '');
              }
            }
          } else if (b.text) {
            drawParagraph(b.text);
          }
        }
      }

      if (sec.layoutType === 'photo_grid' && sec.photoEntries && sec.photoEntries.length > 0) {
        const cols =
          sec.photoLayout === 'custom'
            ? Math.max(1, Math.min(4, sec.customGridCols || 2))
            : sec.photoLayout === '1'
            ? 1
            : sec.photoLayout === '3'
            ? 3
            : sec.photoLayout === '4'
            ? 2
            : 2;
        const resolved = await Promise.all(
          sec.photoEntries.map(async (e) => {
            const p = photos.find((x) => x.id === e.photoId);
            if (p) return { photo: p, caption: e.caption || p.caption };
            // Fallback placeholder PhotoItem if metadata list wasn't refreshed yet
            const fallbackPhoto: PhotoItem = {
              id: e.photoId,
              schoolId: null,
              reportId: report.id,
              category: 'Registro fotográfico',
              title: e.caption || 'Fotografia',
              caption: e.caption || 'Registro fotográfico',
              technicalDescription: '',
              capturedDate: '',
              location: '',
              mimeType: 'image/jpeg',
              width: 0,
              height: 0,
              fileSize: 0,
              createdAt: '',
            };
            return { photo: fallbackPhoto, caption: e.caption || 'Registro fotográfico' };
          })
        );
        await drawPhotoGrid(resolved, cols);
      }

      if (sec.layoutType === 'diagram' && sec.diagramId) {
        const diag = diagrams.find((d) => d.id === sec.diagramId);
        if (diag) {
          const rendered = await renderDiagramToDataUrl(diag);
          const ratio = rendered.width / rendered.height;
          const drawW = contentWidth;
          const drawH = Math.min(130, drawW / ratio);
          ensureSpace(drawH + 12);
          doc.addImage(rendered.dataUrl, 'PNG', marginLeft, cursorY, drawW, drawH);
          cursorY += drawH + 4;
          drawParagraph(`Diagrama: ${diag.title}`, 9, true);
        }
      }
    }
  } else if (mode === 'individual_escola' || mode === 'consolidado') {
    if (targetSchools.length === 0) {
      addSectionHeading('Unidades Escolares', 1);
      drawParagraph('Nenhuma unidade escolar selecionada ou cadastrada para exportação.');
    } else {
      addSectionHeading('1. Quadro Resumo das Unidades Escolares', 1);
      drawTable([
        ['Unidade Escolar', 'Região', 'Situação dos Serviços', 'Integração CIADE', 'Câm. Exist.', 'Câm. Integr.'],
        ...targetSchools.map((s) => [
          s.name,
          s.region,
          s.serviceStatus,
          s.integrationStatus,
          String(s.existingCameras),
          String(s.integratedCameras),
        ]),
      ]);

      for (let i = 0; i < targetSchools.length; i++) {
        const s = targetSchools[i];
        addSectionHeading(`${i + 2}. ${s.name}`, 1, i > 0);
        drawTable(
          [
            ['Campo', 'Informação Registrada'],
            ['Endereço', s.address || 'Não informado'],
            ['Região Administrativa', s.region],
            ['Responsável pela Unidade', s.unitManager || 'Não informado'],
            ['Responsável Técnico', s.technicalLead || 'Não informado'],
            ['Período', `${s.startDate || '—'} a ${s.endDate || '—'}`],
            ['Câmeras Existentes / Integradas', `${s.existingCameras} existentes / ${s.integratedCameras} integradas`],
            ['Quantidade de Equipamentos', String(s.equipmentCount)],
            ['Situação dos Serviços', s.serviceStatus],
            ['Situação da Integração', s.integrationStatus],
          ],
          true
        );

        if (s.observations) {
          drawParagraph(`Observações gerais: ${s.observations}`);
        }

        const records = (technicalBySchool[s.id] || []).filter(
          (r) => r.confirmed || r.description.trim() !== ''
        );
        addSectionHeading(`Atividades Técnicas Documentadas – ${s.name}`, 2);
        if (records.length === 0) {
          drawParagraph('Nenhuma atividade técnica confirmada ou descrita até o momento.');
        } else {
          drawTable(
            [
              ['Atividade Técnica', 'Status', 'Descrição / Observações'],
              ...records.map((r) => [
                r.title,
                r.confirmed ? 'Confirmada pelo resp. técnico' : 'Em levantamento / Pendente',
                [r.description, r.observations].filter(Boolean).join(' — ') || 'Sem descrição',
              ]),
            ],
            true
          );
        }

        const schoolPhotos = photos.filter((p) => p.schoolId === s.id);
        if (schoolPhotos.length > 0) {
          addSectionHeading(`Registro Fotográfico – ${s.name}`, 2);
          await drawPhotoGrid(
            schoolPhotos.map((p) => ({ photo: p, caption: p.caption || p.title })),
            2
          );
        }
      }
    }
  } else if (mode === 'fotografico') {
    const filteredPhotos =
      selectedSchoolIds.length > 0
        ? photos.filter((p) => p.schoolId !== null && selectedSchoolIds.includes(p.schoolId))
        : photos;

    const cols = Number(settings.photoGridTemplate || 2);
    const groupedBySchool = new Map<string, PhotoItem[]>();
    for (const p of filteredPhotos) {
      const key = p.schoolId || 'geral';
      const list = groupedBySchool.get(key) || [];
      list.push(p);
      groupedBySchool.set(key, list);
    }

    if (filteredPhotos.length === 0) {
      addSectionHeading('Registro Fotográfico', 1);
      drawParagraph('Nenhuma fotografia cadastrada para os filtros selecionados.');
    } else {
      let idx = 1;
      for (const [schoolId, schoolPhotos] of groupedBySchool.entries()) {
        const schoolName = schools.find((s) => s.id === schoolId)?.name || 'Unidade Escolar';
        addSectionHeading(`${idx}. ${schoolName}`, 1, idx > 1);
        await drawPhotoGrid(
          schoolPhotos.map((p) => ({
            photo: p,
            caption: [p.caption || p.title, p.technicalDescription].filter(Boolean).join(' — '),
          })),
          cols === 1 ? 1 : cols === 3 ? 3 : 2
        );
        idx++;
      }
    }
  } else if (mode === 'tecnica') {
    if (targetSchools.length === 0) {
      addSectionHeading('Documentação Técnica', 1);
      drawParagraph('Nenhuma unidade escolar selecionada.');
    } else {
      for (let i = 0; i < targetSchools.length; i++) {
        const s = targetSchools[i];
        addSectionHeading(`${i + 1}. Documentação Técnica – ${s.name}`, 1, i > 0);
        const records = technicalBySchool[s.id] || [];
        if (records.length === 0) {
          drawParagraph('Sem registros técnicos cadastrados para esta unidade.');
        } else {
          drawTable(
            [
              ['Atividade', 'Confirmação Técnica', 'Descrição', 'Observações'],
              ...records.map((r) => [
                r.title,
                r.confirmed ? 'Confirmado' : 'Não confirmado',
                r.description || '—',
                r.observations || '—',
              ]),
            ],
            true
          );
        }
      }
    }
  } else if (mode === 'anexos') {
    const targetAttachments =
      selectedAttachmentIds.length > 0
        ? attachments.filter((a) => selectedAttachmentIds.includes(a.id))
        : attachments;

    addSectionHeading('1. Relação de Documentos e Anexos', 1);
    if (targetAttachments.length === 0) {
      drawParagraph('Nenhum anexo selecionado para exportação.');
    } else {
      drawTable(
        [
          ['Documento', 'Categoria', 'Unidade Escolar', 'Descrição', 'Data'],
          ...targetAttachments.map((a) => [
            a.name,
            a.category,
            schools.find((s) => s.id === a.schoolId)?.name || 'Geral / Projeto',
            a.description || '—',
            a.createdAt.slice(0, 10),
          ]),
        ],
        true
      );
    }

    if (diagrams.length > 0) {
      addSectionHeading('2. Diagramas Técnicos Cadastrados', 1, true);
      for (const diag of diagrams) {
        const rendered = await renderDiagramToDataUrl(diag);
        const ratio = rendered.width / rendered.height;
        const drawW = contentWidth;
        const drawH = Math.min(125, drawW / ratio);
        ensureSpace(drawH + 14);
        drawParagraph(diag.title, 11, true);
        doc.addImage(rendered.dataUrl, 'PNG', marginLeft, cursorY, drawW, drawH);
        cursorY += drawH + 8;
      }
    }
  }

  // ============ POPULATE TABLE OF CONTENTS ON PAGE 2 ============
  doc.setPage(tocPageNumber);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...primaryRgb);
  doc.text('SUMÁRIO', marginLeft, marginTop);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.line(marginLeft, marginTop + 3, pageWidth - marginRight, marginTop + 3);

  let tocY = marginTop + 13;
  for (const entry of tocEntries) {
    if (tocY > pageHeight - marginBottom - 6) break;
    const indent = entry.level > 1 ? 6 : 0;
    doc.setFont('helvetica', entry.level === 1 ? 'bold' : 'normal');
    doc.setFontSize(entry.level === 1 ? 10 : 9.2);
    doc.setTextColor(entry.level === 1 ? 15 : 71, entry.level === 1 ? 23 : 85, entry.level === 1 ? 42 : 105);

    const maxLabel = contentWidth - indent - 18;
    const label = doc.splitTextToSize(entry.title, maxLabel)[0] || entry.title;
    doc.text(label, marginLeft + indent, tocY);

    doc.setFont('helvetica', 'normal');
    doc.text(String(entry.page), pageWidth - marginRight, tocY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginLeft + indent, tocY + 1.5, pageWidth - marginRight, tocY + 1.5);
    tocY += 7.5;
  }

  // ============ HEADERS, FOOTERS & PAGE NUMBERS ON ALL CONTENT PAGES ============
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);

    // Header
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(headerText, marginLeft, 12);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginLeft, 14.5, pageWidth - marginRight, 14.5);

    // Footer
    doc.line(marginLeft, pageHeight - 14, pageWidth - marginRight, pageHeight - 14);
    doc.text(footerText, marginLeft, pageHeight - 9);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginRight, pageHeight - 9, {
      align: 'right',
    });
  }

  const safeSlug = coverSubtitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);

  const filename = `relatorio-360-df-${safeSlug || 'documento'}.pdf`;

  return {
    blob: doc.output('blob'),
    filename,
    pageCount: totalPages,
    saveFile: () => doc.save(filename),
  };
}
