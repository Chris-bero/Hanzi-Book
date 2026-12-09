import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  Grid3X3,
  Printer,
  RotateCcw,
} from 'lucide-react';
import {
  BlankExportProgress,
  blankConfigToSettings,
  computeBlankSheetLayout,
  generateBlankSheetDocx,
  generateBlankSheetPdf,
} from '../../services/blankSheetEngine';
import {
  BlankGridStyle,
  BlankLayoutMode,
  BlankSheetConfig,
  DEFAULT_BLANK_SHEET_CONFIG,
  ExportRecord,
  GridBorderThickness,
  PageOrientation,
  PageSize,
  PRO_TYPOGRAPHY_CONTRAST_DEFAULTS,
  resolveWorkbookPalette,
  WorkbookSettings,
} from '../../types/workbook';
import { getSheetPreviewScale } from '../Preview/WorkbookPage';
import { BlankGridPage } from './BlankGridPage';

interface BlankSheetViewProps {
  config: BlankSheetConfig;
  activeWorkbookSettings?: WorkbookSettings | null;
  onUpdateConfig: (next: BlankSheetConfig) => void;
  onExportComplete: (record: ExportRecord) => void;
}

const GRID_STYLE_OPTIONS: Array<{
  id: BlankGridStyle;
  label: string;
  desc: string;
}> = [
  { id: 'mi', label: 'Mi Zi Ge', desc: '8-segment diagonal + cross guides' },
  { id: 'tian', label: 'Tian Zi Ge', desc: '4-segment cross guides' },
  { id: 'square', label: 'Square Frame', desc: 'Clean solid border only' },
  { id: 'dashed', label: 'Dashed Box', desc: 'Dashed outer frame only' },
];

