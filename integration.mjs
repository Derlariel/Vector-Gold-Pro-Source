// Browser-independent exercise of the view models, without network or an API key.
import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const html=fs.readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
const elements={},noop=()=>{},gradient={addColorStop:noop}
const ctx=new Proxy({createLinearGradient:()=>gradient},{get:(a,k)=>a[k]??noop})
function el(id){
 return elements[id]??=( {value:'',dataset:{},style:{},validity:{},textContent:'',contains:()=>false,
  hidden:false,getContext:()=>ctx,clientWidth:680,clientHeight:345,classList:{add:noop,toggle:noop,remove:noop},
  focus:noop,setAttribute:noop,showModal(){this.open=true},close(){this.open=false},checkValidity:()=>true})
}
for(const [,id] of html.matchAll(/id="([^"]+)"/g))el(id)
el('kind').value='market'
// Fix time away from release windows so order tests also run on CPI and FOMC days.
class TestClock extends Date { static now(){return Date.UTC(2026,11,18,12,0)} }
const app=vm.createContext({Date:TestClock,document:{getElementById:el,querySelectorAll:()=>[],addEventListener:noop},localStorage:{getItem:()=>null,setItem:noop},location:{hostname:'localhost'},window:{devicePixelRatio:1,addEventListener:noop},ResizeObserver:class{observe(){}},setInterval:noop,setTimeout:noop,clearTimeout:noop,clearInterval:noop,console,performance})
const run=code=>vm.runInContext(code,app)
for(const [,f] of html.matchAll(/<script src="(.*?)"/g))vm.runInContext(fs.readFileSync(new URL('./dist/'+f,import.meta.url),'utf8'),app,{filename:f})
assert.equal(el('sym').textContent,'XAU/USD')
assert.equal(run('structureHistory.at(-1).t'),run('currentBars.at(-2).t'))
assert(el('structureNow').textContent.includes('โซน'))
const closedState=run('JSON.stringify(structureHistory.at(-1))')
run('opts.structure=false; draw(); opts.structure=true; draw()')
assert.equal(run('JSON.stringify(structureHistory.at(-1))'),closedState)
run("choose('NVDA')")
assert.equal(el('sym').textContent,'NVDA')
assert.equal(el('price').textContent,'$184.62')
assert.equal(el('signal').className,'BUY')
assert.equal(el('send').disabled,false)
el('qty').value='10000';el('qty').oninput()
assert(el('send').disabled)
el('use').onclick()
el('send').onclick()
assert.equal(el('np').textContent,1)
el('sell').onclick();el('send').onclick()
assert.equal(el('np').textContent,0);assert.equal(el('equity').textContent,'$25,000.00')
el('line').onclick();el('candles').onclick()
el('auto').onclick();el('enable').onclick()
assert(run('ac.positions.NVDA.auto'))
run("processTick('NVDA',18000,now()+5000,500)")
assert.equal(run('ac.log[0].type'),'SL')
run("ac.autoLimits={loss:1,streak:1};render()")
assert.equal(run('bot'),null)
assert.match(el('lossStatus').textContent,/พักถึงวันถัดไป/)
el('auto').onclick()
assert.equal(run('bot'),null)
run("ac.autoLimits={loss:25000,streak:3}")
run("choose('RKLB')")
assert.equal(el('sym').textContent,'RKLB')
el('kind').value='limit';el('kind').onchange();el('send').onclick()
assert.equal(el('nl').textContent,1)
el('details').onclick();assert(el('body').innerHTML.includes('k-NN'))
el('test').onclick();el('csv').files=[];await el('run').onclick()
assert(el('result').innerHTML.includes('กำไรสุทธิ'))
run('resetFeed(true)')
assert(el('send').disabled);assert.equal(run('price(sym)'),0)
run('resetFeed(false)')
assert.equal(el('sym').textContent,'RKLB')
console.log('OK: render, guard, buy/sell, chart, auto, stop, watch, limit, analysis, backtest, feed isolation')
// Exercise IEX adapter with synthetic provider frames and a detached data store.
const sample=[{t:new Date(TestClock.now()-120000).toISOString(),o:40,h:41,l:39,c:40,v:301}]
let feed
app.EventSource=class {constructor(){feed=this} close(){}}
app.AbortSignal=AbortSignal
app.fetch=async url=>({ok:true,json:async()=>url.includes('/news/')?{news:[{headline:'Earnings call',source:'Test',created_at:new Date(TestClock.now()).toISOString()}]}:{bars:sample}})
run('connect(true)')
const emit=m=>feed.onmessage({data:JSON.stringify([m])})
emit({T:'subscription'})
await new Promise(resolve=>setImmediate(resolve))
assert(run('hold(sym)'));assert(!run('ready(sym)'))
emit({T:'t',S:'RKLB',p:40.20,t:new Date(TestClock.now()).toISOString(),s:30})
assert(run('ready(sym)'));assert.equal(run('price(sym)'),4020)
emit({T:'t',S:'RKLB',p:50.55,t:new Date(TestClock.now()-120000).toISOString(),s:30})
assert.equal(run('price(sym)'),4020)
feed.onerror()
assert(!run('ready(sym)'));assert(el('send').disabled)
console.log('OK: mocked feed, headline flag, stale trade, disconnect')

