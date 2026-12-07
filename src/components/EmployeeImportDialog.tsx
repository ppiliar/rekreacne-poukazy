import { useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Dialog } from 'radix-ui'
import {
  Download as DownloadIcon,
  FileSpreadsheet as FileSpreadsheetIcon,
  FolderOpen as FolderOpenIcon,
  Upload as UploadIcon,
  X as XIcon
} from 'lucide-react'
import { UiButton } from './ui/UiButton'
import { UiCheckbox } from './ui/UiCheckbox'
import { UiSelect } from './ui/UiSelect'
import { UiTag } from './ui/UiTag'
import { UiTooltip } from './ui/UiTooltip'
import { formatUvazokPercent } from '../utils/money'
import { pluralizeSk } from '../utils/text'
import { toastService } from '../utils/toast'
import type {
  ImportCommitResult,
  ImportFilePreview,
  ImportRowStatus
} from '../types/models'

export interface EmployeeImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => Promise<void> | void
}

type PreviewRowFilter = 'all' | 'valid' | 'skipped'
const NO_UVAZOK_SENTINEL = '__none__'

function statusMeta(status: ImportRowStatus): {
  label: string
  severity: 'success' | 'warn' | 'danger' | 'secondary'
  rowClass: string
} {
  switch (status) {
    case 'valid':
      return { label: 'Pripravený', severity: 'success', rowClass: 'import-row--valid' }
    case 'duplicate_active':
      return { label: 'Existuje', severity: 'warn', rowClass: 'import-row--duplicate' }
    case 'duplicate_archived':
      return { label: 'V archíve', severity: 'warn', rowClass: 'import-row--duplicate' }
    case 'duplicate_in_file':
      return { label: 'Duplicita', severity: 'warn', rowClass: 'import-row--duplicate' }
    case 'invalid':
      return { label: 'Chyba', severity: 'danger', rowClass: 'import-row--invalid' }
  }
}

function clampCol(col: number, headerCount: number): number {
  if (headerCount <= 0) return 0
  return Math.max(0, Math.min(col, headerCount - 1))
}

