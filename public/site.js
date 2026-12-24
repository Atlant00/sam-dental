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
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function dismiss(dialog) {
  if (reduced.matches || dialog.classList.contains('closing')) return dialog.close()
  dialog.classList.add('closing')
  setTimeout(() => { dialog.classList.remove('closing'); dialog.close() }, 165)
}
all('[data-close]').forEach(btn => btn.onclick = () => dismiss(btn.closest('dialog')))
all('dialog').forEach(dialog => dialog.addEventListener('click', e => {
  if (e.target !== dialog) return
  const r = dialog.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss(dialog)
}))
all('.service').forEach(btn => btn.onclick = () => {
  info.querySelector('.art').className = 'art a' + btn.dataset.id
  $('#service-title').textContent = btn.querySelector('.service-name').textContent
  info.querySelector('p').textContent = btn.querySelector('[hidden]').textContent
  $('#into-calc').hidden = btn.dataset.id === '5'
  info.dataset.id = btn.dataset.id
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
// Motion is optional. Every section remains available without it.
const header = $('header')
const targets = Array.from(all('#nav a[href^="#"]'), a => ({a,section:$(a.hash)}))
let frame = 0
function onScroll(){
  frame = 0
  header.classList.toggle('solid', scrollY > 26)
  const threshold = innerHeight * .42
  for (const {a,section} of targets) {
    const rect = section.getBoundingClientRect()
    a.classList.toggle('active',rect.top<=threshold && rect.bottom>threshold)
  }
}
onScroll()
window.addEventListener('scroll',()=>{ if(!frame) frame=requestAnimationFrame(onScroll) },{passive:true})
if(!reduced.matches && 'IntersectionObserver' in window){
  const show = new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting) continue
      const el=entry.target
      const delay = el.classList.contains('service') ? Math.round(el.getBoundingClientRect().left / innerWidth*210) : 0
      setTimeout(()=>el.classList.remove('pending'),delay)
      show.unobserve(el)
    }
  },{rootMargin:'0px 0px 50px 0px'})
  document.documentElement.classList.add('js-motion')
  all('[data-reveal]').forEach(el=>{
    if(el.getBoundingClientRect().top < innerHeight) return
    el.classList.add('pending')
    el.addEventListener('focusin',()=>el.classList.remove('pending'))
    show.observe(el)
  })
}
function showHours(){
  const stamp = new Date(Date.now()+3*3600000)
  const day = stamp.getUTCDay(), hour=stamp.getUTCHours()
  $('#status').textContent = day===0 || (day===6 && hour>=19) ? 'Откроемся в пн, 09:00' :
    hour<9 ? 'Сегодня с 09:00' : hour<19 ? 'Сегодня до 19:00' : 'Завтра с 09:00'
}
showHours()
setInterval(showHours,60000)
all('details summary').forEach(summary=>{
  const details=summary.parentElement
  const p=details.querySelector('p')
  let anim
  summary.addEventListener('click',e=>{
    if(reduced.matches || !p.animate)return
    e.preventDefault()
    if(anim)anim.finish()
    const closing=details.open
    if(!closing)details.open=true
    const frames=[{height:'0px',opacity:0,paddingBottom:'0px'},{height:p.scrollHeight+'px',opacity:1,paddingBottom:'22px'}]
    p.style.overflow='hidden'
    anim=p.animate(closing ? frames.reverse() : frames,{duration:closing?200:330,easing:'cubic-bezier(.15,.72,.24,1)'})
    const thisAnim=anim
    anim.onfinish=()=>{
      if(anim!==thisAnim)return
      if(closing)details.open=false
      p.style.overflow=''
      anim=null
    }
  })
})

// Interactive shade study
const shade=$('#compare input')
function setShade(){
  $('#compare').style.setProperty('--split',shade.value+'%')
  shade.setAttribute('aria-valuetext','Исходный оттенок занимает '+shade.value+'%')
}
shade.addEventListener('input',setShade)
setShade()

