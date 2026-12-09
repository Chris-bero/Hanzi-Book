import React from 'react';
import {
  blankConfigToSettings,
  BlankSheetLayout,
  resolveBlankFooterText,
  resolveBlankHeaderTitle,
} from '../../services/blankSheetEngine';
import { BlankSheetConfig, resolveWorkbookPalette } from '../../types/workbook';
import { getSheetPreviewScale } from '../Preview/WorkbookPage';
import { WritingGridBox } from '../Preview/WritingGridBox';

interface BlankGridPageProps {
  config: BlankSheetConfig;
  layout: BlankSheetLayout;
  pageNumber: number;
}

export const BlankGridPage: React.FC<BlankGridPageProps> = ({
  config,
  layout,
  pageNumber,
}) => {
  const settingsLike = blankConfigToSettings(config);
  const { widthPx, heightPx, paddingPx, pxPerMm } = getSheetPreviewScale(settingsLike);
  const palette = resolveWorkbookPalette(settingsLike);

  const innerWidthPx = widthPx - 2 - paddingPx * 2;
  const headerBlockReservePx = config.showStudentInfoBar ? 62 : 28;
  const footerReservePx = 28;
  const innerBodyHeightPx = Math.max(120, heightPx - 2 - paddingPx * 2 - headerBlockReservePx - footerReservePx);

  const boxGapPx = Math.max(2, Math.floor(layout.boxGapMm * pxPerMm));
  const rowGapPx = Math.max(3, Math.floor(layout.rowGapMm * pxPerMm));
  const noteLinePx =
    layout.noteLineHeightMm > 0 ? Math.max(12, Math.floor(layout.noteLineHeightMm * pxPerMm)) : 0;

  const maxBoxFromW = Math.floor(
    (innerWidthPx - boxGapPx * Math.max(0, layout.boxesPerRow - 1)) /
      Math.max(1, layout.boxesPerRow)
  );
  const maxBoxFromH = Math.floor(
    (innerBodyHeightPx -
      rowGapPx * Math.max(0, layout.rowsPerPage - 1) -
      noteLinePx * layout.rowsPerPage) /
      Math.max(1, layout.rowsPerPage)
  );

  const boxSizePx = Math.max(18, Math.min(Math.floor(layout.boxSizeMm * pxPerMm), maxBoxFromW, maxBoxFromH));
  const gridRowWidthPx =
    layout.boxesPerRow * boxSizePx + Math.max(0, layout.boxesPerRow - 1) * boxGapPx;

  const headerTitle = resolveBlankHeaderTitle(config);
  const footerInstruction = resolveBlankFooterText(config, layout);

  return (
    <article
      className={`print-sheet mx-auto bg-white border flex flex-col justify-between box-border overflow-hidden ${
        palette.isBw
          ? 'bw-print-sheet border-black shadow-none'
          : 'border-hairline shadow-[0_14px_38px_rgba(30,25,22,0.09)]'
      }`}
      style={{
        width: `${widthPx}px`,
        minHeight: `${heightPx}px`,
        padding: `${paddingPx}px`,
        backgroundColor: palette.pageBg,
      }}
      aria-label={`Blank practice grid page ${pageNumber}`}
    >
      {/* Top Running Header & Optional Student Info Bar */}
      <div>
        <header
          className="flex items-center justify-between gap-3 pb-1.5 border-b-2 text-[10px] font-medium tracking-[0.04em] min-w-0"
          style={{
            borderBottomColor: palette.accentColor,
            color: palette.subtleInk,
          }}
        >
          <span
            className="truncate min-w-0 font-semibold"
            style={{ color: palette.primaryInk }}
            title={headerTitle}
          >
            {headerTitle}
          </span>
          <span
            className="font-mono tabular-nums whitespace-nowrap shrink-0"
            style={{ color: palette.secondaryInk }}
          >
            {config.pageSize} {config.orientation === 'landscape' ? 'Landscape' : 'Portrait'} ·{' '}
            {layout.boxesPerRow} Boxes/Row · {layout.rowsPerPage} Rows ({layout.totalBoxesPerPage}{' '}
            Boxes)
          </span>
        </header>

        {config.showStudentInfoBar && (
          <div
            className="flex items-center justify-between gap-6 pt-2 pb-1 text-[11px] font-medium border-b"
            style={{
              borderBottomColor: palette.dividerColor,
              color: palette.primaryInk,
            }}
          >
            <div className="flex items-baseline gap-2 flex-1 min-w-0">
              <span className="shrink-0 font-semibold">Name:</span>
              <span
                className="flex-1 border-b"
                style={{
                  borderBottomColor: palette.isBw ? '#000000' : palette.secondaryInk,
                  height: '12px',
                }}
              />
            </div>
            <div className="flex items-baseline gap-2 w-52 shrink-0">
              <span className="shrink-0 font-semibold">Date:</span>
              <span
                className="flex-1 border-b"
                style={{
                  borderBottomColor: palette.isBw ? '#000000' : palette.secondaryInk,
                  height: '12px',
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Centered Blank Writing Grid Rows */}
      <div
        className="flex-1 flex flex-col items-center justify-center py-2"
        style={{ gap: `${rowGapPx}px` }}
      >
        {Array.from({ length: layout.rowsPerPage }).map((_, rowIdx) => (
          <div key={`blank-row-${rowIdx}`} className="flex flex-col items-center">
            {noteLinePx > 0 && (
              <div
                className="border-b border-dashed"
                style={{
                  width: `${gridRowWidthPx}px`,
                  height: `${noteLinePx - 3}px`,
                  marginBottom: '3px',
                  borderBottomColor: palette.dividerColor,
                }}
              />
            )}
            <div className="flex items-center" style={{ gap: `${boxGapPx}px` }}>
              {Array.from({ length: layout.boxesPerRow }).map((__, boxIdx) => (
                <WritingGridBox
                  key={`blank-box-${rowIdx}-${boxIdx}`}
                  boxIndex={boxIdx + 1}
                  isTrace={false}
                  boxSizePx={boxSizePx}
                  gridStyle={config.gridStyle}
                  gridBgColor={palette.gridBgColor}
                  gridBorderColor={palette.gridBorderColor}
                  gridBorderWidthPx={palette.gridBorderWidthPx}
                  gridLineColor={palette.gridLineColor}
                  gridDiagonalColor={palette.gridDiagonalColor}
                  traceGlyphColor={palette.traceGlyphColor}
                  fontFamily="serif"
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer */}
      <footer
        className="flex items-center justify-between gap-4 pt-1.5 border-t text-[10px] min-w-0"
        style={{
          borderTopColor: palette.dividerColor,
          color: palette.subtleInk,
        }}
      >
        <span className="truncate min-w-0" title={footerInstruction}>
          {footerInstruction}
        </span>
        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
          Page {pageNumber} of {layout.pageCount}
        </span>
      </footer>
    </article>
  );
};