export function EmployeeImportDialog({
  open,
  onOpenChange,
  onImported
}: EmployeeImportDialogProps) {
  const [preview, setPreview] = useState<ImportFilePreview | null>(null)
  const [selectedSheet, setSelectedSheet] = useState('')
  const [menoCol, setMenoCol] = useState(0)
  const [priezviskoCol, setPriezviskoCol] = useState(1)
  const [uvazokCol, setUvazokCol] = useState<number | null>(null)
  const [hasHeaderRow, setHasHeaderRow] = useState(true)
  const [rowFilter, setRowFilter] = useState<PreviewRowFilter>('all')
  const [picking, setPicking] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [exportingTemplate, setExportingTemplate] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const previewRequestIdRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const resetLocalState = () => {
    previewRequestIdRef.current++
    setPreview(null)
    setSelectedSheet('')
    setMenoCol(0)
    setPriezviskoCol(1)
    setUvazokCol(null)
    setHasHeaderRow(true)
    setRowFilter('all')
    setPreviewLoading(false)
    setError(null)
  }

  const handleClose = (cancelBackend = true) => {
    if (committing) return
    if (cancelBackend && preview) {
      void invoke('cancel_import_employees').catch(() => {})
    }
    resetLocalState()
    onOpenChange(false)
  }

  const applyInitialPreview = (data: ImportFilePreview) => {
    const headerCount = data.headers.length
    const nextMeno = data.detectedMenoCol !== null ? clampCol(data.detectedMenoCol, headerCount) : 0
    const defaultPriezvisko = headerCount > 1 ? (nextMeno === 0 ? 1 : 0) : 0
    const nextPriezvisko =
      data.detectedPriezviskoCol !== null ? clampCol(data.detectedPriezviskoCol, headerCount) : defaultPriezvisko
    const rawUvazok =
      data.detectedUvazokCol !== null && data.detectedUvazokCol !== undefined
        ? clampCol(data.detectedUvazokCol, headerCount)
        : null
    const nextUvazok =
      rawUvazok !== null && rawUvazok !== nextMeno && rawUvazok !== nextPriezvisko ? rawUvazok : null

    setPreview(data)
    setSelectedSheet(data.selectedSheet)
    setMenoCol(nextMeno)
    setPriezviskoCol(nextPriezvisko)
    setUvazokCol(nextUvazok)
    setHasHeaderRow(data.hasHeaderRow)
    setRowFilter('all')
    setError(null)
  }

  const handlePickFile = async () => {
    if (picking || committing) return
    setPicking(true)
    setError(null)
    try {
      const result = await invoke<ImportFilePreview | null>('pick_import_employees_file')
      if (!mountedRef.current || !result) return
      applyInitialPreview(result)
    } catch (err) {
      if (!mountedRef.current) return
      const msg = String(err)
      setError(msg)
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri načítaní súboru: ' + msg,
        life: 4500
      })
    } finally {
      if (mountedRef.current) {
        setPicking(false)
      }
    }
  }

  const handleDownloadTemplate = async () => {
    if (exportingTemplate) return
    setExportingTemplate(true)
    try {
      const savedPath = await invoke<string | null>('export_employees_template')
      if (!mountedRef.current || !savedPath) return
      toastService.add({
        severity: 'success',
        summary: 'OK',
        detail: `Šablóna bola uložená: ${savedPath}`,
        life: 3500
      })
    } catch (err) {
      if (!mountedRef.current) return
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri ukladaní šablóny: ' + err,
        life: 4000
      })
    } finally {
      if (mountedRef.current) {
        setExportingTemplate(false)
      }
    }
  }

  const reloadPreview = async (
    nextSheet: string,
    nextMenoCol: number,
    nextPriezviskoCol: number,
    nextUvazokCol: number | null,
    nextHasHeaderRow: boolean,
    sheetChanged: boolean
  ) => {
    const requestId = ++previewRequestIdRef.current
    setPreviewLoading(true)
    setError(null)
    try {
      const updated = await invoke<ImportFilePreview>('preview_import_employees', {
        sheetName: nextSheet || null,
        menoCol: nextMenoCol,
        priezviskoCol: nextPriezviskoCol,
        uvazokCol: nextUvazokCol,
        hasHeaderRow: nextHasHeaderRow
      })
      if (!mountedRef.current || requestId !== previewRequestIdRef.current) return

      let finalPreview = updated
      let finalMeno = clampCol(nextMenoCol, updated.headers.length)
      let finalPriezvisko = clampCol(nextPriezviskoCol, updated.headers.length)
      let finalUvazok: number | null =
        nextUvazokCol !== null && nextUvazokCol < updated.headers.length ? nextUvazokCol : null

      if (sheetChanged) {
        const headerCount = updated.headers.length
        const resolvedMeno =
          updated.detectedMenoCol !== null
            ? clampCol(updated.detectedMenoCol, headerCount)
            : clampCol(nextMenoCol, headerCount)
        const fallbackPriezvisko = headerCount > 1 ? (resolvedMeno === 0 ? 1 : 0) : 0
        let resolvedPriezvisko =
          updated.detectedPriezviskoCol !== null
            ? clampCol(updated.detectedPriezviskoCol, headerCount)
            : clampCol(nextPriezviskoCol, headerCount)
        if (headerCount > 1 && resolvedPriezvisko === resolvedMeno) {
          resolvedPriezvisko = fallbackPriezvisko
        }
        const detectedUvazok =
          updated.detectedUvazokCol !== null && updated.detectedUvazokCol !== undefined
            ? clampCol(updated.detectedUvazokCol, headerCount)
            : null
        const resolvedUvazok =
          detectedUvazok !== null && detectedUvazok !== resolvedMeno && detectedUvazok !== resolvedPriezvisko
            ? detectedUvazok
            : null

        finalMeno = resolvedMeno
        finalPriezvisko = resolvedPriezvisko
        finalUvazok = resolvedUvazok

        if (
          resolvedMeno !== nextMenoCol ||
          resolvedPriezvisko !== nextPriezviskoCol ||
          resolvedUvazok !== nextUvazokCol
        ) {
          const refreshed = await invoke<ImportFilePreview>('preview_import_employees', {
            sheetName: updated.selectedSheet || null,
            menoCol: resolvedMeno,
            priezviskoCol: resolvedPriezvisko,
            uvazokCol: resolvedUvazok,
            hasHeaderRow: updated.hasHeaderRow
          })
          if (!mountedRef.current || requestId !== previewRequestIdRef.current) return
          finalPreview = refreshed
        }
      }

      setPreview(finalPreview)
      setSelectedSheet(finalPreview.selectedSheet)
      setHasHeaderRow(finalPreview.hasHeaderRow)
      setMenoCol(clampCol(finalMeno, finalPreview.headers.length))
      setPriezviskoCol(clampCol(finalPriezvisko, finalPreview.headers.length))
      setUvazokCol(finalUvazok !== null && finalUvazok < finalPreview.headers.length ? finalUvazok : null)
    } catch (err) {
      if (!mountedRef.current || requestId !== previewRequestIdRef.current) return
      const msg = String(err)
      setError(msg)
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri obnove náhľadu: ' + msg,
        life: 4000
      })
    } finally {
      if (mountedRef.current && requestId === previewRequestIdRef.current) {
        setPreviewLoading(false)
      }
    }
  }

  const handleSheetChange = (val: string | number) => {
    const nextSheet = String(val)
    setSelectedSheet(nextSheet)
    void reloadPreview(nextSheet, menoCol, priezviskoCol, uvazokCol, hasHeaderRow, true)
  }

  const handleMenoColChange = (val: string | number) => {
    const nextCol = Number(val)
    setMenoCol(nextCol)
    void reloadPreview(selectedSheet, nextCol, priezviskoCol, uvazokCol, hasHeaderRow, false)
  }

  const handlePriezviskoColChange = (val: string | number) => {
    const nextCol = Number(val)
    setPriezviskoCol(nextCol)
    void reloadPreview(selectedSheet, menoCol, nextCol, uvazokCol, hasHeaderRow, false)
  }

  const handleUvazokColChange = (val: string | number) => {
    const nextCol = String(val) === NO_UVAZOK_SENTINEL ? null : Number(val)
    setUvazokCol(nextCol)
    void reloadPreview(selectedSheet, menoCol, priezviskoCol, nextCol, hasHeaderRow, false)
  }

  const handleHeaderToggle = (checked: boolean) => {
    setHasHeaderRow(checked)
    void reloadPreview(selectedSheet, menoCol, priezviskoCol, uvazokCol, checked, false)
  }

  const handleCommit = async () => {
    if (!preview || committing || previewLoading || picking) return
    if (
      preview.headers.length < 2 ||
      menoCol === priezviskoCol ||
      (uvazokCol !== null && (uvazokCol === menoCol || uvazokCol === priezviskoCol)) ||
      preview.summary.validCount === 0
    ) {
      return
    }

    setCommitting(true)
    setError(null)
    try {
      const result = await invoke<ImportCommitResult>('commit_import_employees', {
        sheetName: selectedSheet || null,
        menoCol,
        priezviskoCol,
        uvazokCol,
        hasHeaderRow
      })
      if (!mountedRef.current) return

      const skippedTotal =
        result.skippedDuplicateActive +
        result.skippedDuplicateArchived +
        result.skippedDuplicateInFile +
        result.skippedInvalid
      const importedWord = pluralizeSk(result.importedCount, 'zamestnanec', 'zamestnanci', 'zamestnancov')

      const skippedParts: string[] = []
      if (result.skippedDuplicateActive > 0) skippedParts.push(`${result.skippedDuplicateActive} aktívnych duplicít`)
      if (result.skippedDuplicateArchived > 0) skippedParts.push(`${result.skippedDuplicateArchived} v archíve`)
      if (result.skippedDuplicateInFile > 0) skippedParts.push(`${result.skippedDuplicateInFile} v súbore`)
      if (result.skippedInvalid > 0) skippedParts.push(`${result.skippedInvalid} chybných`)

      const detail =
        skippedTotal > 0
          ? `Importovaných: ${result.importedCount} ${importedWord}. Preskočených: ${skippedTotal} (${skippedParts.join(', ')}).`
          : `Úspešne importovaných: ${result.importedCount} ${importedWord}.`

      toastService.add({
        severity: 'success',
        summary: 'Import dokončený',
        detail,
        life: 4500
      })

      await onImported()
      if (!mountedRef.current) return
      resetLocalState()
      onOpenChange(false)
    } catch (err) {
      if (!mountedRef.current) return
      const msg = String(err)
      setError(msg)
      toastService.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Chyba pri importe zamestnancov: ' + msg,
        life: 4500
      })
    } finally {
      if (mountedRef.current) {
        setCommitting(false)
      }
    }
  }

  const columnOptions = useMemo(() => {
    if (!preview) return []
    return preview.headers.map((header, idx) => ({
      value: idx,
      label: header.trim() ? `${idx + 1}. ${header.trim()}` : `Stĺpec ${idx + 1}`
    }))
  }, [preview])

  const uvazokColumnOptions = useMemo(
    () => [{ value: NO_UVAZOK_SENTINEL, label: 'Nepoužiť (100 %)' }, ...columnOptions],
    [columnOptions]
  )

  const duplicateTotal = useMemo(() => {
    if (!preview) return 0
    return (
      preview.summary.duplicateActiveCount +
      preview.summary.duplicateArchivedCount +
      preview.summary.duplicateInFileCount
    )
  }, [preview])

  const duplicateBreakdown = useMemo(() => {
    if (!preview || duplicateTotal === 0) return ''
    const parts: string[] = []
    if (preview.summary.duplicateActiveCount > 0) {
      parts.push(`Aktívni: ${preview.summary.duplicateActiveCount}`)
    }
    if (preview.summary.duplicateArchivedCount > 0) {
      parts.push(`V archíve: ${preview.summary.duplicateArchivedCount}`)
    }
    if (preview.summary.duplicateInFileCount > 0) {
      parts.push(`Duplicitné v súbore: ${preview.summary.duplicateInFileCount}`)
    }
    return parts.join(' • ')
  }, [preview, duplicateTotal])

  const skippedCount = useMemo(() => {
    if (!preview) return 0
    return preview.rows.length - preview.summary.validCount
  }, [preview])

  const visibleRows = useMemo(() => {
    if (!preview) return []
    if (rowFilter === 'valid') {
      return preview.rows.filter(r => r.status === 'valid')
    }
    if (rowFilter === 'skipped') {
      return preview.rows.filter(r => r.status !== 'valid')
    }
    return preview.rows
  }, [preview, rowFilter])

  const hasTooFewColumns = Boolean(preview && preview.headers.length < 2)
  const hasSameColumn = Boolean(preview && preview.headers.length >= 2 && menoCol === priezviskoCol)
  const hasUvazokCollision = Boolean(
    preview && uvazokCol !== null && (uvazokCol === menoCol || uvazokCol === priezviskoCol)
  )
  const showUvazokColumn = Boolean(
    preview && (uvazokCol !== null || preview.rows.some(r => (r.uvazokPercent ?? 100) !== 100))
  )
  const validCount = preview?.summary.validCount ?? 0
  const canCommit =
    Boolean(preview) &&
    !picking &&
    !previewLoading &&
    !committing &&
    !hasTooFewColumns &&
    !hasSameColumn &&
    !hasUvazokCollision &&
    validCount > 0

  const footerHint = useMemo(() => {
    if (!preview) return 'Podporované formáty: .xlsx, .xls, .ods, .csv'
    if (hasTooFewColumns) return 'Súbor musí obsahovať aspoň 2 stĺpce (Meno a Priezvisko).'
    if (hasSameColumn) return 'Stĺpec Meno a stĺpec Priezvisko nesmú byť rovnaké.'
    if (hasUvazokCollision) return 'Stĺpec Úväzok nesmie byť rovnaký ako stĺpec Meno alebo Priezvisko.'
    if (validCount === 0) return 'V súbore nie sú žiadni noví zamestnanci na import.'
    return 'Duplicitné a chybné riadky budú pri importe automaticky preskočené.'
  }, [preview, hasTooFewColumns, hasSameColumn, hasUvazokCollision, validCount])

  const isBusy = picking || previewLoading || committing

  return (
    <Dialog.Root
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) {
          handleClose(true)
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ui-dialog-overlay" />
        <Dialog.Content
          className="import-dialog-content"
          onEscapeKeyDown={event => {
            if (committing) {
              event.preventDefault()
            }
          }}
          onPointerDownOutside={event => {
            if (committing) {
              event.preventDefault()
            }
          }}
          onInteractOutside={event => {
            if (committing) {
              event.preventDefault()
            }
          }}
        >
          <div className="import-dialog-header">
            <div>
              <Dialog.Title className="ui-dialog-title">Hromadný import zamestnancov</Dialog.Title>
              <Dialog.Description className="ui-dialog-desc">
                Nahrajte tabuľku zamestnancov z Excelu alebo CSV a skontrolujte náhľad pred uložením.
              </Dialog.Description>
            </div>
            <button
              type="button"
              className="import-dialog-close"
              aria-label="Zavrieť"
              disabled={committing}
              onClick={() => handleClose(true)}
            >
              <XIcon className="icon" />
            </button>
          </div>

          <div className="import-dialog-body">
            {error && (
              <div className="eligibility-warning" role="alert">
                {error}
              </div>
            )}

            {!preview ? (
              <div className="import-dropzone">
                <FileSpreadsheetIcon className="import-dropzone-icon" aria-hidden="true" />
                <h2 className="import-dropzone-title">Vyberte tabuľku zamestnancov</h2>
                <p className="import-dropzone-desc">
                  Podporované formáty sú <strong>.xlsx, .xls, .ods a .csv</strong>. Stĺpce Meno a Priezvisko sa
                  rozpoznajú automaticky a existujúci (aktívni aj archivovaní) zamestnanci budú automaticky preskočení.
                </p>
                <div className="import-dropzone-actions">
                  <UiButton
                    severity="primary"
                    label="Vybrať súbor"
                    loading={picking}
                    disabled={picking}
                    onClick={() => void handlePickFile()}
                    icon={<FolderOpenIcon className="icon" />}
                  />
                  <UiButton
                    severity="secondary"
                    outlined
                    label="Stiahnuť šablónu (.xlsx)"
                    loading={exportingTemplate}
                    disabled={exportingTemplate}
                    onClick={() => void handleDownloadTemplate()}
                    icon={<DownloadIcon className="icon" />}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="import-file-bar">
                  <div className="import-file-meta">
                    <FileSpreadsheetIcon className="icon" aria-hidden="true" />
                    <span className="import-file-name">{preview.fileName}</span>
                    <span className="import-file-count">
                      {`(${preview.totalRows} ${pluralizeSk(preview.totalRows, 'riadok', 'riadky', 'riadkov')})`}
                    </span>
                  </div>
                  <div className="import-file-actions">
                    <UiButton
                      size="small"
                      severity="secondary"
                      outlined
                      label="Vybrať iný súbor"
                      loading={picking}
                      disabled={isBusy}
                      onClick={() => void handlePickFile()}
                      icon={<FolderOpenIcon className="icon" />}
                    />
                    <UiButton
                      size="small"
                      severity="secondary"
                      outlined
                      label="Stiahnuť šablónu"
                      loading={exportingTemplate}
                      disabled={exportingTemplate}
                      onClick={() => void handleDownloadTemplate()}
                      icon={<DownloadIcon className="icon" />}
                    />
                  </div>
                </div>

                {hasTooFewColumns ? (
                  <div className="eligibility-warning" role="alert">
                    Vybraný hárok obsahuje menej ako 2 stĺpce. Pre import zamestnancov sú potrebné aspoň stĺpce Meno a
                    Priezvisko.
                  </div>
                ) : null}

                <div className="import-mapping-grid">
                  {preview.sheetNames.length > 1 && (
                    <div className="import-mapping-field">
                      <label className="import-mapping-label" htmlFor="import-sheet-select">
                        Hárok
                      </label>
                      <UiSelect
                        inputId="import-sheet-select"
                        value={selectedSheet}
                        disabled={isBusy}
                        options={preview.sheetNames}
                        onValueChange={handleSheetChange}
                      />
                    </div>
                  )}

                  <div className="import-mapping-field">
                    <label className="import-mapping-label" htmlFor="import-meno-col">
                      Stĺpec Meno
                    </label>
                    <UiSelect
                      inputId="import-meno-col"
                      value={menoCol}
                      disabled={isBusy || columnOptions.length === 0}
                      invalid={hasSameColumn}
                      options={columnOptions}
                      optionLabel="label"
                      optionValue="value"
                      onValueChange={handleMenoColChange}
                    />
                  </div>

                  <div className="import-mapping-field">
                    <label className="import-mapping-label" htmlFor="import-priezvisko-col">
                      Stĺpec Priezvisko
                    </label>
                    <UiSelect
                      inputId="import-priezvisko-col"
                      value={priezviskoCol}
                      disabled={isBusy || columnOptions.length === 0}
                      invalid={hasSameColumn}
                      options={columnOptions}
                      optionLabel="label"
                      optionValue="value"
                      onValueChange={handlePriezviskoColChange}
                    />
                  </div>

                  <div className="import-mapping-field">
                    <label className="import-mapping-label" htmlFor="import-uvazok-col">
                      Stĺpec Úväzok (voliteľné)
                    </label>
                    <UiSelect
                      inputId="import-uvazok-col"
                      value={uvazokCol === null ? NO_UVAZOK_SENTINEL : uvazokCol}
                      disabled={isBusy || columnOptions.length === 0}
                      invalid={hasUvazokCollision}
                      options={uvazokColumnOptions}
                      optionLabel="label"
                      optionValue="value"
                      onValueChange={handleUvazokColChange}
                    />
                  </div>

                  <div className="import-mapping-field">
                    <label className="import-header-toggle" htmlFor="import-has-header">
                      <UiCheckbox
                        id="import-has-header"
                        checked={hasHeaderRow}
                        disabled={isBusy}
                        onCheckedChange={handleHeaderToggle}
                      />
                      <span>Prvý riadok je hlavička</span>
                    </label>
                  </div>
                </div>

                <div className="import-summary-bar">
                  <div className="import-summary-pills">
                    <UiTag value={`Na import: ${preview.summary.validCount}`} severity="success" />
                    {duplicateTotal > 0 && (
                      <UiTooltip text={duplicateBreakdown}>
                        <span>
                          <UiTag value={`Duplicitní: ${duplicateTotal}`} severity="warn" />
                        </span>
                      </UiTooltip>
                    )}
                    {preview.summary.invalidCount > 0 && (
                      <UiTag value={`Chybné: ${preview.summary.invalidCount}`} severity="danger" />
                    )}
                  </div>

                  <div className="import-filter-tabs" role="group" aria-label="Filter riadkov náhľadu">
                    <UiButton
                      size="small"
                      severity={rowFilter === 'all' ? 'primary' : 'secondary'}
                      outlined={rowFilter !== 'all'}
                      onClick={() => setRowFilter('all')}
                    >
                      {`Všetky (${preview.rows.length})`}
                    </UiButton>
                    <UiButton
                      size="small"
                      severity={rowFilter === 'valid' ? 'primary' : 'secondary'}
                      outlined={rowFilter !== 'valid'}
                      onClick={() => setRowFilter('valid')}
                    >
                      {`Na import (${preview.summary.validCount})`}
                    </UiButton>
                    <UiButton
                      size="small"
                      severity={rowFilter === 'skipped' ? 'primary' : 'secondary'}
                      outlined={rowFilter !== 'skipped'}
                      onClick={() => setRowFilter('skipped')}
                    >
                      {`Preskočené (${skippedCount})`}
                    </UiButton>
                  </div>
                </div>

                <div className="import-preview-scroll" aria-busy={previewLoading || undefined}>
                  <table className="import-preview-table">
                    <thead>
                      <tr>
                        <th className="import-row-num">#</th>
                        <th>Meno</th>
                        <th>Priezvisko</th>
                        {showUvazokColumn && <th>Úväzok</th>}
                        <th>Stav</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td colSpan={showUvazokColumn ? 5 : 4} className="empty-state">
                            {previewLoading ? 'Načítavam náhľad...' : 'Žiadne riadky pre vybraný filter.'}
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map(row => {
                          const meta = statusMeta(row.status)
                          return (
                            <tr key={row.rowNumber} className={meta.rowClass}>
                              <td className="import-row-num">{row.rowNumber}</td>
                              <td>{row.meno || '–'}</td>
                              <td>{row.priezvisko || '–'}</td>
                              {showUvazokColumn && (
                                <td className="table-num">
                                  {row.reason?.includes('úväzok') ? '–' : formatUvazokPercent(row.uvazokPercent)}
                                </td>
                              )}
                              <td>
                                <div className="status-cell">
                                  <UiTag value={meta.label} severity={meta.severity} />
                                  {row.reason && <span className="import-row-reason">{row.reason}</span>}
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="import-dialog-footer">
            <span className="import-dialog-footer-hint">{footerHint}</span>
            <div className="import-dialog-footer-actions">
              <UiButton
                type="button"
                severity="secondary"
                outlined
                disabled={committing}
                onClick={() => handleClose(true)}
              >
                Zrušiť
              </UiButton>
              {preview && (
                <UiButton
                  type="button"
                  severity="primary"
                  disabled={!canCommit}
                  loading={committing}
                  onClick={() => void handleCommit()}
                  icon={<UploadIcon className="icon" />}
                >
                  {`Importovať (${validCount})`}
                </UiButton>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
