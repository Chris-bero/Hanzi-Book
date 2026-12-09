import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { repository } from '../storage/db';
import {
  BlankSheetConfig,
  ExportRecord,
  resolveWorkbookPalette,
  WorkbookSettings,
  DEFAULT_WORKBOOK_SETTINGS,
} from '../types/workbook';
import { getPageDimensionsMm, renderGridGuidelinePngBytes } from './layoutPagination';

export interface BlankSheetLayout {
  widthMm: number;
  heightMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  boxesPerRow: number;
  rowsPerPage: number;
  totalBoxesPerPage: number;
  totalBoxesAllPages: number;
  boxSizeMm: number;
  boxGapMm: number;
  rowGapMm: number;
  noteLineHeightMm: number;
  pageCount: number;
}

export interface BlankExportProgress {
  current: number;
  total: number;
  message: string;
}

const MM_TO_TWIP = 56.6929133858;
const MM_TO_PX = 96 / 25.4;

function mmToTwip(mm: number): number {
  return Math.round(mm * MM_TO_TWIP);
}

function mmToPx(mm: number): number {
  return Math.round(mm * MM_TO_PX);
}

function cleanHex(hex: string, fallback = '000000'): string {
  const stripped = (hex || '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(stripped) ? stripped.toUpperCase() : fallback;
}

export function blankConfigToSettings(config: BlankSheetConfig): WorkbookSettings {
  return {
    ...DEFAULT_WORKBOOK_SETTINGS,
    pageSize: config.pageSize,
    orientation: config.orientation,
    pageMarginMm: config.pageMarginMm,
    bwPrintMode: config.bwPrintMode,
    gridBgColor: config.gridBgColor,
    accentColor: config.accentColor,
    gridBorderDarknessPct: config.gridBorderDarknessPct,
    gridBorderThickness: config.gridBorderThickness,
    gridCrosshairContrastPct: config.gridCrosshairContrastPct,
    customHeaderTitle: config.customHeaderTitle,
    showStudentInfoBar: config.showStudentInfoBar,
    customFooterText: config.customFooterText,
    gridStyle: config.gridStyle,
  };
}

export function computeBlankSheetLayout(config: BlankSheetConfig): BlankSheetLayout {
  const settingsLike = blankConfigToSettings(config);
  const dims = getPageDimensionsMm(settingsLike);

  const boxesPerRow = Math.max(10, Math.min(20, Math.round(config.boxesPerRow || 14)));
  const pageCount = Math.max(1, Math.min(10, Math.round(config.pageCount || 1)));
  const isSpaced = config.layoutMode === 'spaced';

  const boxGapMm = isSpaced ? 0.95 : 0.75;
  const rowGapMm = isSpaced ? 2.4 : 0.85;
  const noteLineHeightMm = isSpaced && config.showRowNoteLine ? 3.8 : 0;

  // Keep a small safety buffer horizontally and vertically so boxes never clip
  const availWidthMm = Math.max(80, dims.usableWidthMm - 0.8);
  const rawBoxMm = (availWidthMm - boxGapMm * (boxesPerRow - 1)) / boxesPerRow;
  const boxSizeMm = Math.max(6.5, Math.min(34, Math.floor(rawBoxMm * 100) / 100));

  const availHeightMm = Math.max(60, dims.usableHeightMm - 3.2);
  const rowUnitMm = boxSizeMm + noteLineHeightMm;
  const rowsPerPage = Math.max(
    1,
    Math.floor((availHeightMm + rowGapMm) / (rowUnitMm + rowGapMm))
  );

  const totalBoxesPerPage = boxesPerRow * rowsPerPage;

  return {
    widthMm: dims.widthMm,
    heightMm: dims.heightMm,
    usableWidthMm: dims.usableWidthMm,
    usableHeightMm: dims.usableHeightMm,
    boxesPerRow,
    rowsPerPage,
    totalBoxesPerPage,
    totalBoxesAllPages: totalBoxesPerPage * pageCount,
    boxSizeMm,
    boxGapMm,
    rowGapMm,
    noteLineHeightMm,
    pageCount,
  };
}

export function resolveBlankHeaderTitle(config: BlankSheetConfig): string {
  return config.customHeaderTitle?.trim() || 'Chinese Character Blank Practice Sheet';
}

export function resolveBlankFooterText(
  config: BlankSheetConfig,
  layout: BlankSheetLayout
): string {
  const custom = config.customFooterText?.trim();
  if (custom) return custom;
  const styleLabel =
    config.gridStyle === 'mi'
      ? 'Mi-Zi-Ge'
      : config.gridStyle === 'tian'
      ? 'Tian-Zi-Ge'
      : config.gridStyle === 'square'
      ? 'Square Frame'
      : 'Dashed Box';
  const modeLabel = config.layoutMode === 'spaced' ? 'Spaced Practice Rows' : 'Continuous Grid';
  return `${styleLabel} · ${modeLabel} · ${layout.boxesPerRow}×${layout.rowsPerPage} (${layout.totalBoxesPerPage} boxes/page)`;
}

function drawBlankBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  config: BlankSheetConfig,
  palette: ReturnType<typeof resolveWorkbookPalette>
) {
  ctx.fillStyle = palette.gridBgColor;
  ctx.fillRect(x, y, size, size);

  if (config.gridStyle === 'mi' || config.gridStyle === 'tian') {
    ctx.save();
    ctx.strokeStyle = palette.gridLineColor;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x + size / 2, y);
    ctx.lineTo(x + size / 2, y + size);
    ctx.moveTo(x, y + size / 2);
    ctx.lineTo(x + size, y + size / 2);
    ctx.stroke();

    if (config.gridStyle === 'mi') {
      ctx.strokeStyle = palette.gridDiagonalColor;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y + size);
      ctx.moveTo(x + size, y);
      ctx.lineTo(x, y + size);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = palette.gridBorderColor;
  ctx.lineWidth = Number((palette.gridBorderWidthPx * 1.18).toFixed(2));
  if (config.gridStyle === 'dashed') {
    ctx.setLineDash([5, 4]);
  }
  ctx.strokeRect(x, y, size, size);
  ctx.restore();
}

