import { useMemo, useState, type ReactNode } from 'react'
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
  onSort?: (payload: { sortField: string; sortOrder: number }) => void
  renderCell?: (colKey: string, row: T) => ReactNode
  empty?: ReactNode
}

export function UiDataTable<T extends Record<string, any>>({
  value,
  columns,
  dataKey = 'ID',
  sortField,
  sortOrder,
  loading = false,
  onSort,
  renderCell,
  empty
}: UiDataTableProps<T>) {
  const [internalSort, setInternalSort] = useState<{ field: string; order: number }>({
    field: sortField || '',
    order: sortOrder || 1
  })

  const isControlled = Boolean(onSort && sortField !== undefined)
  const activeSortField = isControlled ? sortField || '' : internalSort.field
  const activeSortOrder = isControlled ? sortOrder || 1 : internalSort.order

  const toggleSort = (col: TableColumn<T>) => {
    const field = col.sortField || col.key
    const nextOrder = activeSortField === field ? (activeSortOrder === 1 ? -1 : 1) : 1
    if (!isControlled) {
      setInternalSort({ field, order: nextOrder })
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
    const order = activeSortOrder === -1 ? -1 : 1

    return [...value].sort((a, b) => {
      const va = a?.[activeSortField]
      const vb = b?.[activeSortField]

      if (va === vb) return 0
      if (va === null || va === undefined || va === '') return 1
      if (vb === null || vb === undefined || vb === '') return -1

      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * order
      }

      return String(va).localeCompare(String(vb), 'sk', { numeric: true, sensitivity: 'base' }) * order
    })
  }, [value, activeSortField, activeSortOrder])

  return (
    <div className={`ui-table-wrap${loading ? ' ui-table-wrap--loading' : ''}`}>
      {loading && (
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
                  onClick={col.sortable ? () => toggleSort(col) : undefined}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      className={`ui-th-btn${col.align === 'right' ? ' ui-th-btn--right' : ''}`}
                    >
                      <span>{col.label}</span>
                      {activeSortField === (col.sortField || col.key) && activeSortOrder === 1 ? (
                        <ArrowUpIcon className="ui-sort-icon" />
                      ) : activeSortField === (col.sortField || col.key) && activeSortOrder === -1 ? (
                        <ArrowDownIcon className="ui-sort-icon" />
                      ) : (
                        <ArrowUpDownIcon className="ui-sort-icon ui-sort-icon--muted" />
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
                {empty ?? <div className="empty-state">Žiadne záznamy.</div>}
              </td>
            </tr>
          ) : (
            sortedRows.map((row, rowIndex) => (
              <tr key={String(row[dataKey] ?? rowIndex)} className="ui-tr">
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
