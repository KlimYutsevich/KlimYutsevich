import {categories, groups, parseAmount, readEntries, summarize} from './ledger.mjs'

const $ = selector => document.querySelector(selector)
const icons = {
  trophy: 'M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 6 5 6m11-6h4q0 6-5 6M12 15v5m-4 0h8',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  Кафе: 'M3 8h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2',
  Продукты: 'M4 8h16l1 13H3zM8 10V7a4 4 0 0 1 8 0v3',
  Зарплата: 'M4 7h17v13H3V6l14-3v4m4 5h-6v4h6',
  Дом: 'M2 11 12 3l10 8m-17-2v12h5v-6h4v6h5V9',
  Транспорт: 'M4 11l2-6h12l2 6M3 18h18v-7H3zM5 18v2m14-2v2M6 14h2m8 0h2',
  Подарок: 'M3 8h18v4H3zM5 12v9h14v-9M12 21V8C1 8 9-3 12 8c3-11 11 0 0 0',
  Другое: 'M5 12h1m5 0h1m5 0h1'
}
function icon(name, slash = false) {
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="${icons[name]}${slash ? 'M3 3L21 21' : ''}"/></svg>`
}

const key = 'finlad.demo.v1'
let group = 'personal', kind = 'expense', masked = false, expanded = false
let entries = []
try {
  entries = readEntries(localStorage.getItem(key))
} catch {
  $('#notice').textContent = 'Не удалось прочитать демо. Показаны примеры. Запись отключена.'
  $('#add').disabled = true
}

function money(value) {
  if (masked) return '•••••'
  return (value / 100).toLocaleString('ru-RU', {
    style: 'currency', currency: 'RUB', minimumFractionDigits: value % 100 ? 2 : 0
  })
}

function render() {
  const {rows, income, expense, balance} = summarize(group, entries)
  for (const button of document.querySelectorAll('[data-group]')) {
    button.setAttribute('aria-pressed', button.dataset.group === group)
  }
  $('#balance').textContent = money(balance)
  $("#balance").classList.toggle('compact', !masked && Math.abs(balance) >= 100000000)
  $('#income').textContent = money(income)
  $('#expense').textContent = money(expense)
  $('#eye').innerHTML = icon('eye', masked)
  $('#eye').setAttribute('aria-label', masked ? 'Показать суммы' : 'Скрыть суммы')
  $('#award').classList.toggle('earned', !!entries.length)
  $('#hint').textContent = entries.length ? 'Получено! Ты записал первую операцию.' : 'Добавь первую операцию, чтобы получить награду.'
  $('#more').hidden = rows.length <= 4
  $('#more').textContent = expanded ? 'Свернуть' : 'Все (' + rows.length + ')'
  $('#rows').replaceChildren()
  for (const row of expanded ? rows : rows.slice(0, 4)) {
    const li = document.createElement('li')
    const positive = row.amount > 0
    const caption = row.time ? new Date(row.time).toLocaleString('ru-RU', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
    }) : 'Пример'
    li.innerHTML = `<i>${icon(row.category)}</i><div><span></span><small></small></div><b></b>`
    li.querySelector('i').dataset.category = row.category
    li.querySelector('span').textContent = row.category
    li.querySelector('small').textContent = caption
    li.querySelector('b').textContent = (masked ? '' : positive ? '+' : '−') + money(Math.abs(row.amount))
    if (positive) li.className = 'positive'
    $('#rows').append(li)
  }
}

function setKind(value) {
  kind = value
  for (const button of document.querySelectorAll('[data-kind]')) {
    button.setAttribute('aria-pressed', button.dataset.kind === kind)
  }
  $('#category').replaceChildren(...categories[kind].map(label => new Option(label, label)))
}

for (const button of document.querySelectorAll('[data-group]')) button.onclick = () => {
  group = button.dataset.group
  expanded = false
  render()
}
for (const button of document.querySelectorAll('[data-kind]')) button.onclick = () => setKind(button.dataset.kind)
for (const button of document.querySelectorAll('.close')) button.onclick = () => button.closest('dialog').close()
$('#more').onclick = () => { expanded = !expanded; render() }
$('#eye').onclick = () => { masked = !masked; render() }
$('#award').innerHTML = $('#medal').innerHTML = icon('trophy')
$('#award').onclick = () => $('#achievements').showModal()
$('#add').onclick = () => {
  $('#title').textContent = groups[group].name + ' · Операция'
  $('#amount').value = ''
  $('#error').textContent = ''
  setKind('expense')
  $('#editor').showModal()
}

let timer
$('#form').onsubmit = event => {
  event.preventDefault()
  const amount = parseAmount($('#amount').value)
  if (!amount) {
    $('#error').textContent = 'Введи сумму от 0,01 до 999 999 999,99 ₽. Например, 150,50.'
    return
  }
  const row = {group, category: $('#category').value, amount: kind === 'expense' ? -amount : amount, time: Date.now()}
  try {
    const next = [row, ...readEntries(localStorage.getItem(key))]
    summarize(group, next)
    localStorage.setItem(key, JSON.stringify(next))
    entries = next
  } catch {
    $('#error').textContent = 'Не удалось сохранить операцию. Проверь хранилище браузера.'
    return
  }
  $('#editor').close()
  render()
  window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success')
  $('#toast').textContent = entries.length === 1 ? 'Получено достижение «Первый шаг»' : 'Операция сохранена'
  clearTimeout(timer)
  timer = setTimeout(() => { $('#toast').textContent = '' }, 2500)
}
render()
