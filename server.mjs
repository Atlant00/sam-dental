import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const env = process.env
const live = env.MODE === 'live'
if (env.MODE && !['demo','live'].includes(env.MODE)) throw Error('MODE = demo or live')
const port = Number(env.PORT || 3000)
const codespace = !live && !env.PUBLIC_ORIGIN && env.CODESPACES==='true' && env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
const fallback = codespace ? 'https://'+env.CODESPACE_NAME+'-'+port+'.'+env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN : 'http://127.0.0.1:'+port
const origin = new URL(env.PUBLIC_ORIGIN || fallback)
const secure = origin.protocol === 'https:'
if (!secure && !['127.0.0.1','localhost','[::1]'].includes(origin.hostname)) throw Error('Set HTTPS PUBLIC_ORIGIN')
if (live && (!secure || !env.DATA_DIR || !env.ADMIN_SECRET || env.APPROVED_POLICY !== 'yes')) {
  throw Error('Live mode needs HTTPS, persistent DATA_DIR, ADMIN_SECRET and approved privacy text')
}
const token = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest()
const secret = env.ADMIN_SECRET || token()
if (secret.length < 24) throw Error('ADMIN_SECRET must have at least 24 characters')
if (!env.ADMIN_SECRET && (!secure || codespace) && !env.HOST) console.log('Локальный деморежим. Временный пароль панели:', secret)
else if (!env.ADMIN_SECRET) throw Error('Set ADMIN_SECRET when exposing the demo')
const adminHash = digest(secret)
const mode = live ? 'live' : 'demo'
const dir = resolve(env.DATA_DIR || './var')
mkdirSync(dir, {recursive:true, mode:0o700})
process.umask(0o077)
const db = new DatabaseSync(resolve(dir, mode + '.sqlite'))
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;")
db.exec("CREATE TABLE IF NOT EXISTS requests (" +
  "id TEXT PRIMARY KEY, created INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, " +
  "slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 3), consent_version TEXT NOT NULL, " +
  "state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new','calling','booked','closed')), " +
  "version INTEGER NOT NULL DEFAULT 1); " +
  "CREATE INDEX IF NOT EXISTS req_created ON requests(created DESC); " +
  "CREATE INDEX IF NOT EXISTS req_phone ON requests(phone,created DESC)")
const insert = db.prepare('INSERT INTO requests(id,created,name,phone,slot,consent_version) VALUES(?,?,?,?,?,?)')
const duplicate = db.prepare("SELECT 1 FROM requests WHERE phone=? AND slot=? AND created>? AND state IN ('new','calling')")
const list = db.prepare('SELECT id,name,phone,slot,state,created,version FROM requests ORDER BY created DESC')
const change = db.prepare("UPDATE requests SET state=?,version=version+1 WHERE id=? AND version=?")
const remove = db.prepare('DELETE FROM requests WHERE id=? AND version=?')
const expire = db.prepare('DELETE FROM requests WHERE created<=?')
const links = {}
for (const [key,host] of Object.entries({telegram:'t.me',whatsapp:'wa.me',max:'max.ru'})) {
  const value = env[key.toUpperCase()+'_URL']
  if (!value) continue
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.host !== host || url.username || url.password || url.pathname.length < 2) throw Error('Check '+key+' link')
  links[key] = url.href
}
const publicDir = fileURLToPath(new URL('./public/',import.meta.url))
const assets = new Map()
const mime = {'.txt':'text/plain; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'}
const homepage = readFileSync(new URL('./index.html',import.meta.url),'utf8')
  .replace('<html lang="ru">','<html lang="ru" data-backend>')