function renderBlankSheetCanvas(
  config: BlankSheetConfig,
  layout: BlankSheetLayout,
  pageNumber: number,
  widthPx: number,
  heightPx: number,
  pxPerMm: number
): HTMLCanvasElement {
  const settingsLike = blankConfigToSettings(config);
  const palette = resolveWorkbookPalette(settingsLike);

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const marginPx = Math.round(config.pageMarginMm * pxPerMm);
  const contentX = marginPx;
  const contentW = widthPx - marginPx * 2;

  const headerTitle = resolveBlankHeaderTitle(config);
  const footerInstruction = resolveBlankFooterText(config, layout);

  // Header
  const headerTopY = Math.round(marginPx * 0.55);
  const headerRightText = `${config.pageSize} ${config.orientation.toUpperCase()} · ${layout.boxesPerRow} Boxes/Row · ${layout.totalBoxesPerPage} Boxes`;
  ctx.font = `500 14.5px "JetBrains Mono", monospace`;
  const rightMetaW = ctx.measureText(headerRightText).width;
  ctx.fillStyle = palette.subtleInk;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(headerRightText, contentX + contentW, headerTopY);

  ctx.fillStyle = palette.primaryInk;
  ctx.font = `600 17px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(headerTitle, contentX, headerTopY, Math.max(120, contentW - rightMetaW - 24));

  ctx.fillStyle = palette.accentColor;
  ctx.fillRect(contentX, headerTopY + 23, contentW, 2.5);

  let bodyTopY = headerTopY + 34;

  // Optional Printable Student Info Bar
  if (config.showStudentInfoBar) {
    const barY = headerTopY + 34;
    ctx.fillStyle = palette.primaryInk;
    ctx.font = `600 16px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Name:', contentX, barY);

    const nameLineStartX = contentX + 58;
    const dateLabelX = contentX + contentW - 280;
    const lineColor = palette.isBw ? '#000000' : palette.secondaryInk;

    ctx.fillStyle = lineColor;
    ctx.fillRect(nameLineStartX, barY + 18, Math.max(100, dateLabelX - nameLineStartX - 32), 1.3);

    ctx.fillStyle = palette.primaryInk;
    ctx.fillText('Date:', dateLabelX, barY);
    ctx.fillStyle = lineColor;
    ctx.fillRect(
      dateLabelX + 50,
      barY + 18,
      Math.max(80, contentX + contentW - (dateLabelX + 50)),
      1.3
    );

    ctx.fillStyle = palette.dividerColor;
    ctx.fillRect(contentX, barY + 28, contentW, 1);
    bodyTopY = barY + 38;
  }

  // Footer
  const footerLineY = heightPx - marginPx - 18;
  ctx.fillStyle = palette.dividerColor;
  ctx.fillRect(contentX, footerLineY, contentW, 1.5);
  ctx.fillStyle = palette.subtleInk;
  ctx.font = `500 14px "Plus Jakarta Sans", sans-serif`;
  const pageText = `Page ${pageNumber} of ${layout.pageCount}`;
  const pageTextW = ctx.measureText(pageText).width;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(pageText, contentX + contentW, footerLineY + 7);

  ctx.textAlign = 'left';
  ctx.fillText(
    footerInstruction,
    contentX,
    footerLineY + 7,
    Math.max(160, contentW - pageTextW - 24)
  );

  // Strict Pixel Clamping for Horizontal & Vertical Fit
  const bodyBottomY = footerLineY - 8;
  const maxBodyH = bodyBottomY - bodyTopY;

  const boxGapPx = Math.max(2, Math.floor(layout.boxGapMm * pxPerMm));
  const rowGapPx = Math.max(3, Math.floor(layout.rowGapMm * pxPerMm));
  const noteLinePx =
    layout.noteLineHeightMm > 0 ? Math.max(12, Math.floor(layout.noteLineHeightMm * pxPerMm)) : 0;

  const maxBoxFromW = Math.floor(
    (contentW - boxGapPx * Math.max(0, layout.boxesPerRow - 1)) /
      Math.max(1, layout.boxesPerRow)
  );
  const maxBoxFromH = Math.floor(
    (maxBodyH -
      rowGapPx * Math.max(0, layout.rowsPerPage - 1) -
      noteLinePx * layout.rowsPerPage) /
      Math.max(1, layout.rowsPerPage)
  );
  const boxSizePx = Math.max(18, Math.min(Math.floor(layout.boxSizeMm * pxPerMm), maxBoxFromW, maxBoxFromH));

  const gridTotalW = layout.boxesPerRow * boxSizePx + Math.max(0, layout.boxesPerRow - 1) * boxGapPx;
  const startX = contentX + Math.max(0, Math.floor((contentW - gridTotalW) / 2));

  const totalStackH =
    layout.rowsPerPage * (boxSizePx + noteLinePx) +
    Math.max(0, layout.rowsPerPage - 1) * rowGapPx;
  let cursorY = bodyTopY + Math.max(0, Math.floor((maxBodyH - totalStackH) / 2));

  for (let r = 0; r < layout.rowsPerPage; r++) {
    if (noteLinePx > 0) {
      ctx.save();
      ctx.strokeStyle = palette.dividerColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(startX, cursorY + noteLinePx - 4);
      ctx.lineTo(startX + gridTotalW, cursorY + noteLinePx - 4);
      ctx.stroke();
      ctx.restore();
      cursorY += noteLinePx;
    }

    for (let c = 0; c < layout.boxesPerRow; c++) {
      drawBlankBox(
        ctx,
        startX + c * (boxSizePx + boxGapPx),
        cursorY,
        boxSizePx,
        config,
        palette
      );
    }

    cursorY += boxSizePx + rowGapPx;
  }

  return canvas;
}

