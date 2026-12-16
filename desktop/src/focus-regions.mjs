export function nextRegion(regions,active,reverse=false){
 if(!regions.length)return null;
 const current=regions.reduce((found,element,index)=>element.contains(active)?index:found,-1);
 if(current<0)return regions[reverse?regions.length-1:0];
 return regions[(current+(reverse?-1:1)+regions.length)%regions.length];
}
