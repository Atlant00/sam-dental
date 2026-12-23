import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'

test('Callback storage, privacy, access and staff workflow', {timeout:30000}, async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sam-test-'))
  const secret=randomBytes(32).toString('hex')
  const base='http://127.0.0.1:39781'
  let child
  let origin=base
  let session=''
  const stop=async()=>{
    if(child && child.exitCode===null){
      const ended=once(child,'exit')
      child.kill()
      await ended
    }
  }
  async function start(mode){
    origin=mode==='live'?'https://clinic.example':base
    child=spawn(process.execPath,['server.mjs'],{
      env:{PATH:process.env.PATH,PORT:'39781',MODE:mode,ADMIN_SECRET:secret,
        DATA_DIR:dir,PUBLIC_ORIGIN:origin,APPROVED_POLICY:'yes'},
      stdio:['ignore','pipe','inherit']
    })
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Start failed')})])
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  function send(path,body,headers={}){
    return fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{
       Origin:origin,'Content-Type':'application/json',Cookie:session,...headers
    },body:body && JSON.stringify(body)})
  }
  async function login(){
    const r=await send('login',{secret})
    assert.equal(r.status,200)
    const cookie=r.headers.get('set-cookie')
    assert.match(cookie,/HttpOnly/)
    assert.match(cookie,/SameSite=Strict/)
    if(origin!==base) assert.match(cookie,/; Secure/)
    session=cookie.split(';')[0]
  }
  const get=async()=> (await (await send('requests')).json()).items
  const demo={mode:'demo',consent:true,slot:'2',phone:'not retained',name:'discard'}
  await start('demo')
  await t.test('assets and private routes',async()=>{
    for (const asset of ['/','/public/style.css','/public/site.js','/public/smile.webp','/admin','/site.js','/style.css','/admin.js','/admin.css','/mark.svg','/font.woff2','/font-ru.woff2','/smile.webp','/services.webp']){
      const r=await fetch(base+asset)
      assert.equal(r.status,200,asset)
      assert.ok((await r.arrayBuffer()).byteLength>100)
    }
    assert.equal((await fetch(base+'/var/demo.sqlite')).status,404)
    assert.equal((await fetch(base+'/server.mjs')).status,404)
    assert.equal((await send('requests')).status,401)
    assert.equal((await send('update',{})).status,401)
    assert.equal((await send('delete',{})).status,401)
    assert.equal((await send('login',{secret:'wrong'})).status,401)
    assert.equal((await send('requests',demo,{Origin:'https://elsewhere.example'})).status,403)
    assert.equal((await send('requests',{...demo,consent:false})).status,400)
    assert.equal((await send('requests',{...demo,slot:'9'})).status,400)
    assert.equal((await send('requests',{...demo,website:'bot'})).status,400)
  })
  await t.test('safe demo, duplicate requests and durable storage',async()=>{
    for(let i=0;i<2;i++)assert.equal((await send('requests',demo)).status,201)
    await login()
    const rows=await get()
    assert.equal(rows.length,1)
    assert.equal(rows[0].name,'Анна')
    assert.equal(rows[0].phone,'+70000000000')
    await stop()
    await start('demo')
    assert.equal((await send('requests')).status,401)
    await login()
    assert.deepEqual(await get(),rows)
  })
  await t.test('status, conflict, erasure and logout',async()=>{
    const [item]=await get()
    const key={id:item.id,version:item.version}
    assert.equal((await send('update',{...key,state:'unknown'})).status,400)
    assert.equal((await send('update',{...key,state:'booked'})).status,200)
    assert.equal((await send('delete',key)).status,409)
    const [edited]=await get()
    assert.equal(edited.state,'booked')
    assert.equal((await send('delete',{id:edited.id,version:edited.version})).status,200)
    assert.equal((await get()).length,0)
    assert.equal((await send('logout',{})).status,200)
    assert.equal((await send('requests')).status,401)
  })
  await stop()
  await start('live')
  await t.test('production path on isolated temporary storage with synthetic data',async()=>{
    await login()
    const item={mode:'live',name:'Тест',phone:'8 (900) 000-00-00',slot:'0',consent:true}
    assert.equal((await send('requests',demo)).status,409)
    for (const fields of [{phone:'1234'},{name:'<test>'},{phone:'foo'},{consent:false}])
      assert.equal((await send('requests',{...item,...fields})).status,400)
    assert.equal((await send('requests',item)).status,201)
    const [saved]=await get()
    assert.equal(saved.phone,'+79000000000')
    assert.equal(saved.name,item.name)
    assert.equal(saved.slot,0)
    for(let n=0;n<6;n++)await send('requests',item)
    assert.equal((await send('requests',item)).status,429)
    assert.equal((await get()).length,1)
  })
})
