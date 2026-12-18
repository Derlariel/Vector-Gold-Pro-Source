const $=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)]
const paths={
grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
flask:'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
clock:'M3 11a9 9 0 1 1 2 7M3 5v6h5M12 7v5l3 2',down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',
gear:'M9 5l1-3h4l1 3 2 1 3-.3 2 3.6-2.2 2v2l2 2-2 3.5-3-.6-2 1L14 22h-4l-1-3-2-1-3 .6-2-3.5 2-2v-2l-2-2 2-3.5 3 .5z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
plus:'M5 12h14M12 5v14',minus:'M5 12h14',wallet:'M20 8V6H5a2 2 0 0 1 0-4h12v4M3 4v15a2 2 0 0 0 2 2h15v-5M21 10h-5a3 3 0 0 0 0 6h5zM16 13h.1',
fx:'M3 20q5 2 6-8l1-6q1-5 6-3M5 10h9M14 13l7 7m0-7-7 7',expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
candle:'M7 2v4m0 11v4M4 6h6v11H4zM17 3v7m0 8v4m-3-12h6v8h-6z',trend:'M2 18l7-9 5 5 8-10',
spark:'M10 2c1 8 2 9 9 10-7 1-8 2-9 10-1-8-2-9-9-10 7-1 8-2 9-10zM19 2v6m-3-3h6m-3 12v4m-2-2h4',
layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',bot:'M12 7V3H9M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2zM8 12v3m8-3v3M1 12v3m22-3v3',
download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',x:'M5 5l14 14M19 5 5 19'}
function icon(i,n=18){return '<svg viewBox="0 0 24 24" width="'+n+'" height="'+n+'" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>'}
all('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i))
const marks={
 XAUUSD:'<path fill="#ffdb83" d="M3 15h8l2 6H1zm10-1h8l2 7h-8zM8 5h8l2 7H6z"/><path fill="#d5942c" d="M3 15h8l-2 2H2zm10-1h8l-2 2h-5zM8 5h8l-2 2H7z"/>',
 NVDA:'<path fill="white" d="M1 12Q11 2 24 8v10h-11v3H9v-3Q3 16 1 12Z"/><path fill="#76b900" d="M9 7h4v11H9zm-6 5q10-9 19 0-8 11-16 0 6-6 12 0l-3 3-3-4-3 1q4 7 11 0-8-8-16 0 3 5 8 5v2q-6 0-9-7"/>',
 AAPL:'<path d="M17 1q0 5-5 5 0-4 5-5M21 8q-4 4 1 9-3 7-6 6-4-2-7 0Q4 24 2 13 2 4 10 7q2 1 4 0 4-2 7 1" fill="#14171a"/>',
 TSLA:'<path fill="white" d="M1 5Q12 1 23 5l-1 2Q12 3 2 7zm1 3q5-2 9-2l1 2 1-2q5 0 9 2l-2 3-5-2-3 14L9 9l-5 2z"/>',
 MSFT:['#f35325','#81bc06','#05a6f0','#ffba08'].map((c,i)=>'<rect fill="'+c+'" x="'+(1+11.5*(i%2))+'" y="'+(1+11.5*(i>>1))+'" width="10.5" height="10.5"/>').join(''),
 AMZN:'<text x="6" y="16" fill="white" style="font:bold 22px Georgia">a</text><path fill="none" stroke-width="2" stroke="#ffa600" d="M2 17q10 8 20 0m-4 0 4-1-1 4"/>',
 GOOGL:'<path fill="#4285f4" d="M23 10H12v4h6q0 2-2 3l4 3q4-4 3-10"/><path fill="#34a853" d="M20 20Q10 28 2 17l4-3q3 7 10 3z"/><path fill="#fbbc05" d="M2 17Q0 12 2 7l4 3v4z"/><path fill="#ea4335" d="M2 7Q10-4 20 4l-3 3q-7-4-11 3z"/>',
 META:'<path fill="none" stroke="#0767ed" stroke-width="3" d="M12 11C20-4 28 25 17 18 13 15 9 0 4 8S1 28 12 11"/>',
 RKLB:'<path fill="#eb334b" d="M1 20 23 2l-8 21-2-12z"/><path fill="white" d="m4 21 10-9-4 9z"/>'}
function logo(s){return '<div class="logo" style="background:'+(D.universe[s]?.[2]||'#20443f')+'">'+(marks[s]?'<svg viewBox="0 0 24 24">'+marks[s]+'</svg>':s.slice(0,2))+'</div>'}
const num=n=>(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),money=n=>(n<0?'−':'')+'$'+num(Math.abs(n)),signed=n=>(n>0?'+':'')+money(n),pct=n=>(n>0?'+':'')+(100*n).toFixed(2)+'%',color=n=>n<0?'red':'green',stamp=t=>new Date(t).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'})
const stat=(k,v,cls='')=>'<div class="stat"><span>'+k+'</span><b class="'+cls+'">'+v+'</b></div>'
function modal(title,html){$('mt').textContent=title;$('body').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
$('x').onclick=()=>$('modal').close()
let toastTimer
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400)}
function spark(a,c){
 if(a.length<2)return ''
 const b=a.slice(-390).filter((v,i)=>!(i%7)).map(b=>b.c),low=Math.min(...b),range=Math.max(...b)-low||1,path=b.map((p,i)=>(i?'L':'M')+i*100/(b.length-1)+' '+(28-(p-low)*25/range)).join(' ')
 return '<svg class="spark" preserveAspectRatio="none" viewBox="0 0 100 32"><path d="'+path+' L100 32H0Z" fill="'+c+'" opacity=".08"/><path d="'+path+'" fill="none" stroke="'+c+'" stroke-width="1.45" vector-effect="non-scaling-stroke"/></svg>'
}
