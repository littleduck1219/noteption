import React,{useLayoutEffect,useRef,useState} from 'react';
/** Keep outgoing content until its exit ends; rapid switches replace visuals only. */
export default function Swap({identity,children,className=''}:{identity:string;children:React.ReactNode;className?:string}){
 const [shown,setShown]=useState(identity);const last=useRef(children);const ref=useRef<HTMLDivElement>(null);
 if(identity===shown)last.current=children;
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;const leaving=identity!==shown;
 const a=el.animate(leaving?[{opacity:1},{opacity:0}]:[{opacity:0},{opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?80:130,fill:'both'});
 void a.finished.then(()=>{if(leaving)setShown(identity);}).catch(()=>{});return()=>a.cancel();},[identity,shown]);
 return <div ref={ref} className={className} inert={identity!==shown||undefined}>{identity===shown?children:last.current}</div>;
}