run('resetFeed(false);choose(GOLD)')
assert.equal(el('qty').step,'0.01')
el('qty').value='0.001';el('qty').oninput()
assert(el('send').disabled)
el('qty').value='0.01';el('qty').oninput()
el('plus').onclick();assert.equal(+el('qty').value,0.02)
el('minus').onclick()
el('send').onclick()
assert.equal(run('ac.positions[GOLD].qty'),100)
assert(el('table').innerHTML.includes('0.01 lot · 1.00 oz'))
el('send').onclick()
assert.equal(run('ac.log[0].pnl'),-30)
el('sell').onclick()
el('qty').value='0.01';el('qty').oninput()
el('send').onclick()
assert.equal(run('ac.positions[GOLD].dir'),-1)
el('send').onclick()
assert.equal(run('ac.log[0].pnl'),-30)
const mtNow=TestClock.now()
const frame={t:mtNow,bid:370210,ask:370245,mid:370227,symbol:'XAUUSDm',session:'12_34',version:'1',bars:[{t:Math.floor(mtNow/60000)*60000,o:370100,h:370500,l:370000,c:370120,v:0}]}
app.fetch=async()=>({ok:true,json:async()=>frame})
await run('connectGold()')
assert(run('ready(GOLD)'));assert.equal(run('price(GOLD)'),370227)
assert.equal(run('configOnly().spread'),35)
assert.equal(run("price('NVDA')"),0)
assert.equal(el('spread').disabled,true)
el('trialGo').onclick()
el('trialConfirm').onclick()
assert(run('running()'))
assert.equal(run('journal.tracks.length'),4)
const priorAccount=run('JSON.stringify(ac)')
const snap={...frame,t:mtNow+60000,bars:Array.from({length:200},(_,i)=>({...frame.bars[0],t:mtNow+(i-198)*60000}))}
TestClock.now=()=>snap.t
app.snap=snap
run('applyMT(snap); applyMT(snap)')
assert.equal(run('journal.tracks[0].checks'),1)
assert.equal(run('JSON.stringify(ac)'),priorAccount)
assert.equal(run('bot'),null)
assert(el('trialTable').innerHTML.includes('WAIT'))
// Regression: MT5 can refresh its entire file exactly on the minute boundary.
run('bot={s:GOLD,m:1}')
snap.t+=60000
snap.bars.push({...frame.bars[0],t:snap.t})
run('applyMT(snap)')
assert.equal(run('bot.checked'),mtNow+60000)
assert.equal(run('journal.tracks[0].checks'),2)
run("applyMT({error:'NO_BRIDGE'})")
assert(run('journal.ended'))
assert.equal(run('bot'),null)
assert(!run('ready(GOLD)'));assert(el('send').disabled)
console.log('OK: gold form, lot precision, MT5, isolated forward test, full bar reload and disconnect')
run("resetFeed(false);choose(GOLD);review('CPI')")
el('estimate0').value='0.2';el('reported0').value='0.4'
el('estimate1').value='0.2';el('reported1').value='0.3'
el('reported0').oninput()
assert(el('impact').innerHTML.includes('อาจกดดันทอง'))
run("review('NFP')")
el('estimate0').value='160';el('reported0').value='90'
el('estimate1').value='4.1';el('reported1').value='4.3'
el('estimate2').value='0.3';el('reported2').value='0.2'
el('reported0').oninput()
assert(el('impact').innerHTML.includes('อาจหนุนทอง'))
run("review('FOMC')")
el('estimate0').value='4.25';el('reported0').value='4.50';el('tone').value='1';el('tone').onchange()
assert(el('impact').innerHTML.includes('25 bp'))
el('test').onclick();el('csv').files=[];await el('run').onclick()
assert(el('result').innerHTML.includes('Long / Short'))
console.log('OK: CPI, NFP, FOMC previews and bidirectional backtest form')