assets.set('/index.html',{body:Buffer.from(homepage),type:mime['.html']})
for (const file of ['design.css','obninsk.svg','portrait.webp','tone.webp','display-ru.woff2','display-en.woff2','italic-ru.woff2','italic-en.woff2','Cormorant-OFL.txt','dentistry.webp','admin.html','style.css','site.js','admin.js','admin.css','mark.svg','chevron.svg','OFL.txt','smile.webp','services.webp','font.woff2','font-ru.woff2']) {
  if (!existsSync(publicDir+file)) throw Error('Missing public file: '+file)
  const asset = {body:readFileSync(publicDir+file), type:mime[extname(file)] || 'font/woff2'}
  assets.set('/'+file,asset)
  if (!file.startsWith('admin.')) assets.set('/public/'+file,asset)
}
assets.set('/',assets.get('/index.html'))
assets.set('/admin',assets.get('/admin.html'))
const sessions = new Map(), counters = new Map()
const minute = 60000, lifetime = 8*60*minute
function cleanup() {
  const now = Date.now()
  expire.run(now - (live ? 30 : 1)*86400000)
  for (const [k,v] of counters) if (v.until <= now) counters.delete(k)
  for (const [k,v] of sessions) if (v <= now) sessions.delete(k)
}
cleanup()
setInterval(cleanup, minute).unref()
function limit(key, cap, length) {
  const now = Date.now()
  let counter = counters.get(key)
  if (!counter || counter.until <= now) {
    if (counters.size >= 10000) return true
    counter = {n:0,until:now+length}
    counters.set(key,counter)
  }
  return ++counter.n > cap
}
const cookieName = secure ? '__Host-sam' : 'sam'
function cookie(value,age) {
  return cookieName+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')
}
function sessionKey(req) {
  const entry = (req.headers.cookie || '').split(/;\s*/).find(line => line.startsWith(cookieName+'='))
  return digest(entry?.slice(cookieName.length+1) || '').toString('hex')
}
function normalize(input) {
  if (typeof input.name !== 'string' || typeof input.phone !== 'string' || input.phone.length > 24) return
  const name = input.name.trim().replace(/ +/g,' ')
  const phone = input.phone.replace(/[()\s-]/g,'').replace(/^(?:\+?7|8)(?=\d{10}$)/,'')
  if (!/^[\p{L}][\p{L} '\u2019-]{0,59}$/u.test(name) || !/^[3489]\d{9}$/.test(phone)) return
  return {name,phone:'+7'+phone}
}
async function readJson(req) {
  if (Number(req.headers['content-length']) > 4096) throw Error()
  let size = 0, parts = []
  for await (const chunk of req) {
    if ((size += chunk.length)>4096) throw Error()
    parts.push(chunk)
  }
  const input = JSON.parse(Buffer.concat(parts).toString('utf8'))
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error()
  return input
}
async function handle(req,res) {
  const path = req.url.split('?')[0], method = req.method
  const get = method === 'GET' || method === 'HEAD'
  const headers = {
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
    'Cache-Control':'no-store','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  }
  if (!live) headers['X-Robots-Tag'] = 'noindex, nofollow'
  const reply = (code,body) => {
    res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(body))
  }
  const fail = (status,error) => reply(status,{error})
  if (get && assets.has(path)) {
    const asset = assets.get(path)
    if (asset.type.startsWith('image/') || asset.type.startsWith('font/')) headers['Cache-Control']='public, max-age=86400'
    res.writeHead(200,{...headers,'Content-Type':asset.type,'Content-Length':asset.body.length})
    return res.end(asset.body)
  }
  if (get && path==='/api/config') return reply(200,{mode,links})
  if (!['/api/login','/api/logout','/api/requests','/api/update','/api/delete'].includes(path)) return fail(404,'Страница не найдена')
  if (!get && method!=='POST' || get && path!=='/api/requests') return fail(405,'Метод недоступен')
  const sid = sessionKey(req)
  const authed = sessions.get(sid) > Date.now()
  if ((get || !['/api/login','/api/requests'].includes(path)) && !authed) return fail(401,'Войдите в панель сотрудников')
  if (get) return reply(200,{mode,items:list.all()})
  if (req.headers.origin!==origin.origin || req.headers['content-type']?.split(';')[0]!=='application/json') {
    return fail(403,'Не удалось подтвердить адрес сайта')
  }
  const client = (env.TRUST_PROXY==='yes' && req.headers['x-real-ip']) || req.socket.remoteAddress
  const slow = () => fail(429,'Слишком много попыток. Попробуйте позже.')
  if (limit('all:'+client,100,minute)) return slow()
  let input
  try { input = await readJson(req) } catch { return fail(400,'Ошибка в данных формы') }
  if (path==='/api/login') {
    if (limit('login:'+client,8,15*minute)) return slow()
    if (typeof input.secret !== 'string' || !timingSafeEqual(adminHash,digest(input.secret))) return fail(401,'Неверный пароль')
    const value = token()
    sessions.delete(sid)
    sessions.set(digest(value).toString('hex'),Date.now()+lifetime)
    headers['Set-Cookie']=cookie(value,lifetime/1000)
    return reply(200,{ok:true})
  }
  if (path==='/api/logout') {
    sessions.delete(sid)
    headers['Set-Cookie']=cookie('',0)
    return reply(200,{ok:true})
  }
  if (path==='/api/requests') {
    if (limit('new:'+client,12,10*minute) || limit('global',240,10*minute)) return slow()
    if (input.mode !== mode) return fail(409,'Страница обновилась. Перезагрузите её.')
    if (input.website || input.consent!==true || !['0','1','2','3'].includes(input.slot)) return fail(400,'Проверьте время звонка и согласие')
    const contact = live ? normalize(input) : { name:'Анна', phone:'+70000000000' }
    if (!contact) return fail(400,'Укажите имя и проверьте номер телефона')
    const slot = Number(input.slot)
    const now = Date.now()
    if (!duplicate.get(contact.phone,slot,now-(live ? 10*minute : 3000))) {
      insert.run(randomUUID(),now,contact.name,contact.phone,slot,live?'callback-v1':'demo-v1')
    }
    return reply(201,{accepted:true})
  }
  if (typeof input.id !== 'string' || !Number.isSafeInteger(input.version)) return fail(400,'Некорректная заявка')
  const deleting = path==='/api/delete'
  if (!deleting && !['new','calling','booked','closed'].includes(input.state)) return fail(400,'Проверьте статус')
  const result = deleting ? remove.run(input.id,input.version) : change.run(input.state,input.id,input.version)
  if (!result.changes) return fail(409,'Заявка была изменена. Обновите список.')
  reply(200,{ok:true})
}
const server = createServer({requestTimeout:15000,headersTimeout:12000}, (req,res)=>{
  handle(req,res).catch(()=>{
    if (!res.headersSent) res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'})
    res.end(JSON.stringify({error:'Сервер временно недоступен. Позвоните в клинику.'}))
  })
})
server.listen(port,env.HOST || '127.0.0.1',()=>console.log('SAM-Dent',mode,origin.origin))
function stop() { server.close(()=>{db.close();process.exit(0)}) }
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,stop)
