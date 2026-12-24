import { displayColumns, truncateToColumns } from '../progress/progress-model'

export type BandSegment = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

export type BandRow = BandSegment[]

export const GAP = '  '
export const DONE_COLOR = '#8FD39A'
export const BLOCKED_COLOR = '#F48C8C'
export const ATTENTION_COLOR = '#F2A05A'

export function rowText(row: BandRow): string {
  return row.map(segment => segment.text).join('')
}

export function rowColumns(row: BandRow): number {
  return displayColumns(rowText(row))
}

export function truncateRow(row: BandRow, widthColumns: number): BandRow {
  const truncated: BandRow = []
  let columnsLeft = widthColumns

  for (const segment of row) {
    if (columnsLeft <= 0) break

    const text = truncateToColumns(segment.text, columnsLeft)
    columnsLeft -= displayColumns(text)
    truncated.push({ ...segment, text })
    if (text !== segment.text) break
  }

  return truncated.filter(segment => segment.text !== '')
}