// Estimate is calculated in the browser. No choice or cost goes to the API.
const rows=Array.from(all('.costs .row'))
const rubles=new Intl.NumberFormat('ru-RU')
const money=value=>rubles.format(value)+' ₽'
const total=$('#total')
function paintCost(){
  const items=[]
  let cost=0
  for (const row of rows){
    const quantity=Number(row.querySelector('output').value)
    const price=Number(row.dataset.price)*quantity
    row.querySelector('[data-delta="-1"]').disabled=quantity<=0
    row.querySelector('[data-delta="1"]').disabled=quantity>=Number(row.dataset.max)
    if(quantity===0)continue
    cost+=price
    const line=document.createElement('div')
    const name=document.createElement('span')
    const amount=document.createElement('b')
    name.textContent=row.querySelector('b').textContent+(quantity>1?' × '+quantity:'')
    amount.textContent=money(price)
    line.append(name,amount)
    items.push(line)
  }
  $('#basket').replaceChildren(...(items.length?items:['Выберите услуги для расчёта']))
  $('#clear').disabled=!items.length
  total.value=money(cost)
  if(!reduced.matches)total.animate?.([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:245,easing:'ease-out'})
}
function setQty(row,delta){
  const qty=row.querySelector('output')
  qty.value=String(Math.max(0,Math.min(Number(row.dataset.max),Number(qty.value)+delta)))
  paintCost()
}
all('[data-delta]').forEach(b=>b.onclick=()=>setQty(b.closest('.row'),Number(b.dataset.delta)))
$('#clear').onclick=()=>{
  rows.forEach(row=>row.querySelector('output').value='0')
  paintCost()
}
$('#into-calc').onclick=()=>{
  const row=rows[Number(info.dataset.id)]
  if(!row)return
  info.close()
  setQty(row,1)
  $('#estimate').scrollIntoView({block:'start'})
  if(!reduced.matches)row.animate?.([{background:'#d9f4ed'},{background:'transparent'}],{duration:1700})
}
paintCost()

// Swipe, keyboard and tap navigation
const quotes=$('#quotes'), pages=all('.pager button'), notes=all('#quotes figure')
let current=0
function selectReview(index){
  current=(index+notes.length)%notes.length
  notes.forEach((note,n)=>{
    note.hidden=current!==n
    pages[n].setAttribute('aria-pressed',String(n===current))
  })
}
pages.forEach((b,n)=>b.onclick=()=>selectReview(n))
quotes.setAttribute('aria-live','polite')
quotes.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault()
  selectReview(current+(e.key==='ArrowRight'?1:-1))
}
let startX
quotes.onpointerdown=e=>{startX=e.clientX}
quotes.onpointercancel=()=>{startX=undefined}
quotes.onpointerup=e=>{
  if(Math.abs(e.clientX-startX)>36)selectReview(current+(e.clientX<startX?1:-1))
  startX=undefined
}

$('#copy').onclick=async()=>{
  const span=$('#copy span')
  const address='Калужская область, Обнинск, проспект Маркса, 81'
  try {
    await navigator.clipboard.writeText(address)
    span.textContent='Адрес скопирован'
    setTimeout(()=>span.textContent='Скопировать адрес',2400)
  }catch{window.prompt('Скопируйте адрес',address)}
}

// Map centre is the building at 55.123214 N, 36.605647 E.
const map=$('.map'), layer=$('#district')
let dx=-29,dy=-42, zoom=1, drag
const limitTo=(value,edge)=>Math.max(-edge,Math.min(value,edge))
function drawMap(){
  const min=Math.max(.68,map.clientWidth/1460,map.clientHeight/1000)
  zoom=Math.max(min,Math.min(2.4,zoom))
  dx=limitTo(dx,Math.max(0,730*zoom-map.clientWidth/2))
  dy=limitTo(dy,Math.max(0,500*zoom-map.clientHeight/2))
  layer.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')'
  layer.style.setProperty('--inv',String(1/zoom))
  $('[data-zoom="-1"]').disabled=zoom<=min+.001
  $('[data-zoom="1"]').disabled=zoom>=2.4
}
all('[data-zoom]').forEach(btn=>btn.onclick=()=>{
  const direction=Number(btn.dataset.zoom)
  if(direction===0){dx=-29;dy=-42;zoom=1}
  else{
    const prev=zoom
    zoom=Math.min(2.4,Math.max(.68,zoom*(direction===1?1.32:1/1.32)))
    dx*=zoom/prev
    dy*=zoom/prev
  }
  drawMap()
})
layer.onpointerdown=e=>{
  if(e.target.closest('a')||!e.isPrimary||e.button!==0)return
  layer.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX-dx,y:e.clientY-dy}
  layer.classList.add('dragging')
}
layer.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  dx=e.clientX-drag.x;dy=e.clientY-drag.y;drawMap()
}
layer.onlostpointercapture=()=>{drag=null;layer.classList.remove('dragging')}
window.addEventListener('resize',()=>{if(innerWidth>1040)toggleMenu(false);drawMap()})
drawMap()
