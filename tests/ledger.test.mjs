import test from 'node:test'
import assert from 'node:assert/strict'
import {parseAmount, readEntries, summarize} from '../ledger.mjs'

test('Десятичные суммы переводятся в целые копейки', () => {
  assert.equal(parseAmount('0,01'), 1)
  assert.equal(parseAmount('1.1'), 110)
  assert.equal(parseAmount(' 100 '), 10000)
  assert.equal(parseAmount('999999999,99'), 99999999999)
})

test('Отклоняет ноль, знаки, лишнюю точность и переполнение поля', () => {
  for (const invalid of ['', '0.00', '-5', '+1', '1e3', '2.001', '1000000000', 'NaN']) {
    assert.equal(parseAmount(invalid), null)
  }
})

test('Доход и расход меняют только выбранный бюджет', () => {
  const entries = [
    {group: 'family', category: 'Продукты', amount: -2551, time: 100},
    {group: 'family', category: 'Подарок', amount: 30000, time: 200}
  ]
  const family = summarize('family', readEntries(JSON.stringify(entries)))
  assert.equal(family.income, 4230000)
  assert.equal(family.expense, 632551)
  assert.equal(family.balance, 850000 + 4230000 - 632551)
  assert.deepEqual(summarize('personal', entries), summarize('personal', []))
})

test('Повреждённые записи не включаются в баланс', () => {
  assert.throws(() => readEntries('{'))
  assert.throws(() => readEntries('[{"group":"family","amount":0.1,"time":1,"category":"Подарок"}]'))
  assert.deepEqual(readEntries(null), [])
})
