export const groups = {
  personal: {name: 'Личное', opening: 4250000, examples: [
    ['Кафе', -32000], ['Продукты', -185050], ['Зарплата', 8500000], ['Транспорт', -19000]
  ]},
  family: {name: 'Семья', opening: 850000, examples: [
    ['Дом', -340000], ['Продукты', -290000], ['Другое', 4200000]
  ]}
}
export const categories = {
  expense: ['Продукты', 'Кафе', 'Транспорт', 'Дом', 'Другое'],
  income: ['Зарплата', 'Подарок', 'Другое']
}

export function parseAmount(input) {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(input.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) || null
}

export function summarize(group, entries) {
  const changes = entries.filter(row => row.group === group)
  const {opening, examples} = groups[group]
  const rows = [...changes, ...examples.map(([category, amount]) => ({category, amount}))]
  let income = 0, expense = 0
  for (const {amount} of rows) {
    if (amount > 0) income += amount
    else expense -= amount
  }
  if (![opening + income, expense].every(Number.isSafeInteger)) throw new RangeError()
  return {rows, income, expense, balance: opening + income - expense}
}

export function readEntries(raw) {
  const entries = JSON.parse(raw ?? '[]')
  if (!Array.isArray(entries) || !entries.every(row =>
    row && Object.hasOwn(groups, row.group) && Number.isSafeInteger(row.amount) &&
    row.amount !== 0 && categories[row.amount > 0 ? 'income' : 'expense'].includes(row.category) &&
    Number.isFinite(new Date(row.time).getTime())
  )) throw new Error('Invalid entries')
  for (const group of Object.keys(groups)) summarize(group, entries)
  return entries
}
