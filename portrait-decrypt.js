(() => {
  'use strict';
  const button=document.getElementById('decrypt');
  const canvas=document.getElementById('cipher');
  const portrait=document.getElementById('portrait-source');
  if (!button || !canvas || !portrait) return;
  const ctx=canvas.getContext('2d',{alpha:false});
  if (!ctx) return;
  const S=480, N=30, CELL=S/N, TOTAL=N*N, DURATION=1650, RESET=1150, HOLD=7000;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const fine=matchMedia('(hover:hover) and (pointer:fine)');
  const symbols='01ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789<>/{}[]+*#%アイウエオカキクケコサシスセソ';
  let count=0,from=0,to=0,start=0,duration=DURATION,raf=0,rollbackTimer=0,ready=false,target=false, visible=true,lastDraw=-Infinity;
  const rand=(n)=>{const x=Math.sin(n*12.9898+78.233)*43758.5453;return x-Math.floor(x)};
  let order=Array.from({length:TOTAL},(_,i)=>i);
  const rank=new Uint16Array(TOTAL);
  function setOrder(px=S/2,py=S/2){
    order.sort((a,b)=>{
      const score=i=>Math.hypot((i%N+.5)*CELL-px,(Math.floor(i/N)+.5)*CELL-py)+rand(i+27)*135;
      return score(a)-score(b)
    });
    order.forEach((v,i)=>rank[v]=i);
  }
  setOrder();
  function armRollback(){
    if(rollbackTimer||!target||count!==TOTAL)return;
    rollbackTimer=setTimeout(()=>{rollbackTimer=0;setTarget(false)},HOLD);
  }
  function setTarget(reveal,event){
    if(target===reveal)return;
    if(rollbackTimer){clearTimeout(rollbackTimer);rollbackTimer=0}
    if(reveal&&count===0&&event&&event.clientX!==undefined){
      const r=canvas.getBoundingClientRect();
      if(r.width&&r.height)setOrder((event.clientX-r.left)*S/r.width,(event.clientY-r.top)*S/r.height);
    }
    target=reveal;from=count;to=reveal?TOTAL:0;start=performance.now();
    duration=(reveal?DURATION:RESET)*Math.abs(to-from)/TOTAL;
    button.setAttribute('aria-pressed',String(reveal));
    if(reduced.matches){
      count=to;render(performance.now(),true);
      if(reveal)armRollback();
    }else schedule();
  }
  function schedule(){if(visible&&!raf)raf=requestAnimationFrame(tick)}
  function render(now,staticFrame=false){
    if(!ready)return;
    lastDraw=now;
    ctx.fillStyle='#000';ctx.fillRect(0,0,S,S);
    const nTick=staticFrame?0:Math.floor(now/110);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='12px ui-monospace,SFMono-Regular,Menlo,monospace';
    for(let i=0;i<TOTAL;i++){
      const col=i%N,row=(i/N)|0,x=col*CELL,y=row*CELL;
      if(rank[i]<count){
        ctx.shadowBlur=0;
        ctx.drawImage(portrait,col*portrait.naturalWidth/N,row*portrait.naturalHeight/N,portrait.naturalWidth/N,portrait.naturalHeight/N,x,y,CELL,CELL);
      }else{
        const trail=(row+((rand(col+45)*N)|0)-Math.floor(nTick*(.45+rand(col+6)*.55))%N+N*3)%N;
        const intensity=trail<3?0.9:trail<12?0.43:0.17+rand(i+5)*.22;
        const char=symbols[Math.floor(rand(i*11+Math.floor(nTick*(.33+rand(i+3))))*symbols.length)];
        ctx.fillStyle=trail===0?'#baffd0':'rgba(87,211,137,'+intensity.toFixed(3)+')';
        ctx.shadowColor='#3bf38b';ctx.shadowBlur=trail<3?5:0;
        ctx.fillText(char,x+CELL/2,y+CELL/2);
      }
    }
    ctx.shadowBlur=0;
  }
  function tick(now){raf=0;if(!ready||!visible)return;
    if(count===0&&to===0&&now-lastDraw<110){if(!reduced.matches)schedule();return}
    if(count!==to){const p=duration===0?1:Math.min(1,(now-start)/duration);count=p===1?to:Math.round(from+(to-from)*p);}
    render(now);
    if(count===TOTAL&&target){armRollback();return}
    if(count!==to||!reduced.matches)schedule();
  }
  // Entry begins the reveal; leaving does not cancel the seven-second hold.
  button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&fine.matches)setTarget(true,e)});
  button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))setTarget(true)});
  button.addEventListener('click',e=>{if(e.detail===0||!fine.matches||e.pointerType==='touch'||e.pointerType==='pen')setTarget(!target,e)});
  button.addEventListener('keydown',e=>{if(e.key==='Escape')setTarget(false)});
  reduced.addEventListener('change',()=>{
    if(reduced.matches){count=to;render(performance.now(),true);if(target)armRollback();}
    else schedule()
  });
  if(typeof IntersectionObserver==='function'){
    visible=false;
    const observer=new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      if(visible&&ready){if(reduced.matches)render(performance.now(),true);else schedule()}
      else if(raf){cancelAnimationFrame(raf);raf=0}
    },{threshold:0.01});
    observer.observe(canvas);
  }
  function init(){ready=true;render(0,true);if(!reduced.matches)schedule()}
  portrait.addEventListener('error',()=>{button.hidden=true},{once:true});
  if(portrait.complete&&portrait.naturalWidth)init();else portrait.addEventListener('load',init,{once:true});
})();
