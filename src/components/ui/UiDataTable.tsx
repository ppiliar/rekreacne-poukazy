import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowDown as ArrowDownIcon,
  ArrowUp as ArrowUpIcon,
  ArrowUpDown as ArrowUpDownIcon
} from 'lucide-react'

export interface TableColumn<T = any> {
  key: string
  label: string
  sortable?: boolean
  sortField?: string
  sortValue?: (row: T) => string | number | null | undefined
  sortFn?: (a: T, b: T) => number
  align?: 'left' | 'right'
  minWidth?: string
  width?: string
  render?: (row: T) => ReactNode
}

export interface UiDataTableProps<T = any> {
  value: T[]
  columns: TableColumn<T>[]
  dataKey?: string
  sortField?: string
  sortOrder?: number
  loading?: boolean
  onSort?: (payload: { sortField: string; sortOrder: 1 | -1 }) => void
  onRowClick?: (row: T) => void
  renderCell?: (colKey: string, row: T) => ReactNode
  empty?: ReactNode
}

function isEmptySortValue(val: unknown): boolean {
  return val === null || val === undefined || val === '' || val === '-'
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest('button, a, input, select, textarea, [role="button"], [role="menuitem"]')
  )
}

export function UiDataTable<T extends Record<string, any>>({
  value,
  columns,
  dataKey = 'ID',
  sortField,
  sortOrder,
  loading = false,
  onSort,
  onRowClick,
  renderCell,
  empty
}: UiDataTableProps<T>) {
  const [userSort, setUserSort] = useState<{
    field: string
    order: 1 | -1
    baseField: string | undefined
    baseOrder: number | undefined
  } | null>(null)

  const isControlled = Boolean(onSort && sortField !== undefined)
  const useUserSort =
    !isControlled &&
    userSort !== null &&
    userSort.baseField === sortField &&
    userSort.baseOrder === sortOrder

  const activeSortField = isControlled
    ? sortField || ''
    : useUserSort
      ? userSort.field
      : sortField || ''
  const activeSortOrder: 1 | -1 = isControlled
    ? sortOrder === -1
      ? -1
      : 1
    : useUserSort
      ? userSort.order
      : sortOrder === -1
        ? -1
        : 1

  const activeColumn = useMemo(
    () => columns.find(col => (col.sortField || col.key) === activeSortField),
    [columns, activeSortField]
  )

  const toggleSort = (col: TableColumn<T>) => {
    const field = col.sortField || col.key
    const nextOrder: 1 | -1 = activeSortField === field ? (activeSortOrder === 1 ? -1 : 1) : 1
    if (!isControlled) {
      setUserSort({ field, order: nextOrder, baseField: sortField, baseOrder: sortOrder })
    }
    onSort?.({ sortField: field, sortOrder: nextOrder })
  }

  const getAriaSort = (col: TableColumn<T>): 'ascending' | 'descending' | 'none' | undefined => {
    if (!col.sortable) return undefined
    const field = col.sortField || col.key
    if (activeSortField !== field) return 'none'
    return activeSortOrder === 1 ? 'ascending' : 'descending'
  }

  const sortedRows = useMemo(() => {
    if (!activeSortField) return value
    const order = activeSortOrder

    return [...value].sort((a, b) => {
      if (activeColumn?.sortFn) {
        return activeColumn.sortFn(a, b) * order
      }

      const va = activeColumn?.sortValue ? activeColumn.sortValue(a) : a?.[activeSortField]
      const vb = activeColumn?.sortValue ? activeColumn.sortValue(b) : b?.[activeSortField]

      const aEmpty = isEmptySortValue(va)
      const bEmpty = isEmptySortValue(vb)
      if (aEmpty && bEmpty) return 0
      if (aEmpty) return 1
      if (bEmpty) return -1

      if (va === vb) return 0

      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * order
      }

      return String(va).localeCompare(String(vb), 'sk', { numeric: true, sensitivity: 'base' }) * order
    })
  }, [value, activeSortField, activeSortOrder, activeColumn])

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>, row: T) => {
    if (!onRowClick) return
    if (isInteractiveTarget(event.target)) return
    onRowClick(row)
  }

  return (
    <div className={`ui-table-wrap${loading ? ' ui-table-wrap--loading' : ''}`}>
      {loading && sortedRows.length > 0 && (
        <div className="ui-table-loading" aria-live="polite">
          Načítavam...
        </div>
      )}

      <table className="ui-table" aria-busy={loading || undefined}>
        <thead>
          <tr>
            {columns.map(col => {
              const isActive = Boolean(col.sortable && activeSortField === (col.sortField || col.key))
              const thClasses = [
                col.sortable ? 'ui-th--sortable' : '',
                isActive ? 'ui-th--active' : ''
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <th
                  key={col.key}
                  style={{
                    minWidth: col.minWidth,
                    width: col.width,
                    textAlign: col.align || 'left'
                  }}
                  className={thClasses || undefined}
                  aria-sort={getAriaSort(col)}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      className={`ui-th-btn${col.align === 'right' ? ' ui-th-btn--right' : ''}`}
                      onClick={() => toggleSort(col)}
                    >
                      <span>{col.label}</span>
                      {activeSortField === (col.sortField || col.key) && activeSortOrder === 1 ? (
                        <ArrowUpIcon className="ui-sort-icon" aria-hidden="true" />
                      ) : activeSortField === (col.sortField || col.key) && activeSortOrder === -1 ? (
                        <ArrowDownIcon className="ui-sort-icon" aria-hidden="true" />
                      ) : (
                        <ArrowUpDownIcon className="ui-sort-icon ui-sort-icon--muted" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span>{col.label}</span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>

        <tbody>
          {!sortedRows.length ? (
            <tr>
              <td colSpan={columns.length} className="ui-td-empty">
                {loading ? (
                  <div className="empty-state" aria-live="polite">
                    Načítavam...
                  </div>
                ) : (
                  (empty ?? <div className="empty-state">Žiadne záznamy.</div>)
                )}
              </td>
            </tr>
          ) : (
            sortedRows.map((row, rowIndex) => (
              <tr
                key={String(row[dataKey] ?? rowIndex)}
                className={`ui-tr${onRowClick ? ' ui-tr--clickable' : ''}`}
                onClick={onRowClick ? event => handleRowClick(event, row) : undefined}
              >
                {columns.map(col => {
                  const custom = col.render ? col.render(row) : renderCell ? renderCell(col.key, row) : undefined
                  return (
                    <td key={col.key} style={{ textAlign: col.align || 'left' }}>
                      {custom !== undefined ? custom : (row[col.key] as ReactNode)}
                    </td>
                  )
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
