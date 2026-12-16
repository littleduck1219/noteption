import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
let parser;
const children=node=>{const out=[];for(let child=node.firstChild;child;child=child.nextSibling)out.push(child);return out;};
const functionName=node=>node.getChild('BoundIdentifier');

// Syntax hints only: macro expansion, imports, types, cfg and binding resolution
// belong to a compiler. Every returned range still points into the original text.
export function rustStructure(doc) {
  try {
    parser??=require('@lezer/rust').parser;
    const tree=parser.parse(doc.text),errors=[];let count=0;
    tree.iterate({enter(node){if(node.type.isError)errors.push({from:node.from,to:node.to});}});
    const valid=node=>!errors.some(e=>e.from===e.to?e.from>=node.from&&e.from<=node.to:e.from<node.to&&e.to>node.from);
    function owner(node){
      const names=[];
      for(let p=node.parent;p;p=p.parent){
        if(p.name==='FunctionItem'){const name=functionName(p);if(name)names.unshift(doc.text.slice(name.from,name.to));}
        if(p.name==='ImplItem'||p.name==='TraitItem'){
          let name=children(p).filter(c=>p.name==='ImplItem'?c.type.is('Type'):c.name==='TypeIdentifier').at(-1);
          while(name?.name==='GenericType')name=name.firstChild;
          if(name)names.unshift(doc.text.slice(name.from,name.to));
        }
      }
      return names.join('.')||null;
    }
    function callName(node){
      if(['Identifier','FieldIdentifier','TypeIdentifier'].includes(node.name))return node;
      if(!['FieldExpression','ScopedIdentifier','GenericFunction'].includes(node.name))return null;
      return children(node).filter(c=>c.name!=='TypeArgList').map(callName).filter(Boolean).at(-1)??null;
    }
    const spans=[],refs=[],identifiers=[],called=new Set(),stack=[tree.topNode];
    while(stack.length){
      if(++count>50000)return null;
      const node=stack.pop();
      if(['MacroInvocation','MacroInvocationSemi','MacroDefinition','Attribute','InnerAttribute','LineComment','BlockComment'].includes(node.name))continue;
      if(node.name==='FunctionItem'){
        const name=functionName(node);
        if(!valid(node)||!name)continue;
        spans.push({from:node.from,to:node.to,name:doc.text.slice(name.from,name.to),owner:owner(node),relation:'declaration',callable:true,node});
      }else if(['ConstItem','StaticItem'].includes(node.name)&&valid(node)){
        const name=node.getChild('BoundIdentifier');
        if(name)spans.push({from:node.from,to:node.to,name:doc.text.slice(name.from,name.to),owner:owner(node),relation:'declaration',node});
      }
      if(node.name==='CallExpression'&&valid(node)){
        const name=callName(node.firstChild);
        if(name){called.add(name.from);refs.push({from:node.from,to:node.to,name:doc.text.slice(name.from,name.to),owner:owner(node),relation:'call',node});}
      }
      if(['Identifier','FieldIdentifier'].includes(node.name)&&valid(node))identifiers.push(node);
      stack.push(...children(node).reverse());
    }
    for(const node of identifiers)if(!called.has(node.from))refs.push({from:node.from,to:node.to,name:doc.text.slice(node.from,node.to),owner:owner(node),relation:'reference',node});
    return {spans,refs,analysis:'lezer-rust-syntax'};
  }catch{return null;}
}
