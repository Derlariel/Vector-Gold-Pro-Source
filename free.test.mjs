import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {mt5Snapshot,quoteOf,historyOf,sourceURLs,parseRelease,releases} from './free-data.mjs'
const now=Date.parse('2026-12-18T09:30:00Z'),q='DEMO;123_44;XAUUSD.a;'+now/1000+';'+now+';3700.100;3700.450;100;100'
const series=(t=now)=>'123_44;XAUUSD.a\n'+Array.from({length:100},(_,i)=>[Math.floor(t/60000)*60-(99-i)*60,3700,3701,3699,3700].join(';')).join('\n')
test('MT5 quote uses executable sides rounded to cents',()=>{
 const p=quoteOf(q,now)
 assert.equal(p.bid,370010);assert.equal(p.ask,370045)
 assert.equal(p.mid,370027);assert.equal(p.stale,false)
 assert.equal(historyOf(series(),p,now).length,100)
})
test('reject non-demo, invalid symbol, expired bridge and crossed price',()=>{
 for(const bad of [q.replace('DEMO','REAL'),q.replace('XAUUSD','EURUSD'),q.replace('3700.450','3699'),q.replace('3700.100','NaN')])assert.throws(()=>quoteOf(bad,now))
 assert.throws(()=>quoteOf(q,now+7000),/NO_BRIDGE/)
 assert.throws(()=>quoteOf(q.replace(String(now)+';',String(now+10000)+';'),now),/CLOCK/)
 assert(quoteOf(q.replace(String(now)+';',String(now-100000)+';'),now).stale)
})
test('reject another session or invalid candles',()=>{
 const p=quoteOf(q,now)
 for(const bad of [series().replace('123_44','123_43'),series().replace('3701','3698'),series().split('\n').slice(0,20).join('\n')])assert.throws(()=>historyOf(bad,p,now))
})
test('snapshot reader returns bars on first request only for a given revision',async()=>{
 const dir=new URL('./mock-feed-'+process.pid+'/',import.meta.url)
 await mkdir(dir)
 try{
  const current=Date.now()
  const {fileURLToPath}=await import('node:url')
  const text=['DEMO','123_44','XAUUSD.a',Math.floor(current/1000),current,3700,3701,100,100].join(';')
  await writeFile(new URL('quote.csv',dir),text)
  await writeFile(new URL('minute.csv',dir),series(current))
  const first=await mt5Snapshot('',current,fileURLToPath(dir))
  assert.equal(first.bars.length,100)
  assert.equal((await mt5Snapshot(first.version,current,fileURLToPath(dir))).bars,undefined)
 }finally{
  const {rmdir}=await import('node:fs/promises')
  for(const f of ['quote.csv','minute.csv'])await rm(new URL(f,dir),{force:true})
  await rmdir(dir)
 }
})
const header='Data embargoed until 8:30 a.m. (ET) Friday, December 4, 2026 '
const cpi=header+'Consumer Price Index for All Urban Consumers (CPI-U) declined 0.3 percent on a seasonally adjusted basis. The index for all items less food and energy increased 0.1 percent this month.'
const nfp=header+'Total nonfarm payroll employment was essentially unchanged in November (-23,000), and the unemployment rate was 4.3 percent. Average hourly earnings for all employees on private nonfarm payrolls rose 9 cents, or 0.3 percent.'
const fed='December 09, 2026 <h3>Federal Reserve issues FOMC statement</h3> The target range for the federal funds rate was changed to 3-1/2 to 3-3/4 percent.'
test('release values have no invented consensus',()=>{
 assert.deepEqual(parseRelease('CPI',cpi,now).values,[[null,-.3],[null,.1]])
 assert.deepEqual(parseRelease('NFP',nfp,now).values,[[null,-23],[null,4.3],[null,.3]])
 assert.deepEqual(parseRelease('FOMC',fed,now).values,[[null,3.75]])
 assert.equal(parseRelease('FOMC',fed.replace('3-3/4','3.75'),now).values[0][1],3.75)
})
test('reject future, expired and malformed releases',()=>{
 assert.equal(parseRelease('CPI',cpi,now-30*86400000),null)
 assert.equal(parseRelease('NFP',nfp,now+120*86400000),null)
 assert.equal(parseRelease('FOMC','temporarily blocked',now),null)
 assert.equal(parseRelease('CPI',header+'Sample unrelated text',now),null)
})
test('fixed official endpoints, partial response and two-minute cache',async()=>{
 assert(sourceURLs(now).FOMC.endsWith('monetary20261209a.htm'))
 let calls=0
 const mock=async u=>{calls++;return {ok:!u.includes('empsit'),text:async()=>u.includes('cpi')?cpi:fed}}
 const a=await releases(now,mock),b=await releases(now+100,mock)
 assert.equal(calls,3);assert.deepEqual(a,b);assert.equal(a.length,2)
})
test('no MT5 order functions, paid data endpoints or embedded credentials',async()=>{
 const ea=await readFile(new URL('./VectorDemoFeed.mq5',import.meta.url),'utf8')
 assert.doesNotMatch(ea,/OrderSend|#import|CTrade|WebRequest|ACCOUNT_LOGIN|ACCOUNT_PASSWORD/i)
 assert.match(ea,/ACCOUNT_TRADE_MODE_DEMO/)
 for(const f of ['server.mjs','dist/mt5.js','dist/pro.js','free-data.mjs'])assert.doesNotMatch(await readFile(new URL(f,import.meta.url),'utf8'),/twelvedata|tradingeconomics|TE_API_KEY/i)
})
