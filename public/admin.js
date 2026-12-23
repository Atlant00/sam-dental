'use strict'
const $ = s => document.querySelector(s)
const login = $('#login')
const panel = $('#panel')
const error = $('.error')
const rows = $('.admin-list')
const labels = {new:'Новая',calling:'В работе',booked:'Записан',closed:'Закрыта'}
const times = ['Любое время','09:00–12:00','12:00–16:00','16:00–19:00']
const dateFormat = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
let items = [], demo = false
let revision = 0

function reset() {
  revision++
  items = []
  rows.replaceChildren()
  login.hidden = false
  $('#logout').hidden = panel.hidden = true
  $('#search').value = $('#filter').value = ''
  login.reset()
}
async function request(path,data) {
  const response = await fetch('api/'+path,data ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  } : {cache:'no-store'})
  const result = await response.json()
  if (response.status === 401) reset()
  if (!response.ok) throw new Error(result.error)
  return result
}
function message(e) {
  error.textContent = e instanceof TypeError || e instanceof SyntaxError ? 'Сервер недоступен. Проверьте подключение.' : e.message
}
async function refresh(silent = false) {
  const id = ++revision
  try {
    const data = await request('requests')
    if (id !== revision) return
    items = data.items
    demo = data.mode === 'demo'
    $('#mode').textContent = demo ? 'Тестовый режим. Только вымышленные контакты.' : 'Время указано по Москве.'
    login.hidden = true
    panel.hidden = $('#logout').hidden = false
    error.textContent = ''
    render()
  } catch (e) { if (!silent || e.message !== 'Войдите в панель сотрудников') message(e) }
}
function node(tag,text) {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
async function edit(article, item, state) {
  if (!state && !confirm('Удалить эту заявку без возможности восстановления?')) return
  article.querySelectorAll('button,select').forEach(el => el.disabled = true)
  try {
    await request(state?'update':'delete',{id:item.id,version:item.version,state})
    await refresh()
  } catch (e) {
    if (!panel.hidden) render()
    message(e)
    error.scrollIntoView({block:'center'})
  }
}
function render() {
  const term = $('#search').value.toLowerCase().replace(/[\s()-]/g,'')
  const state = $('#filter').value
  const filtered = items.filter(i=>(!state || i.state === state) && (i.name+i.phone).toLowerCase().replace(/[\s()-]/g,'').includes(term))
  $('#count').textContent = filtered.length ? 'Показано '+filtered.length+' из '+items.length+' · Новых '+items.filter(i=>i.state==='new').length : 'Заявок нет'
  rows.replaceChildren()
  for (const item of filtered) {
    const article = document.createElement('article')
    const who = node('div','')
    who.append(node('strong',item.name),node('time',dateFormat.format(item.created)))
    const phone = node(demo?'span':'a',item.phone.replace(/^(\+7)(\d{3})(\d{3})(\d\d)(\d\d)$/,'$1 ($2) $3-$4-$5'))
    if (!demo) phone.href = 'tel:'+item.phone
    const select = document.createElement('select')
    select.setAttribute('aria-label','Статус заявки')
    for (const [value,name] of Object.entries(labels)) select.add(new Option(name,value))
    select.value = item.state
    select.onchange = () => edit(article,item,select.value)
    const remove = node('button','Удалить')
    remove.onclick = () => edit(article,item)
    article.append(who,phone,node('span',times[item.slot]),select,remove)
    rows.append(article)
  }
}
login.onsubmit = async e => {
  e.preventDefault()
  const submit = login.querySelector('button')
  submit.disabled = true
  try {
    await request('login',{secret:login.elements.secret.value})
    login.reset()
    await refresh()
  } catch (e) { message(e) } finally {submit.disabled=false}
}
$('#logout').onclick = async () => {
  try {await request('logout',{}); error.textContent = ''; reset()}
  catch(e) {message(e)}
}
$('#refresh').onclick = () => refresh()
$('#filter').onchange = $('#search').oninput = render
window.addEventListener('pageshow', () => refresh(true))
window.addEventListener('pagehide',reset)