export async function generateBlankSheetPdf(
  config: BlankSheetConfig,
  onProgress?: (progress: BlankExportProgress) => void
): Promise<ExportRecord> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if fonts API rejects
    }
  }

  const layout = computeBlankSheetLayout(config);
  const pxPerMm = 5.6;
  const canvasW = Math.round(layout.widthMm * pxPerMm);
  const canvasH = Math.round(layout.heightMm * pxPerMm);

  const pdf = new jsPDF({
    orientation: config.orientation,
    unit: 'mm',
    format: config.pageSize.toLowerCase() as 'a4' | 'a3',
    compress: true,
  });

  for (let p = 1; p <= layout.pageCount; p++) {
    onProgress?.({
      current: p,
      total: layout.pageCount,
      message: `Rendering blank grid PDF page ${p} of ${layout.pageCount}…`,
    });

    if (p > 1) {
      pdf.addPage(config.pageSize.toLowerCase(), config.orientation);
    }
    const pageCanvas = renderBlankSheetCanvas(config, layout, p, canvasW, canvasH, pxPerMm);
    const dataUrl = pageCanvas.toDataURL('image/jpeg', 0.93);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, layout.widthMm, layout.heightMm);

    if (p % 3 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const headerTitle = resolveBlankHeaderTitle(config);
  const safeSlug =
    headerTitle
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, '-')
      .replace(/^-|-$/g, '') || 'hanzi-blank-grid';
  const fileName = `${safeSlug}-${config.gridStyle}-${config.pageSize.toLowerCase()}-${
    config.orientation
  }${config.bwPrintMode ? '-bw' : ''}.pdf`;
  pdf.save(fileName);

  const record: ExportRecord = {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workbookId: 'blank-grid-sheet',
    workbookTitle: `${headerTitle} (Blank Grid)`,
    format: 'pdf',
    fileName,
    entryCount: layout.totalBoxesAllPages,
    pageSize: config.pageSize,
    orientation: config.orientation,
    exportedAt: Date.now(),
  };

  await repository.saveExport(record);
  return record;
}

