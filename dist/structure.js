// All prices are cents. Input is chronological and contains completed candles only.
;((root)=>{
 'use strict'
 const names=['bias','high gap','low gap','BOS','CHoCH','sweep','bull OB','bear OB','bull FVG','bear FVG']
 const distance=(price,z)=>Math.max(0,z.low-price,price-z.high)
 function features(s,atr){
  const a=Math.max(1,atr)
  const recency=e=>e?e.dir*Math.max(0,1-(s.i-e.i)/12):0
  const proximity=z=>z?1/(1+distance(s.c,z)/a):0
  return [s.bias,s.high?(s.high.price-s.c)/a:0,s.low?(s.c-s.low.price)/a:0,
   recency(s.BOS),recency(s.CHoCH),recency(s.sweep),...s.zones.map(proximity)]
 }
 function scan(bars,step){
  let start=0,high,low,bias,BOS,CHoCH,sweep,zones
  return bars.map((b,i)=>{
   if(!i||b.t-bars[i-1].t!==step){
    start=i;high=low=BOS=CHoCH=sweep=null;bias=0;zones=[]
   }
   const events=[]
   // Confirm a strict 5-bar pivot only on the close of its second right neighbour.
   if(i-start>=4){
    const p=bars[i-2],others=[bars[i-4],bars[i-3],bars[i-1],b]
    if(others.every(v=>v.h<p.h))high={price:p.h,t:b.t,tag:!high?'H':p.h>high.price?'HH':p.h<high.price?'LH':'EQH'}
    if(others.every(v=>v.l>p.l))low={price:p.l,t:b.t,tag:!low?'L':p.l>low.price?'HL':p.l<low.price?'LL':'EQL'}
   }
   zones=zones.filter(z=>{
    if(i-z.i>=60)return false
    if(z.kind==='OB')return z.dir>0?b.c>=z.low:b.c<=z.high
    return z.dir>0?b.l>z.low:b.h<z.high
   })
   function zone(kind,dir,lo,hi){
    zones.push({kind,dir,low:lo,high:hi,t:b.t,i})
   }
   if(i-start>=2){
    const prev=bars[i-2]
    if(b.l>prev.h)zone('FVG',1,prev.h,b.l)
    if(b.h<prev.l)zone('FVG',-1,b.h,prev.l)
   }
   const up=high&&!high.broken,down=low&&!low.broken
   const dir=up&&b.c>high.price?1:down&&b.c<low.price?-1:0
   if(dir){
    const kind=bias&&bias!==dir?'CHoCH':'BOS'
    const level=dir>0?high:low
    const event={kind,dir,t:b.t,i,price:level.price}
    events.push(event)
    if(kind==='BOS')BOS=event
    else CHoCH=event
    bias=dir
    if(dir>0)high={...high,broken:true}
    else low={...low,broken:true}
    for(let j=i-1;j>=Math.max(start,i-10);j--){
     const v=bars[j]
     if((v.c-v.o)*dir<0){
      if(dir>0?b.c>=v.l:b.c<=v.h)zone('OB',dir,v.l,v.h)
      break
     }
    }
   }else{
    const above=up&&b.h>high.price&&b.c<high.price
    const below=down&&b.l<low.price&&b.c>low.price
    if(above||below){
     // Both sides swept in the same candle have no known intrabar ordering.
     sweep={kind:'Sweep',dir:above&&below?0:below?1:-1,t:b.t,i,price:above&&below?b.c:below?low.price:high.price}
     events.push(sweep)
    }
   }
   // Nearest active zone per type and direction. Later zones win ties.
   const nearest=[null,null,null,null]
   for(const z of zones){
    const k=(z.kind==='OB'?0:2)+(z.dir<0?1:0)
    if(!nearest[k]||distance(b.c,z)<=distance(b.c,nearest[k]))nearest[k]=z
   }
   return {i,t:b.t,c:b.c,bias,high,low,events,BOS,CHoCH,sweep,zones:nearest}
  })
 }
 root.Structure={scan,features,names}
})(globalThis)
