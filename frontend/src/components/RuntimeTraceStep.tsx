import {useState} from 'react';
import type {IR,Operation,Selection} from '../types/model';
import {shape} from '../types/model';
import {TensorSample} from './TensorSample';
import type {Inspection} from './TensorSample';

type Props={ir:IR;operation:Operation;inspection:Inspection;select:(selection:Selection)=>void;
 goTo:(id:string)=>void; traceIndex:ReadonlyMap<string,{operation:Operation;index:number}>;phase:number};

export function RuntimeTraceStep({ir,operation,inspection,select,goTo,traceIndex,phase}:Props){
 const ids=[...new Set([...operation.output_tensor_ids,...operation.input_tensor_ids])];
 const [chosen,setChosen]=useState('');
 const tensors=new Map(ir.tensors.map(t=>[t.id,t]));
 const id=ids.includes(chosen)?chosen:ids.find(key=>inspection.tensors[key]?.grid)??ids[0];
 const tensor=tensors.get(id);
 const io=(keys:string[],kind:'input'|'output')=><section className={phase===(kind==='input'?0:2)?'flow-stage-active':''}>
  <h4>{kind==='input'?'Input tensors':'Output tensors'}</h4>
  {[...new Set(keys)].map(key=>{
   const t=tensors.get(key);
   const tag=ir.runtime?.input_tensor_ids.includes(key)?'Model input':ir.runtime?.output_tensor_ids.includes(key)?'Model output':t?.dtype;
   return <button key={key} type="button" aria-pressed={key===id} onClick={()=>{setChosen(key);if(t)select({kind:'tensor',id:key})}}><code>{key}</code> <strong>{shape(t)}</strong><small>{tag}</small></button>;
  })}
  {!keys.length&&<p className="hint">No recorded tensors.</p>}
 </section>;
 const link=(key:string)=>{
  const item=traceIndex.get(key);
  return item?<button key={key} type="button" onClick={()=>goTo(key)}>{item.index+1} · {item.operation.display_name}</button>:null;
 };
 const producer=tensor?.producer_id?link(tensor.producer_id):null;
 const consumers=[...new Set(tensor?.consumer_ids??[])].filter(key=>traceIndex.has(key));
 return <section className="runtime-trace-step" aria-label="Selected operation tensors">
  <div className="trace-step-overview"><div><p className="eyebrow">OBSERVED OPERATION</p><h3>{operation.display_name}</h3></div>
   <button onClick={()=>select({kind:'operation',id:operation.id})}>Inspect operation</button></div>
  <div className="trace-step-io">{io(operation.input_tensor_ids,'input')}{io(operation.output_tensor_ids,'output')}</div>
  {tensor&&<div className="trace-selected-tensor"><h4>Tensor {id} <code>{shape(tensor)}</code></h4>
   <TensorSample tensor={tensor} sample={inspection.tensors[id]}/>
   <dl className="trace-dependencies"><dt>Producer</dt><dd>{producer??(ir.runtime?.input_tensor_ids.includes(id)?'Model input':'No producer recorded in this forward pass')}</dd>
    <dt>Consumers</dt><dd>{consumers.length?consumers.map(link):ir.runtime?.output_tensor_ids.includes(id)?'Model output':'No consumers recorded in this forward pass'}</dd></dl>
  </div>}
 </section>;
}