export async function generateBlankSheetDocx(
  config: BlankSheetConfig,
  onProgress?: (progress: BlankExportProgress) => void
): Promise<ExportRecord> {
  const settingsLike = blankConfigToSettings(config);
  const palette = resolveWorkbookPalette(settingsLike);
  const layout = computeBlankSheetLayout(config);

  const marginTwip = mmToTwip(config.pageMarginMm);
  const pageWidthTwip = mmToTwip(layout.widthMm);
  const pageHeightTwip = mmToTwip(layout.heightMm);
  const contentWidthTwip = pageWidthTwip - marginTwip * 2;
  const safeContentTwip = Math.max(1000, contentWidthTwip - 24);

  const accent = cleanHex(palette.accentColor, '000000');
  const primaryInk = cleanHex(palette.primaryInk, '000000');
  const secondaryInk = cleanHex(palette.secondaryInk, '000000');
  const subtleInk = cleanHex(palette.subtleInk, '444444');
  const dividerHex = cleanHex(palette.dividerColor, 'CCCCCC');
  const gridBg = cleanHex(palette.gridBgColor, 'FFFFFF');
  const gridBorderHex = cleanHex(palette.gridBorderColor, '000000');

  const needsInnerPng = config.gridStyle === 'mi' || config.gridStyle === 'tian';
  const guidelinePngBytes = needsInnerPng
    ? await renderGridGuidelinePngBytes(
        config.gridStyle,
        palette.gridLineColor,
        180,
        palette.gridDiagonalColor
      )
    : null;

  const boxSideTwip = Math.min(
    Math.floor(safeContentTwip / Math.max(1, layout.boxesPerRow)),
    mmToTwip(layout.boxSizeMm)
  );
  const boxSidePx = Math.max(24, Math.round(boxSideTwip / 15));
  const guidePx = Math.max(20, boxSidePx - 2);
  const tableWidthTwip = boxSideTwip * layout.boxesPerRow;

  const outerBorderStyle =
    config.gridStyle === 'dashed' ? BorderStyle.DASHED : BorderStyle.SINGLE;
  const outerBorderSize =
    config.gridBorderThickness === 'thin'
      ? 4
      : config.gridBorderThickness === 'bold'
      ? 12
      : 8;
  const innerBorderSize =
    config.gridBorderThickness === 'thin'
      ? 4
      : config.gridBorderThickness === 'bold'
      ? 10
      : 6;

  const buildStudentInfoBar = (): Table => {
    const nameColTwip = Math.round(contentWidthTwip * 0.65);
    const dateColTwip = contentWidthTwip - nameColTwip;
    return new Table({
      width: { size: contentWidthTwip, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: dividerHex },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: nameColTwip, type: WidthType.DXA },
              margins: { top: 20, bottom: 50, left: 0, right: 120 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({
                      text: 'Name: ____________________________________',
                      font: 'Calibri',
                      size: 18,
                      bold: true,
                      color: primaryInk,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: dateColTwip, type: WidthType.DXA },
              margins: { top: 20, bottom: 50, left: 120, right: 0 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({
                      text: 'Date: _______________________',
                      font: 'Calibri',
                      size: 18,
                      bold: true,
                      color: primaryInk,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };

  const buildPracticeRowTable = (): Table => {
    const boxCells: TableCell[] = Array.from({ length: layout.boxesPerRow }).map(() => {
      const children: Array<ImageRun | TextRun> = [];
      if (guidelinePngBytes) {
        children.push(
          new ImageRun({
            type: 'png',
            data: guidelinePngBytes,
            transformation: {
              width: guidePx,
              height: guidePx,
            },
            floating: {
              behindDocument: true,
              layoutInCell: true,
              allowOverlap: true,
              horizontalPosition: {
                relative: HorizontalPositionRelativeFrom.COLUMN,
                align: HorizontalPositionAlign.CENTER,
              },
              verticalPosition: {
                relative: VerticalPositionRelativeFrom.PARAGRAPH,
                align: VerticalPositionAlign.CENTER,
              },
            },
          })
        );
      }
      children.push(new TextRun({ text: '', size: 20 }));

      return new TableCell({
        width: { size: boxSideTwip, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, fill: gridBg, color: 'auto' },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children,
          }),
        ],
      });
    });

    return new Table({
      width: { size: tableWidthTwip, type: WidthType.DXA },
      alignment: AlignmentType.CENTER,
      layout: TableLayoutType.FIXED,
      borders: {
        top: { style: outerBorderStyle, size: outerBorderSize, color: gridBorderHex },
        bottom: { style: outerBorderStyle, size: outerBorderSize, color: gridBorderHex },
        left: { style: outerBorderStyle, size: outerBorderSize, color: gridBorderHex },
        right: { style: outerBorderStyle, size: outerBorderSize, color: gridBorderHex },
        insideHorizontal: { style: outerBorderStyle, size: innerBorderSize, color: gridBorderHex },
        insideVertical: { style: outerBorderStyle, size: innerBorderSize, color: gridBorderHex },
      },
      rows: [
        new TableRow({
          height: { value: boxSideTwip, rule: HeightRule.EXACT },
          children: boxCells,
        }),
      ],
    });
  };

  const bodyChildren: Array<Paragraph | Table> = [];
  const gapAfterRowTwip = Math.max(20, Math.round(mmToTwip(layout.rowGapMm) * 0.72));

  for (let p = 1; p <= layout.pageCount; p++) {
    onProgress?.({
      current: p,
      total: layout.pageCount,
      message: `Building blank Word grid page ${p} of ${layout.pageCount}…`,
    });

    if (config.showStudentInfoBar) {
      bodyChildren.push(buildStudentInfoBar());
      bodyChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 55, line: 40, lineRule: 'exact' },
          children: [new TextRun({ text: '', size: 2 })],
        })
      );
    }

    for (let r = 0; r < layout.rowsPerPage; r++) {
      if (layout.noteLineHeightMm > 0) {
        bodyChildren.push(
          new Paragraph({
            spacing: { before: 20, after: 35, line: 160, lineRule: 'exact' },
            border: {
              bottom: { style: BorderStyle.DOTTED, size: 4, color: dividerHex, space: 2 },
            },
            children: [new TextRun({ text: ' ', size: 10, color: subtleInk })],
          })
        );
      }

      bodyChildren.push(buildPracticeRowTable());

      if (r < layout.rowsPerPage - 1) {
        bodyChildren.push(
          new Paragraph({
            spacing: { before: 0, after: gapAfterRowTwip, line: 24, lineRule: 'exact' },
            children: [new TextRun({ text: '', size: 2 })],
          })
        );
      }
    }

    if (p < layout.pageCount) {
      bodyChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }

    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const headerTitle = resolveBlankHeaderTitle(config);
  const footerInstruction = resolveBlankFooterText(config, layout);

  const doc = new Document({
    creator: 'Hanzi Book Studio',
    title: headerTitle,
    description: `${config.pageSize} ${config.orientation} blank Chinese character practice grid`,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: pageWidthTwip,
              height: pageHeightTwip,
              orientation:
                config.orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin: {
              top: marginTwip,
              right: marginTwip,
              bottom: marginTwip,
              left: marginTwip,
              header: Math.round(marginTwip * 0.45),
              footer: Math.round(marginTwip * 0.45),
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: accent, space: 3 },
                },
                children: [
                  new TextRun({
                    text: `${headerTitle}   ·   ${config.pageSize} ${
                      config.orientation === 'landscape' ? 'Landscape' : 'Portrait'
                    }   ·   ${layout.boxesPerRow} Boxes/Row (${layout.totalBoxesPerPage} Boxes)`,
                    font: 'Calibri',
                    size: 15,
                    color: subtleInk,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${footerInstruction}  ·  Page `,
                    font: 'Calibri',
                    size: 15,
                    color: subtleInk,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: 'Calibri',
                    size: 15,
                    color: secondaryInk,
                  }),
                  new TextRun({
                    text: ' of ',
                    font: 'Calibri',
                    size: 15,
                    color: subtleInk,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: 'Calibri',
                    size: 15,
                    color: secondaryInk,
                  }),
                ],
              }),
            ],
          }),
        },
        children: bodyChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeSlug =
    headerTitle
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, '-')
      .replace(/^-|-$/g, '') || 'hanzi-blank-grid';
  const fileName = `${safeSlug}-${config.gridStyle}-${config.pageSize.toLowerCase()}-${
    config.orientation
  }${config.bwPrintMode ? '-bw' : ''}.docx`;

  saveAs(blob, fileName);

  const exportRecord: ExportRecord = {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workbookId: 'blank-grid-sheet',
    workbookTitle: `${headerTitle} (Blank Grid)`,
    format: 'docx',
    fileName,
    entryCount: layout.totalBoxesAllPages,
    pageSize: config.pageSize,
    orientation: config.orientation,
    exportedAt: Date.now(),
  };

  await repository.saveExport(exportRecord);
  return exportRecord;
}
