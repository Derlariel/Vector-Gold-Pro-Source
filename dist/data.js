const universe={
 XAUUSD:['Gold Spot · USD/oz',368420,'#493511'],
 NVDA:['NVIDIA Corporation',18462,'#76b900'],AAPL:['Apple Inc.',23702,'#eee'],TSLA:['Tesla, Inc.',34218,'#ed2939'],MSFT:['Microsoft',42573,'#111'],AMZN:['Amazon.com',21759,'#17283d'],GOOGL:['Alphabet Inc.',17832,'#fff'],META:['Meta Platforms',60853,'#fff'],RKLB:['Rocket Lab',5528,'#252934'],AMD:['AMD',15474,'#222'],PLTR:['Palantir',11264,'#fff'],NFLX:['Netflix',10256,'#202125'],SPY:['SPDR S&P 500',61000,'#2256c2'],QQQ:['Invesco QQQ',50750,'#206ac0'],AVGO:['Broadcom',32566,'#da214b'],COIN:['Coinbase',23500,'#185bf2']
}
function seed(s){return [...s].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,31)}
function random(n){return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)}
function demo(s,now,offset=0){
 const rnd=random(seed(s)+offset),target=universe[s]?.[1]||5000+seed(s)%23000
 const t=Math.floor(now/300000)*300000+120000,N=6403,bars=[]
 let price=target,drift=0
 for(let i=0;i<N;i++){
  if(i%28===0)drift=(rnd()-.5)*.00074
  let o=price,c=Math.max(5,Math.round(price*(1+drift+(rnd()+rnd()+rnd()-1.5)*.00195)))
  if(s==='NVDA'&&i>=N-403){
   const path=[18045,18078,18032,18157,18101,18128,18046,17997,18076,18030,18151,18188,18148,18250,18287,18211,18240,18158,18108,18160,18127,18220,18266,18225,18321,18380,18321,18292,18350,18271,18257,18333,18418,18372,18478,18410,18425,18365,18405,18460,18462]
   const j=i-(N-403),k=Math.floor(j/10),x=j%10
   if(!j)o=path[0]
   c=Math.round(path[k]+((path[k+1]??path[k])-path[k])*(x+1)/10+(rnd()-.5)*24)
  }
  const v=s==='XAUUSD'?0:Math.floor(1200+rnd()**2*14000+Math.abs(c-o)*80)
  bars.push({t:t-(N-1-i)*60000,o,c,h:Math.max(o,c)+Math.floor(rnd()*target*.001),l:Math.max(1,Math.min(o,c)-Math.floor(rnd()*target*.001)),v})
  price=c
 }
 const delta=target-price
 for(let i=0;i<N;i++){
  const b=bars[i],adjust=s==='NVDA'?i<N-403?18045-bars[N-404].c:0:delta
  for(const k of ['o','h','l','c'])b[k]=Math.max(1,b[k]+adjust)
 }
 const end=bars.at(-1);end.c=target;end.h=Math.max(end.h,target);end.l=Math.min(end.l,target)
 return bars
}
function update(bars,p,t,v){
 const last=bars.at(-1),bucket=Math.floor(t/60000)*60000
 if(!last||bucket>last.t){bars.push({o:p,c:p,h:p,l:p,v,t:bucket});if(bars.length>10000)bars.shift();return}
 if(last.t===bucket){last.c=p;last.h=Math.max(last.h,p);last.l=Math.min(last.l,p);last.v+=v}
}
globalThis.D={universe,demo,update}
