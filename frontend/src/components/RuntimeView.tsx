import {useEffect,useMemo,useState} from 'react';
import type {IR,Selection} from '../types/model';
import {shape} from '../types/model';
import {executionOrder} from '../execution';
import {GraphView} from './GraphView';
import {emptyInspection} from './TensorSample';
import type {Inspection} from './TensorSample';
import {RuntimeTraceStep} from './RuntimeTraceStep';

export function RuntimeView({ir,scope,subtree,select,inspection=emptyInspection,onActiveModule}:{ir:IR;scope:string;subtree:Set<string>;select:(s:Selection)=>void;inspection?:Inspection;onActiveModule?:(id:string)=>void}){
 const modelOps=useMemo(()=>executionOrder(ir,new Set(ir.modules.map(m=>m.id)),true),[ir]);
 const traceIndex=useMemo(()=>new Map(modelOps.map((operation,index)=>[operation.id,{operation,index}])),[modelOps]);
 const scopedOps=useMemo(()=>executionOrder(ir,subtree,scope===ir.modules[0]?.id),[ir,subtree,scope]);
 const [range,setRange]=useState<'scope'|'model'>('scope');
 const operations=range==='scope'?scopedOps:modelOps;
 const [step,setStep]=useState(0),[playing,setPlaying]=useState(false),[phase,setPhase]=useState(0);
 const [operation,setOperation]=useState<Selection>({kind:'module',id:''});
 const position=Math.min(step,Math.max(0,operations.length-1));
 const active=operations[position];
 const calls=useMemo(()=>(ir.runtime?.calls??[]).filter(c=>range==='model'||subtree.has(c.module_id)),[ir,range,subtree]);
 const current=calls.find(c=>c.id===active?.call_id);
 const modules=useMemo(()=>new Map(ir.modules.map(m=>[m.id,m])),[ir]);
 const tensors=useMemo(()=>new Map(ir.tensors.map(t=>[t.id,t])),[ir]);
 useEffect(()=>{setRange('scope');setStep(0);setPlaying(false);setPhase(0);setOperation({kind:'module',id:''})},[scope,ir]);
 useEffect(()=>{if(!playing)return;const timer=setTimeout(()=>{if(phase<2)setPhase(phase+1);else if(position<operations.length-1){setStep(position+1);setPhase(0)}else setPlaying(false)},350);return()=>clearTimeout(timer)},[playing,phase,position,operations.length]);
 useEffect(()=>{onActiveModule?.(active?.parent_module_id??'')},[active?.parent_module_id,onActiveModule]);
 const go=(index:number)=>{setPlaying(false);setPhase(0);setStep(index)};
 const focusOperation=(id:string)=>{
  const entry=traceIndex.get(id);if(!entry)return;
  const index=operations.findIndex(o=>o.id===id);
  if(index<0){setRange('model');go(entry.index)}else go(index);
  const next:Selection={kind:'operation',id};setOperation(next);select(next);
 };
 const callIndex=Math.max(calls.findIndex(c=>c.id===current?.id),0);
 const moduleLabel=(id:string|null)=>id?(modules.get(id)?.qualified_name||modules.get(id)?.name||id):'Unknown module';
 return <section className="runtime-view">
  <div className="runtime-controls"><button disabled={!position} onClick={()=>go(position-1)}>Previous</button><button disabled={!active} onClick={()=>setPlaying(p=>!p)}>{playing?'Pause':'Play'}</button><button disabled={position>=operations.length-1} onClick={()=>go(position+1)}>Next</button><button disabled={!active} onClick={()=>go(0)}>Restart</button><strong>Step {active?position+1:0} / {operations.length}</strong><label>Execution step <input aria-label="Execution step" type="range" min="0" max={Math.max(0,operations.length-1)} value={position} disabled={!active} onChange={e=>go(Number(e.target.value))}/></label></div>
  <div className="trace-chooser"><label>Execution scope <select aria-label="Execution scope" value={range} onChange={e=>{setRange(e.target.value==='model'?'model':'scope');go(0)}}><option value="scope">Focused module and descendants</option><option value="model">Whole model</option></select></label>
   {active&&<label>Jump to operation <select aria-label="Jump to operation" value={active.id} onChange={e=>focusOperation(e.target.value)}>{operations.map((op,index)=><option key={op.id} value={op.id}>{index+1}. {op.display_name} · {moduleLabel(op.parent_module_id)}</option>)}</select></label>}
  </div>
  <p className="hint">Replay of one recorded forward pass, not measured device timing. Following a tensor outside the current module expands execution scope to the whole model.</p>
  {current&&<div className="current-call"><span>RECORDED OPERATION · {active?.id} · CALL {current.id}</span><h2>{moduleLabel(current.module_id)}</h2><p>{current.completed?'Forward completed':'Incomplete forward'} · parent call {current.parent_call_id??'none'}</p><div className="runtime-tensors">{current.input_tensor_ids.map(id=><button key={id} onClick={()=>select({kind:'tensor',id})}>{shape(tensors.get(id))}</button>)}<span>→</span>{current.output_tensor_ids.map(id=><button key={id} onClick={()=>select({kind:'tensor',id})}>{shape(tensors.get(id))}</button>)}</div></div>}
  <ol className="execution-timeline" aria-label="Recorded operation timeline">{operations.slice(Math.max(0,position-3),position+5).map(o=><li key={o.id}><button aria-current={active?.id===o.id?'step':undefined} onClick={()=>focusOperation(o.id)}><small>#{o.sequence} · {o.call_id??'no call'}</small>{o.display_name}</button></li>)}</ol>
  {active?<><RuntimeTraceStep key={active.id} ir={ir} operation={active} inspection={inspection} phase={phase} traceIndex={traceIndex} select={select} goTo={focusOperation}/>
   <div className="runtime-computation"><h3>Recorded dependencies</h3><GraphView ir={ir} ops={operations} selected={operation} select={s=>{setOperation(s);if(s.kind==='operation')focusOperation(s.id);else select(s)}} inspection={inspection} execution={{operation:active,playing,phase}} hideOperationInspector/></div></>:
   <p className="hint">No observed primitive operations in this scope. Try Whole model, or trace the model with example inputs. Export and FX graphs are not a runtime recording.</p>}
  <details className="call-history"><summary>Recorded call list · {calls.length} calls</summary><div className="call-list">{calls.slice(Math.max(0,callIndex-15),callIndex+35).map(c=><button key={c.id} className={current?.id===c.id?'current':''} onClick={()=>{const op=operations.find(o=>o.call_id===c.id);if(op)focusOperation(op.id);else select({kind:'module',id:c.module_id})}}><code>#{c.sequence} {c.id}</code><span>{moduleLabel(c.module_id)}</span><small>{c.completed?'completed':'incomplete'}</small></button>)}</div></details>
 </section>;
}
