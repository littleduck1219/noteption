(function (HL) {
function hairline(figure) { window.noteptionHairlineHub = figure; }
/** Three document bundles around one source; the pointer tilts their shared plane. */
const { Cam, clamp, facing, fit, proj, rings, prism, solid, put, mk, open,
  spring, stepS, tween, tset, tval, tdone, register, pointer, disposer } = HL;
function mount({ stage, svg, read }, value) {
  const bag=disposer(), C=Cam(45,0.5,1.9);
  fit(C,[[-82,-68,-14],[78,67,-14],[-82,67,61],[78,-68,61]],200,166);
  const project=proj(C),front=facing(C),leanX=spring(0),leanY=spring(0);
  let reach=value,active=-1,last='';
  const items=[
    {x:-53,y:-20,z:16,w:42,h:29,name:'프로젝트'},
    {x:28,y:-48,z:27,w:39,h:27,name:'위키'},
    {x:47,y:43,z:12,w:43,h:30,name:'치트시트'},
  ];
  const group=mk('g',{},svg),wires=items.map(()=>mk('path',{class:'nf lo'},group));
  const hub=solid(group),hubRings=rings(-14,-14,14,14,5,1.6);
  // Append by resting x+y, so nearer opaque documents cover far ones.
  const bundles=items.map(item=>({...item,lift:tween(0),shape:rings(-item.w/2,-item.h/2,item.w/2,item.h/2,3,1),plates:[]}));
  [...bundles].sort((a,b)=>a.x+a.y-b.x-b.y).forEach(item=>{item.plates=Array.from({length:3},()=>solid(mk('g',{},group)));});
  const centres=items.map(item=>project(item.x,item.y,item.z+4)),hubCentre=project(0,0,10);
  function pick(p){
    const distances=centres.map(c=>Math.hypot(p[0]-c[0],p[1]-c[1]));
    const best=distances.indexOf(Math.min(...distances));return distances[best]<46?best:-1;
  }
  function draw(now){
    const lifts=bundles.map(item=>tval(item.lift,now));
    const signature=[leanX.x,leanY.x,...lifts].map(n=>n.toFixed(3)).join(':');
    if(signature===last)return;last=signature;
    const P=(x,y,z)=>project(x,y,z+clamp(leanX.x*x+leanY.x*y,-16,16));
    wires.forEach((wire,i)=>{const a=items[i];wire.setAttribute('d',open([P(0,0,8),P(a.x*.52,a.y*.52,8),P(a.x,a.y,a.z+lifts[i]+2)]));});
    put(hub,prism(P,front,...hubRings,0,11));
    bundles.forEach((a,i)=>a.plates.forEach((plate,k)=>{
      const Q=(x,y,z)=>P(x+a.x+k*.7,y+a.y-k*.7,z),z=a.z+lifts[i]+k*2.6;
      put(plate,prism(Q,front,...a.shape,z,z+1.4));
    }));
  }
  function highlight(index){
    hub.sil.classList.toggle('hi',index<0);
    bundles.forEach((a,i)=>a.plates.forEach((plate,k)=>plate.sil.classList.toggle('hi',i===index&&k===2)));
    wires.forEach((wire,i)=>wire.setAttribute('class',i===index?'nf':'nf lo'));
  }
  const loop=register(stage,(dt,now)=>{const x=stepS(leanX,dt),y=stepS(leanY,dt);draw(now);return x||y||bundles.some(a=>!tdone(a.lift,now));});
  bag.add(loop.unregister);
  function choose(index){
    if(index===active)return;const from=index<0?active:index,now=performance.now();active=index;
    bundles.forEach((a,i)=>tset(a.lift,index<0?0:i===index?7:2,now,Math.abs(i-from)*40));
    highlight(index);read.textContent=index<0?'rest':items[index].name;
  }
  bag.add(pointer(stage,{
    move:p=>{leanX.t=clamp((p[0]-hubCentre[0])/125,-1,1)*reach;leanY.t=clamp((p[1]-hubCentre[1])/95,-1,1)*reach;choose(pick(p));loop.wake();},
    leave:()=>{leanX.t=0;leanY.t=0;choose(-1);loop.wake();},
  }));
  highlight(-1);read.textContent='rest';draw(0);bag.add(()=>svg.replaceChildren());
  return{set:v=>{reach=v;loop.wake();},destroy:bag.dispose};
}
hairline({name:'noteption-hub',means:'One source, connected documents. The pointer tilts the hub and lifts the nearest bundle.',rules:[1,3,4,5,7,8,9,10],range:[0.04,0.08,0.12],tour:[[158,79],[304,94],[208,196],null],mount});

})(window.HL);
