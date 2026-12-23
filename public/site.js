'use strict'
const $ = selector => document.querySelector(selector)
const all = selector => document.querySelectorAll(selector)
const menu = $('#nav')
const menuBtn = $('#hamburger')
const info = $('#service-info')
const booking = $('#booking')
const form = $('#request')
const policy = $('#policy')
const phone = form.elements.phone
const send = form.querySelector('button[type=submit]')
let sending = false
let mode = 'offline'
const hasBackend = document.documentElement.hasAttribute('data-backend')
$('#staff').hidden = !hasBackend

function toggleMenu(show) {
  menu.classList.toggle('open', show)
  menuBtn.setAttribute('aria-expanded', String(show))
}
menuBtn.onclick = () => toggleMenu(!menu.classList.contains('open'))
document.addEventListener('click', e => { if (!menuBtn.contains(e.target)) toggleMenu(false) })
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.classList.contains('open')) {
    toggleMenu(false)
    menuBtn.focus()
  }
})
all('[data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close())
all('dialog').forEach(dialog => dialog.addEventListener('click', e => {
  if (e.target !== dialog) return
  const r = dialog.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
}))
all('.service').forEach(btn => btn.onclick = () => {
  info.querySelector('.art').className = 'art a' + btn.dataset.id
  $('#service-title').textContent = btn.querySelector('.service-name').textContent
  info.querySelector('p').textContent = btn.querySelector('[hidden]').textContent
  info.showModal()
  info.scrollTop = 0
})

async function api(path, body) {
  const request = body === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch('api/' + path, { ...request, cache:'no-store', signal:controller.signal })
    const data = await response.json()
    if (!response.ok) throw Object.assign(new Error('Request failed'), {reason:data.error})
    return data
  } finally { clearTimeout(timer) }
}

function renderMode() {
  const demo = mode === 'demo'
  $('#offline').hidden = mode !== 'offline'
  form.hidden = mode === 'offline' || !$('#success').hidden
  $('#booking-note').textContent = demo
    ? 'Тестовая запись. Сохраним только пример в базе. В клинику он не поступит.'
    : 'Администратор перезвонит в рабочие часы и согласует с вами дату приёма.'
  for (const [el, sample] of [[form.elements.namedItem('name'), 'Анна'], [phone, '+7 (000) 000-00-00']]) {
    if (demo) el.value = sample
    else if (el.readOnly) el.value = ''
    el.readOnly = demo
  }
  send.textContent = demo ? 'Отправить тестовую заявку' : 'Отправить заявку'
}

async function setup() {
  try {
    const cfg = await api('config')
    if (!['demo', 'live'].includes(cfg.mode)) return
    mode = cfg.mode
    const messengers = {telegram:['Telegram','t.me'], whatsapp:['WhatsApp','wa.me'], max:['MAX','max.ru']}
    $('#social').replaceChildren()
    for (const [key,[title,host]] of Object.entries(messengers)) {
      if (!cfg.links?.[key]) continue
      const url = new URL(cfg.links[key])
      if (url.protocol !== 'https:' || url.hostname !== host) continue
      const link = document.createElement('a')
      link.href = url.href
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = title
      $('#social').append(link)
    }
    renderMode()
  } catch { /* Phone links remain available if the API is offline. */ }
}
if (hasBackend) setup()

all('[data-book]').forEach(btn => btn.onclick = () => {
  info.close()
  if (!sending) {
    $('#booking-title').textContent = 'Запись на консультацию'
    $('#success').hidden = true
    form.querySelector('.error').textContent = ''
    renderMode()
    if (mode === 'offline' && hasBackend) setup()
  }
  booking.showModal()
  booking.scrollTop = 0
})
all('[data-policy]').forEach(btn => btn.onclick = () => {
  const paras = mode === 'live' ? [
    'Я разрешаю ООО «С.А.М. - ДЕНТ ОБНИНСК» (Калужская область, г. Обнинск, проспект Маркса, д. 81, пом. 128) использовать мои имя, телефон и предпочтительное время звонка только для связи по моей заявке.',
    'Клиника может собирать, записывать, хранить, уточнять, использовать и удалять эти данные. Доступ предоставляется сотрудникам, работающим с заявками. Вместе с заявкой фиксируются дата и версия согласия.',
    'Данные заявки хранятся до 30 дней. Для отзыва согласия или удаления заявки обратитесь в клинику по указанному адресу или позвоните по телефону +7 (484) 397-99-22.'
  ] : [mode === 'demo' ? 'Проверка формы доступна только с вымышленными реквизитами. В базу сохраняются тестовая заявка, выбранное время звонка и отметка согласия. Звонка из клиники не будет.' : 'Сейчас доступна запись по телефону. Данные заявок через эту страницу не принимаются.']
  $('#policy-text').replaceChildren(...paras.map(t => {
    const p = document.createElement('p')
    p.textContent = t
    return p
  }))
  policy.showModal()
  policy.scrollTop = 0
})

function digitsOf(s) {
  let d = s.replace(/\D/g, '')
  if (d.length === 11 && /^[78]/.test(d)) d = d.slice(1)
  return d
}
phone.addEventListener('blur', () => {
  const d = digitsOf(phone.value)
  if (/^[3489]\d{9}$/.test(d)) phone.value = '+7 ('+d.slice(0,3)+') '+d.slice(3,6)+'-'+d.slice(6,8)+'-'+d.slice(8)
})
form.onsubmit = async e => {
  e.preventDefault()
  if (sending || mode === 'offline') return
  const error = form.querySelector('.error')
  const data = Object.fromEntries(new FormData(form))
  data.name = data.name.trim()
  data.consent = form.elements.consent.checked
  if (mode === 'live' && !/^[3489]\d{9}$/.test(digitsOf(data.phone))) {
    error.textContent = 'Проверьте номер. После +7 должно быть 10 цифр.'
    phone.focus()
    return
  }
  error.textContent = ''
  sending = true
  send.disabled = true
  send.textContent = 'Отправляем…'
  try {
    const result = await api('requests', { ...data, mode })
    if (!result.accepted) throw new Error('Unconfirmed')
    form.reset()
    form.hidden = true
    $('#booking-title').textContent = mode === 'demo' ? 'Тестовая заявка сохранена' : 'Заявка принята'
    $('#success p').textContent = mode === 'demo'
      ? 'Её можно посмотреть в панели сотрудников. Это проверка формы, звонка не будет.'
      : 'Администратор перезвонит вам в рабочие часы. Приём будет записан после подтверждения по телефону.'
    $('#success').hidden = false
    $('#success button').focus()
    booking.scrollTop = 0
  } catch (e) {
    error.textContent = e.reason || 'Нет подтверждения от сервера. Попробуйте ещё раз или позвоните по номеру +7 (484) 397-99-22.'
  } finally {
    sending = false
    send.disabled = false
    send.textContent = mode === 'demo' ? 'Отправить тестовую заявку' : 'Отправить заявку'
  }
}
