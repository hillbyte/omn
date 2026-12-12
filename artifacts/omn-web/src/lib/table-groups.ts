export interface RecordGroup<T> {
  key: string
  label: string
  rows: T[]
}

export interface RecordGroupDefinition<T> {
  key: string
  label: string
  matches: (record: T) => boolean
}

export function groupRecords<T>(
  records: readonly T[],
  definitions: readonly RecordGroupDefinition<T>[],
  fallbackLabel = 'Other',
): RecordGroup<T>[] {
  const assigned = new Set<T>()
  const groups = definitions
    .map((definition) => {
      const rows = records.filter((record) => {
        if (assigned.has(record) || !definition.matches(record)) return false
        assigned.add(record)
        return true
      })

      return { key: definition.key, label: definition.label, rows }
    })
    .filter((group) => group.rows.length > 0)

  const ungrouped = records.filter((record) => !assigned.has(record))
  if (ungrouped.length > 0) groups.push({ key: 'unmapped', label: fallbackLabel, rows: ungrouped })

  return groups
}
