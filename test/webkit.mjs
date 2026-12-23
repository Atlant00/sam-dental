import {webkit} from 'playwright'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'sam-browser-'))
const key=randomBytes(32).toString('hex')
const base='http://127.0.0.1:39782'
const server=spawn(process.execPath,['server.mjs'],{env:{PORT:'39782',MODE:'demo',DATA_DIR:dir,ADMIN_SECRET:key},stdio:['ignore','pipe','inherit']})
let browser
try {
  await once(server.stdout,'data')
  browser=await webkit.launch()
  mkdirSync('artifacts',{recursive:true})
  const errors=[]
  for(const [width,height] of [[1440,940],[1024,768],[320,640],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},locale:'ru-RU',isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'})
    page.setDefaultTimeout(7500)
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(base,{waitUntil:'networkidle'})
    const layout=await page.evaluate(()=>({
      pageWidth:document.documentElement.scrollWidth,
      font:document.fonts.check('16px Manrope','Стоматология'),
      distance:Math.round(document.querySelector('.hero-art').getBoundingClientRect().top-document.querySelector('.time').getBoundingClientRect().bottom),
      heading:document.querySelector('h1').getBoundingClientRect().height,
      hero:document.querySelector('.hero-art img').naturalWidth,
      over:[...document.querySelectorAll('h1,h2,.service-name,.bar,.intro,.hero-copy')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className),
    }))
    console.log(width, layout)
    assert.equal(layout.pageWidth,width)
    if(width < 500) assert.ok(layout.distance >= 0)
    assert.ok(layout.font)
    assert.ok(layout.hero>900)
    assert.deepEqual(layout.over,[])
    if(width===390||width===1440){
      await page.screenshot({path:'artifacts/page-'+width+'.jpg',type:'jpeg',quality:86,fullPage:true})
      await page.screenshot({path:'artifacts/view-'+width+'.jpg',type:'jpeg',quality:88})
    }
    await page.locator('.service').nth(1).click()
    assert.equal(await page.locator('#service-title').textContent(),'Имплантация')
    await page.locator('#service-info [data-close]').click()
    if(width===390){
      await page.locator('#hamburger').click()
      await page.locator('nav a[href="#faq"]').click()
      await page.locator('summary').first().click()
      assert.equal(await page.locator('details[open]').count(),1)
      await page.locator('.hero [data-book]').click()
      await page.locator('#request [data-policy]').click()
      await page.locator('#policy button.btn').click()
      await page.locator('#agree').check()
      await page.locator('#request button[type=submit]').click()
      await page.locator('#success button').waitFor()
      assert.match(await page.locator('#booking-title').textContent(),/сохранена/)
      await page.locator('#success button').click()
      await page.goto(base+'/admin',{waitUntil:'networkidle'})
      await page.locator('#login input').fill(key)
      await page.locator('#login button').click()
      const row=page.locator('article')
      await row.waitFor()
      await row.locator('select').selectOption('calling')
      await page.locator('article select:not(:disabled)').waitFor()
      assert.equal(await row.locator('select').inputValue(),'calling')
      await page.locator('#filter').selectOption('new')
      assert.equal(await page.locator('article').count(),0)
      await page.locator('#filter').selectOption('calling')
      page.once('dialog',d=>d.accept())
      await page.locator('article button').click()
      await row.waitFor({state:'detached'})
      await page.locator('#logout').click()
      await page.locator('#login').waitFor()
    }
    await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('WebKit booking and staff flow passed')
}finally{
  await browser?.close()
  server.kill()
  rmSync(dir,{recursive:true,force:true})
}
