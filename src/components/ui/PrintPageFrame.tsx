import type { ReactNode } from 'react'

interface PrintPageFrameProps {
  children: ReactNode
}

/**
 * Repeats top and bottom page margins across every printed page when
 * `@page { margin: 0; }` is used to hide browser print headers and footers.
 */
export function PrintPageFrame({ children }: PrintPageFrameProps) {
  return (
    <section className="print-only" aria-hidden="true">
      <table className="print-page-frame">
        <thead>
          <tr>
            <td>
              <div className="print-page-margin-top" />
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{children}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>
              <div className="print-page-margin-bottom" />
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