export const BlankSheetView: React.FC<BlankSheetViewProps> = ({
  config,
  activeWorkbookSettings,
  onUpdateConfig,
  onExportComplete,
}) => {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetContentRef = useRef<HTMLDivElement | null>(null);
  const [previewContainerW, setPreviewContainerW] = useState<number>(680);
  const [measuredSheetH, setMeasuredSheetH] = useState<number>(0);
  const [previewMode, setPreviewMode] = useState<'single' | 'all'>('single');
  const [activePage, setActivePage] = useState<number>(1);
  const [exportProgress, setExportProgress] = useState<BlankExportProgress | null>(null);
  const [exportNotice, setExportNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const layout = useMemo(() => computeBlankSheetLayout(config), [config]);
  const settingsLike = useMemo(() => blankConfigToSettings(config), [config]);
  const palette = useMemo(() => resolveWorkbookPalette(settingsLike), [settingsLike]);
  const sheetScaleMetrics = useMemo(() => getSheetPreviewScale(settingsLike), [settingsLike]);

  useEffect(() => {
    const containerEl = previewContainerRef.current;
    const sheetEl = sheetContentRef.current;
    if (!containerEl) return;

    const updateMetrics = () => {
      const w = containerEl.clientWidth;
      if (w > 0) setPreviewContainerW(w);
      if (sheetEl && sheetEl.offsetHeight > 0) {
        setMeasuredSheetH(sheetEl.offsetHeight);
      }
    };
    updateMetrics();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateMetrics);
    observer.observe(containerEl);
    if (sheetEl) observer.observe(sheetEl);
    return () => observer.disconnect();
  }, [config, previewMode]);

  const safeActivePage = Math.min(activePage, layout.pageCount);
  const autoFitScale = Math.min(
    1,
    Math.max(0.32, (previewContainerW - 4) / sheetScaleMetrics.widthPx)
  );
  const effectiveSheetH = Math.max(sheetScaleMetrics.heightPx, measuredSheetH);
  const scaledHeightPx = Math.ceil(effectiveSheetH * autoFitScale) + 2;

  const patch = (partial: Partial<BlankSheetConfig>) => {
    onUpdateConfig({ ...config, ...partial });
  };

  const handleSyncFromWorkbook = () => {
    if (!activeWorkbookSettings) return;
    patch({
      pageSize: activeWorkbookSettings.pageSize,
      orientation: activeWorkbookSettings.orientation,
      pageMarginMm: activeWorkbookSettings.pageMarginMm,
      bwPrintMode: Boolean(activeWorkbookSettings.bwPrintMode),
      gridBgColor: activeWorkbookSettings.gridBgColor,
      accentColor: activeWorkbookSettings.accentColor,
      gridBorderDarknessPct:
        activeWorkbookSettings.gridBorderDarknessPct ??
        PRO_TYPOGRAPHY_CONTRAST_DEFAULTS.gridBorderDarknessPct,
      gridBorderThickness:
        activeWorkbookSettings.gridBorderThickness ??
        PRO_TYPOGRAPHY_CONTRAST_DEFAULTS.gridBorderThickness,
      gridCrosshairContrastPct:
        activeWorkbookSettings.gridCrosshairContrastPct ??
        PRO_TYPOGRAPHY_CONTRAST_DEFAULTS.gridCrosshairContrastPct,
      showStudentInfoBar: Boolean(activeWorkbookSettings.showStudentInfoBar),
    });
  };

  const handleExportPdf = async () => {
    if (exportProgress) return;
    setExportNotice(null);
    setExportProgress({
      current: 0,
      total: layout.pageCount,
      message: 'Preparing blank grid PDF…',
    });
    try {
      const record = await generateBlankSheetPdf(config, (p) => setExportProgress(p));
      onExportComplete(record);
      setExportNotice({
        type: 'ok',
        text: `Downloaded blank grid PDF “${record.fileName}” (${layout.pageCount} ${
          layout.pageCount === 1 ? 'page' : 'pages'
        }, ${layout.totalBoxesAllPages} boxes${config.bwPrintMode ? ' · B&W Ink-Saver Mode' : ''}).`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Blank sheet PDF export failed.',
      });
    } finally {
      setExportProgress(null);
    }
  };

  const handleExportDocx = async () => {
    if (exportProgress) return;
    setExportNotice(null);
    setExportProgress({
      current: 0,
      total: layout.pageCount,
      message: 'Preparing editable Word blank grid…',
    });
    try {
      const record = await generateBlankSheetDocx(config, (p) => setExportProgress(p));
      onExportComplete(record);
      setExportNotice({
        type: 'ok',
        text: `Downloaded editable Word blank grid “${record.fileName}” (${layout.pageCount} ${
          layout.pageCount === 1 ? 'page' : 'pages'
        }, ${layout.totalBoxesAllPages} boxes${config.bwPrintMode ? ' · B&W Ink-Saver Mode' : ''}).`,
      });
    } catch (err) {
      setExportNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Blank sheet Word export failed.',
      });
    } finally {
      setExportProgress(null);
    }
  };

  const pct =
    exportProgress && exportProgress.total > 0
      ? Math.round((exportProgress.current / exportProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <h1 className="font-display text-4xl font-bold text-ink leading-tight m-0">
            Blank Practice Sheet Generator
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
            <span>Empty grid paper with zero vocabulary setup</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-ink">
              {layout.boxesPerRow}×{layout.rowsPerPage} grid ({layout.boxSizeMm.toFixed(1)}mm boxes)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-burgundy font-semibold">
              {layout.totalBoxesPerPage} boxes/page · {layout.pageCount}{' '}
              {layout.pageCount === 1 ? 'page' : 'pages'} ({layout.totalBoxesAllPages} total)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onUpdateConfig({ ...DEFAULT_BLANK_SHEET_CONFIG })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-hairline-strong bg-white text-ink hover:bg-ivory-deep transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Blank Defaults
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-hairline-strong bg-white text-ink hover:bg-ivory-deep transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={Boolean(exportProgress)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-burgundy text-burgundy bg-white hover:bg-burgundy-tint disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export .PDF
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            disabled={Boolean(exportProgress)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-burgundy text-white hover:bg-burgundy-dark disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Editable .DOCX
          </button>
        </div>
      </div>

      {/* Live Generation Progress */}
      {exportProgress && (
        <div className="no-print bg-white border border-hairline p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink">{exportProgress.message}</span>
            <span className="font-mono text-ink-muted tabular-nums">{pct}%</span>
          </div>
          <div className="w-full h-1.5 bg-ivory-deep overflow-hidden">
            <div
              className="h-full bg-burgundy transition-all duration-150"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Export Notice */}
      {exportNotice && (
        <div
          className={`no-print px-4 py-3 text-xs border ${
            exportNotice.type === 'ok'
              ? 'bg-[#EEF6F0] border-[#BBD9C4] text-[#1F6136]'
              : 'bg-[#FDF4F4] border-[#EBC6C8] text-[#A51D24]'
          }`}
        >
          {exportNotice.text}
        </div>
      )}

      {/* Two-Zone Studio Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Blank Grid Controls */}
        <div className="no-print xl:col-span-5 space-y-5">
          {/* Layout Mode & Grid Style */}
          <section className="bg-white border border-hairline p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-hairline">
              <h2 className="font-display text-xl font-bold text-ink m-0">
                Grid Layout &amp; Style
              </h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-burgundy font-semibold tabular-nums">
                <Grid3X3 className="w-3.5 h-3.5" />
                {layout.rowsPerPage} rows/page
              </span>
            </div>

            <div>
              <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                Layout Mode
              </span>
              <div className="grid grid-cols-2 bg-ivory p-0.5 border border-hairline">
                {(
                  [
                    ['continuous', 'Full Continuous Grid'],
                    ['spaced', 'Spaced Practice Rows'],
                  ] as Array<[BlankLayoutMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => patch({ layoutMode: mode })}
                    className={`py-2 px-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      config.layoutMode === mode
                        ? 'bg-white text-burgundy'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-ink-subtle m-0">
                {config.layoutMode === 'continuous'
                  ? 'Fills the printable page area evenly with uniform rows of practice boxes.'
                  : 'Separates each row cleanly for dictation tests or structured classroom homework.'}
              </p>
            </div>

            {config.layoutMode === 'spaced' && (
              <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.showRowNoteLine}
                  onChange={(e) => patch({ showRowNoteLine: e.target.checked })}
                  className="accent-burgundy w-4 h-4"
                />
                <span>Include top Pinyin / note guide line above every spaced row</span>
              </label>
            )}

            <div>
              <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                Grid Guide Style
              </span>
              <div className="grid grid-cols-2 gap-2">
                {GRID_STYLE_OPTIONS.map((opt) => {
                  const active = config.gridStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patch({ gridStyle: opt.id })}
                      className={`p-3 border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-burgundy bg-burgundy-tint/40'
                          : 'border-hairline bg-white hover:bg-ivory'
                      }`}
                    >
                      <div className="text-xs font-semibold text-ink">{opt.label}</div>
                      <div className="mt-0.5 text-[11px] text-ink-subtle leading-snug">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="blank-boxes-per-row" className="font-semibold text-ink-muted">
                  Boxes per Row
                </label>
                <span className="font-mono text-burgundy font-semibold tabular-nums">
                  {layout.boxesPerRow} boxes ({layout.boxSizeMm.toFixed(1)}mm)
                </span>
              </div>
              <input
                id="blank-boxes-per-row"
                type="range"
                min={10}
                max={20}
                step={1}
                value={config.boxesPerRow}
                onChange={(e) => patch({ boxesPerRow: Number(e.target.value) })}
                className="w-full accent-burgundy"
              />
              <div className="flex justify-between text-[10px] font-mono text-ink-subtle tabular-nums">
                <span>10 Large</span>
                <span>14 Standard</span>
                <span>20 Compact</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="blank-page-count" className="font-semibold text-ink-muted">
                  Page Count
                </label>
                <span className="font-mono text-burgundy font-semibold tabular-nums">
                  {layout.pageCount} {layout.pageCount === 1 ? 'page' : 'pages'}
                </span>
              </div>
              <input
                id="blank-page-count"
                type="range"
                min={1}
                max={10}
                step={1}
                value={config.pageCount}
                onChange={(e) => patch({ pageCount: Number(e.target.value) })}
                className="w-full accent-burgundy"
              />
              <div className="flex justify-between text-[10px] font-mono text-ink-subtle tabular-nums">
                <span>1 page</span>
                <span>5 pages</span>
                <span>10 pages</span>
              </div>
            </div>
          </section>

          {/* Paper Size & Contrast Integration */}
          <section className="bg-white border border-hairline p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <h2 className="font-display text-xl font-bold text-ink m-0">
                Paper, B&amp;W &amp; Contrast
              </h2>
              {activeWorkbookSettings && (
                <button
                  type="button"
                  onClick={handleSyncFromWorkbook}
                  className="px-2.5 py-1 text-[11px] font-medium border border-hairline-strong bg-white text-ink-muted hover:text-ink hover:bg-ivory transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Match Active Workbook
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Paper Size
                </span>
                <div className="grid grid-cols-2 bg-ivory p-0.5 border border-hairline">
                  {(['A4', 'A3'] as PageSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => patch({ pageSize: size })}
                      className={`py-1.5 text-xs font-semibold cursor-pointer ${
                        config.pageSize === size
                          ? 'bg-white text-burgundy'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Orientation
                </span>
                <div className="grid grid-cols-2 bg-ivory p-0.5 border border-hairline">
                  {(['portrait', 'landscape'] as PageOrientation[]).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => patch({ orientation: ori })}
                      className={`py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                        config.orientation === ori
                          ? 'bg-white text-burgundy'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="blank-margin" className="font-semibold text-ink-muted">
                  Page Margin
                </label>
                <span className="font-mono text-ink tabular-nums">{config.pageMarginMm} mm</span>
              </div>
              <input
                id="blank-margin"
                type="range"
                min={8}
                max={22}
                step={1}
                value={config.pageMarginMm}
                onChange={(e) => patch({ pageMarginMm: Number(e.target.value) })}
                className="w-full accent-burgundy"
              />
            </div>

            {/* B&W Ink-Saver Switch */}
            <div className="flex items-center justify-between gap-3 border border-hairline-strong bg-ivory/60 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-ink">B&amp;W Print Mode</div>
                <div className="text-[11px] text-ink-subtle">
                  Pure white page &amp; crisp monochrome grid ink
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="B&W Print Mode"
                aria-checked={config.bwPrintMode}
                onClick={() => patch({ bwPrintMode: !config.bwPrintMode })}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center transition-colors cursor-pointer ${
                  config.bwPrintMode ? 'bg-black' : 'bg-hairline-strong'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 bg-white transition-transform ${
                    config.bwPrintMode ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="blank-border-darkness" className="font-semibold text-ink-muted">
                  Outer Box Border Darkness
                </label>
                <span className="inline-flex items-center gap-1.5 font-mono text-ink font-semibold tabular-nums">
                  <span
                    className="inline-block w-3 h-3 border border-hairline-strong"
                    style={{ backgroundColor: palette.gridBorderColor }}
                    aria-hidden="true"
                  />
                  {config.gridBorderDarknessPct}%
                </span>
              </div>
              <input
                id="blank-border-darkness"
                type="range"
                min={20}
                max={100}
                step={5}
                value={config.gridBorderDarknessPct}
                onChange={(e) => patch({ gridBorderDarknessPct: Number(e.target.value) })}
                className="w-full accent-burgundy"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                Outer Box Border Thickness
              </span>
              <div className="grid grid-cols-3 bg-ivory p-0.5 border border-hairline">
                {(
                  [
                    ['thin', 'Thin (1px)'],
                    ['standard', 'Standard'],
                    ['bold', 'Bold (2px)'],
                  ] as Array<[GridBorderThickness, string]>
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => patch({ gridBorderThickness: val })}
                    className={`py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      config.gridBorderThickness === val
                        ? 'bg-white text-burgundy'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={config.gridStyle === 'square' || config.gridStyle === 'dashed' ? 'opacity-45' : ''}>
              <div className="flex items-center justify-between text-xs mb-1">
                <label
                  htmlFor="blank-crosshair-contrast"
                  className="font-semibold text-ink-muted"
                >
                  Inner Crosshair Guidelines Contrast
                </label>
                <span className="inline-flex items-center gap-1.5 font-mono text-ink font-semibold tabular-nums">
                  <span
                    className="inline-block w-3 h-3 border border-hairline-strong"
                    style={{ backgroundColor: palette.gridLineColor }}
                    aria-hidden="true"
                  />
                  {config.gridCrosshairContrastPct}%
                </span>
              </div>
              <input
                id="blank-crosshair-contrast"
                type="range"
                min={10}
                max={80}
                step={1}
                value={config.gridCrosshairContrastPct}
                onChange={(e) => patch({ gridCrosshairContrastPct: Number(e.target.value) })}
                className="w-full accent-burgundy"
              />
            </div>
          </section>

          {/* Header, Student Bar & Footer */}
          <section className="bg-white border border-hairline p-5 space-y-4">
            <h2 className="font-display text-xl font-bold text-ink m-0 pb-2 border-b border-hairline">
              Header &amp; Student Bar
            </h2>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Sheet Header Title
              </label>
              <input
                type="text"
                value={config.customHeaderTitle}
                onChange={(e) => patch({ customHeaderTitle: e.target.value })}
                placeholder="Chinese Character Blank Practice Sheet"
                className="w-full border border-hairline-strong px-3 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Footer Note
              </label>
              <input
                type="text"
                value={config.customFooterText}
                onChange={(e) => patch({ customFooterText: e.target.value })}
                placeholder="Auto-generated grid summary (leave blank for default)"
                className="w-full border border-hairline-strong px-3 py-2 text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>

            <div className="flex items-center justify-between gap-3 border border-hairline-strong bg-ivory/60 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-ink">Student Name &amp; Date Bar</div>
                <div className="text-[11px] text-ink-subtle">
                  Adds printable Name and Date lines beneath the header
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="Student Name & Date Bar"
                aria-checked={config.showStudentInfoBar}
                onClick={() => patch({ showStudentInfoBar: !config.showStudentInfoBar })}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center transition-colors cursor-pointer ${
                  config.showStudentInfoBar ? 'bg-burgundy' : 'bg-hairline-strong'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 bg-white transition-transform ${
                    config.showStudentInfoBar ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </section>
        </div>

        {/* Right: Sticky Auto-Fit Live Blank Sheet Preview */}
        <div className="xl:col-span-7 xl:sticky xl:top-6 bg-ivory-deep/70 border border-hairline p-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-3 px-1">
            <div className="inline-flex bg-white p-0.5 border border-hairline">
              <button
                type="button"
                onClick={() => setPreviewMode('single')}
                className={`px-3 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  previewMode === 'single'
                    ? 'bg-ivory text-burgundy font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Single Page
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('all')}
                className={`px-3 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  previewMode === 'all'
                    ? 'bg-ivory text-burgundy font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                All Pages ({layout.pageCount})
              </button>
            </div>

            <div className="flex items-center gap-3">
              {previewMode === 'single' && layout.pageCount > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                    disabled={safeActivePage <= 1}
                    className="p-1 border border-hairline-strong bg-white text-ink hover:bg-ivory disabled:opacity-40 cursor-pointer"
                    aria-label="Previous blank page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-xs text-ink tabular-nums px-1">
                    {safeActivePage} / {layout.pageCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePage((p) => Math.min(layout.pageCount, p + 1))}
                    disabled={safeActivePage >= layout.pageCount}
                    className="p-1 border border-hairline-strong bg-white text-ink hover:bg-ivory disabled:opacity-40 cursor-pointer"
                    aria-label="Next blank page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                {config.pageSize} {config.orientation} · {Math.round(autoFitScale * 100)}% fit
              </span>
            </div>
          </div>

          <div ref={previewContainerRef} className="w-full overflow-hidden">
            {previewMode === 'single' ? (
              <div
                className="relative mx-auto no-print"
                style={{
                  width: `${Math.ceil(sheetScaleMetrics.widthPx * autoFitScale)}px`,
                  height: `${scaledHeightPx}px`,
                }}
              >
                <div
                  ref={sheetContentRef}
                  className="origin-top-left"
                  style={{
                    width: `${sheetScaleMetrics.widthPx}px`,
                    transform: `scale(${autoFitScale})`,
                  }}
                >
                  <BlankGridPage
                    config={config}
                    layout={layout}
                    pageNumber={safeActivePage}
                  />
                </div>
              </div>
            ) : (
              <div className="no-print flex flex-col gap-6">
                {Array.from({ length: layout.pageCount }).map((_, idx) => (
                  <div
                    key={`preview-blank-page-${idx + 1}`}
                    className="relative mx-auto"
                    style={{
                      width: `${Math.ceil(sheetScaleMetrics.widthPx * autoFitScale)}px`,
                      height: `${scaledHeightPx}px`,
                    }}
                  >
                    <div
                      ref={idx === 0 ? sheetContentRef : undefined}
                      className="origin-top-left"
                      style={{
                        width: `${sheetScaleMetrics.widthPx}px`,
                        transform: `scale(${autoFitScale})`,
                      }}
                    >
                      <BlankGridPage
                        config={config}
                        layout={layout}
                        pageNumber={idx + 1}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Full unscaled print output for browser printing (window.print) */}
            <div className="hidden print:block space-y-4">
              {Array.from({ length: layout.pageCount }).map((_, idx) => (
                <BlankGridPage
                  key={`print-blank-page-${idx + 1}`}
                  config={config}
                  layout={layout}
                  pageNumber={idx + 1}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
