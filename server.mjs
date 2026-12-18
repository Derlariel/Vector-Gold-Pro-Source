import http from 'node:http'
import fs from 'node:fs'
const port=Number(process.env.PORT||4147),host='127.0.0.1',origin='http://'+host+':'+port
const key=process.env.APCA_API_KEY_ID,secret=process.env.APCA_API_SECRET_KEY
const enabled=key?.startsWith('PK')&&!!secret
const files=['index.html','desk.css','app.js','chart.js','ui.js','data.js','live.js','engine.js','gold.js','contracts.js','macro.js','pro.js']
const tdKey=process.env.TWELVE_DATA_API_KEY
const server=http.createServer(async(req,res)=>{
 const send=(code,body)=>{res.writeHead(code);res.end(body)}
 if(req.method!=='GET'||req.headers.host!==host+':'+port||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')return send(403,'Forbidden')
 const url=new URL(req.url,origin),path=url.pathname.slice(1)||'index.html'
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 if(files.includes(path)){
  res.setHeader('Content-Type',(path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8')
  return send(200,fs.readFileSync(new URL('./dist/'+path,import.meta.url)))
 }
 if(['gold/min','gold/hour','gold/stream'].includes(path)){
  if(!tdKey)return send(503,'Gold feed not configured')
  const auth=encodeURIComponent(tdKey)
  if(path!=='gold/stream'){
   const query=path==='gold/min'?'interval=1min&outputsize=5000':'interval=1h&outputsize=240'
   try{
    const reply=await fetch('https://api.twelvedata.com/time_series?symbol=XAU%2FUSD&timezone=UTC&'+query+'&apikey='+auth,{redirect:'error',signal:AbortSignal.timeout(15000)})
    const json=await reply.json()
    res.setHeader('Content-Type','application/json')
    return Array.isArray(json.values)?send(200,JSON.stringify({values:json.values})):send(502,'{}')
   }catch{return send(502,'{}')}
  }
  res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
  res.write(': ready\n\n')
  const ws=new WebSocket('wss://ws.twelvedata.com/v1/quotes/price?apikey='+auth)
  ws.onopen=()=>ws.send(JSON.stringify({action:'subscribe',params:{symbols:'XAU/USD'}}))
  ws.onmessage=e=>{
   try{
    const {event,symbol,timestamp,price,status}=JSON.parse(e.data)
    if(event==='price'||event==='subscribe-status')res.write('data: '+JSON.stringify({event,symbol,timestamp,price,status})+'\n\n')
   }catch{res.end()}
  }
  const timer=setInterval(()=>{if(ws.readyState===1)ws.send('{"action":"heartbeat"}')},10000)
  ws.onclose=ws.onerror=()=>res.end()
  res.on('close',()=>{clearInterval(timer);ws.close()})
  return
 }
 if(path==='macro'){
  const token=process.env.TE_API_KEY
  if(!token)return send(503,'Calendar not configured')
  const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
  try{
   const u='https://api.tradingeconomics.com/calendar/country/united%20states/'+day(-40)+'/'+day(60)+'?f=json&c='+encodeURIComponent(token)
   const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(12000)})
   const rows=await r.json()
   if(!r.ok||!Array.isArray(rows))return send(502,'[]')
   res.setHeader('Content-Type','application/json')
   return send(200,JSON.stringify(rows.filter(x=>x.Country==='United States').map(({Date,Country,Event,Forecast,Actual})=>({Date,Country,Event,Forecast,Actual}))))
  }catch{return send(502,'[]')}
 }
 if(!enabled)return send(503,'Paper API keys not configured')
 const match=/^data\/(bars|news)\/([A-Z][A-Z0-9.]{0,7})$/.exec(path)
 if(match){
  const [,type,s]=match
  const endpoint=type==='bars'?'/v2/stocks/'+s+'/bars?timeframe=1Min&feed=iex&sort=desc&limit=8500&start='+new Date(Date.now()-50*86400000).toISOString():'/v1beta1/news?symbols='+s+'&sort=desc&limit=8&start='+new Date(Date.now()-3*86400000).toISOString()
  try{
   const reply=await fetch('https://data.alpaca.markets'+endpoint,{headers:{'APCA-API-KEY-ID':key,'APCA-API-SECRET-KEY':secret},redirect:'error',signal:AbortSignal.timeout(15000)})
   res.setHeader('Content-Type','application/json')
   return send(reply.status,reply.ok?await reply.text():'{}')
  }catch{return send(502,'Market data unavailable')}
 }
 if(path!=='stream')return send(404,'Not found')
 const trades=(url.searchParams.get('symbols')||'').split(',')
 if(trades.length>20||trades.some(s=>!/^[A-Z][A-Z0-9.]{0,7}$/.test(s)))return send(400,'Invalid symbols')
 res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
 res.write(': ready\n\n')
 const ws=new WebSocket('wss://stream.data.alpaca.markets/v2/iex')
 ws.onopen=()=>ws.send(JSON.stringify({action:'auth',key,secret}))
 ws.onmessage=e=>{
  const messages=JSON.parse(e.data)
  if(messages.some(m=>m.msg==='authenticated'))ws.send(JSON.stringify({action:'subscribe',trades}))
  const safe=messages.filter(m=>m.T==='t'||m.T==='subscription'||m.T==='error')
  if(safe.length)res.write('data: '+JSON.stringify(safe)+'\n\n')
 }
 const timer=setInterval(()=>res.write(': ping\n\n'),15000)
 ws.onclose=ws.onerror=()=>res.end()
 res.on('close',()=>{clearInterval(timer);ws.close()})
})
server.listen(port,host,()=>console.log('Vector local '+origin+' · Paper data '+(enabled?'configured':'offline')))
