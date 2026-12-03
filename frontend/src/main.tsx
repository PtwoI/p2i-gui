import React,{useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {IR,Module,Graph,Selection} from './types/model';
import {shape} from './types/model';
import {ExecutionDiff} from './components/ExecutionDiff';
import {GraphView} from './components/GraphView';
import './style.css';
import {loadModel} from './loadModel';
import {Breadcrumbs,ExploreOverview} from './components/ExploreOverview';
import {RuntimeView} from './components/RuntimeView';
import {SkillLibrary,SkillBinding} from './components/SkillLibrary';
import {EditPanel} from './components/EditPanel';
import {TensorSample,emptyInspection} from './components/TensorSample';
import type {Inspection} from './components/TensorSample';
import type {HarnessState} from './types/harness';

function App(){
 const [captured,setCaptured]=useState<{model:IR;inspection:Inspection}|null>(null);
 const [activeCallModule,setActiveCallModule]=useState('');
 const [harness,setHarness]=useState<HarnessState>({enabled:false});
 const [ir,setIR]=useState<IR|null>(null),[error,setError]=useState('');
 const inspection=captured&&captured.model===ir?captured.inspection:emptyInspection;
 const [loadProgress,setLoadProgress]=useState({loaded:0,total:0});
 const [selected,setSelected]=useState<Selection>({kind:'module',id:'m0'}),[scope,setScope]=useState('m0');
 const [mode,setMode]=useState<'explore'|'hierarchy'|'computation'|'runtime'|'edit'|'skills'|'compare'>('explore');
 const [expanded,setExpanded]=useState(new Set(['m0'])),[executed,setExecuted]=useState(false),[origin,setOrigin]=useState('all');
 const [graph,setGraph]=useState<Graph>('runtime'),[descendants,setDescendants]=useState(true),[limit,setLimit]=useState(120);
 useEffect(()=>{const controller=new AbortController();loadModel(controller.signal,(loaded,total)=>setLoadProgress({loaded,total})).then(setIR).catch(e=>{if(!controller.signal.aborted)setError(String(e))});return ()=>controller.abort()},[]);
 useEffect(()=>{fetch('/api/harness').then(r=>r.ok?r.json():{enabled:false}).then(setHarness).catch(()=>setHarness({enabled:false}))},[]);
 useEffect(()=>{
  if(!ir)return;
  const controller=new AbortController();
  fetch('/api/inspection',{signal:controller.signal}).then(r=>r.ok?r.json():emptyInspection)
    .then(value=>{if(!controller.signal.aborted)setCaptured({model:ir,inspection:value})})
    .catch(()=>{if(!controller.signal.aborted)setCaptured({model:ir,inspection:emptyInspection})});
  return ()=>controller.abort();
 },[ir]);
 const modules=useMemo(()=>new Map(ir?.modules.map(m=>[m.id,m])??[]),[ir]);
 const tensors=useMemo(()=>new Map(ir?.tensors.map(t=>[t.id,t])??[]),[ir]);
 const ops=useMemo(()=>new Map(ir?.operations.map(o=>[o.id,o])??[]),[ir]);
 const subtree=useMemo(()=>{const found=new Set<string>();const visit=(id:string)=>{if(found.has(id))return;found.add(id);modules.get(id)?.children.forEach(visit)};visit(scope);return found},[modules,scope]);
 const scoped=useMemo(()=>ir?.operations.filter(o=>o.graph===graph&&(!executed||o.executed)&& (o.parent_module_id ? (descendants?subtree.has(o.parent_module_id):o.parent_module_id===scope):scope==='m0'))??[],[ir,graph,executed,descendants,subtree,scope]);
 useEffect(()=>{if(mode!=='runtime'||!activeCallModule)return;setExpanded(old=>{const next=new Set(old);let m=modules.get(activeCallModule);const seen=new Set<string>();while(m&&!seen.has(m.id)){seen.add(m.id);next.add(m.id);m=m.parent_id?modules.get(m.parent_id):undefined}return next})},[activeCallModule,mode,modules]);
 if(error)return <main className="fatal"><h1>Could not load model</h1><p>{error}</p><button onClick={()=>location.reload()}>Retry</button></main>;
 if(!ir)return <main className="fatal" role="status">Loading model… {loadProgress.loaded.toLocaleString()} / {loadProgress.total.toLocaleString()} evidence records</main>;
 const updateModel=(next:IR)=>{const path=modules.get(scope)?.qualified_name;const target=next.modules.find(m=>m.qualified_name===path)??next.modules[0];setIR(next);setScope(target.id);setSelected({kind:'module',id:target.id});setExpanded(new Set([next.modules[0].id]));};
 const changed=new Set((harness.history?.at(-1)?.diff.changes??[]).map(c=>harness.architecture?.nodes.find(n=>n.id===c.node_id)?.latest_observed_module_id));
 const selectModule=(id:string)=>{setSelected({kind:'module',id});setScope(id);setLimit(120)};
 const matches=(m:Module)=>(!executed||m.executed)&&(origin==='all'||(origin==='library'?['framework','dependency'].includes(m.origin.kind):m.origin.kind==='user'));
 const visible=(id:string,seen=new Set<string>()):boolean=>{if(seen.has(id))return false;seen.add(id);const m=modules.get(id)!;return matches(m)||m.children.some(c=>visible(c,seen))};
 const tree=(id:string,path=new Set<string>(),label?:string):React.ReactNode=>{
  const m=modules.get(id)!;if(!visible(id))return null;const cycle=path.has(id);const next=new Set(path).add(id);
  return <li key={label??id}><div className={`tree-row ${selected.id===id?'selected':''} ${!matches(m)?'context':''} ${changed.has(id)?'architecture-changed':''} ${mode==='runtime'&&activeCallModule===id?'execution-active':''}`}>
   <button className="disclosure" aria-label={`${expanded.has(id)?'Collapse':'Expand'} ${m.qualified_name||m.name}`} disabled={!m.children.length||cycle} onClick={()=>setExpanded(old=>{const n=new Set(old);n.has(id)?n.delete(id):n.add(id);return n})}>{m.children.length&&!cycle?(expanded.has(id)?'▾':'▸'):'·'}</button>
   <button className="tree-name" onClick={()=>selectModule(id)} title={`${m.class_name} · ${m.origin.kind}`}><span className={`dot ${m.executed?'ran':''}`}/>{label??m.name}<small>{m.parameter_count?.toLocaleString()??'?'} p</small></button></div>
   {expanded.has(id)&&!cycle&&<ul>{ir.module_edges.filter(e=>e.parent_id===id).map(e=><React.Fragment key={e.name}>{tree(e.child_id,next,e.name+(e.shared?' ↗':''))}</React.Fragment>)}</ul>}
  </li>
 };
 const tensorButtons=(ids:string[])=>ids.length?<div className="tensor-list">{ids.map(id=><button key={id} onClick={()=>setSelected({kind:'tensor',id})}><code>{id}</code> <strong>{shape(tensors.get(id))}</strong><small>{tensors.get(id)?.dtype} · {tensors.get(id)?.device}</small></button>)}</div>:<p className="muted">Not observed / unavailable</p>;
 const field=(name:string,value:React.ReactNode)=><div className="field"><dt>{name}</dt><dd>{value??'Unknown'}</dd></div>;
 const moduleLink=(id:string|null)=>id?<button className="link" onClick={()=>selectModule(id)}>{modules.get(id)?.qualified_name||modules.get(id)?.name||id}</button>:'Unknown';
 const opLink=(id:string)=> <button className="link" key={id} onClick={()=>setSelected({kind:'operation',id})}>{id} · {ops.get(id)?.display_name}</button>;
 let details:React.ReactNode;
 if(selected.kind==='module'){
  const m=modules.get(selected.id)!;
  const binding=harness.architecture?.nodes.find(n=>n.qualified_name===m.qualified_name);
  details=<><span className={`badge ${m.origin.kind}`}>{m.origin.kind}</span><h2>{m.name}</h2>{binding?.skill_id&&<SkillBinding skillId={binding.skill_id} revision={binding.skill_revision??0}/>}<dl>{field('Qualified name',m.qualified_name||'(root)')}{field('Class',m.class_name)}{harness.observed_configuration?.[m.id]&&field('Observed constructor',<pre>{JSON.stringify(harness.observed_configuration[m.id].parameters,null,2)}</pre>)}{field('Python module',m.module_path)}{field('Parent',moduleLink(m.parent_id))}{field('Children',m.children.map(id=><React.Fragment key={id}>{moduleLink(id)} </React.Fragment>))}{field('Aliases',m.aliases.join(', ')||'None')}{field('Parameters (recursive)',m.parameter_count?.toLocaleString())}{field('Trainable',m.trainable_parameter_count?.toLocaleString())}{field('Execution',m.executed?`${m.call_ids.length} call(s)`:'Not observed')}{field('Package',[m.origin.package,m.origin.package_version].filter(Boolean).join(' '))}{field('Source',m.origin.file?`${m.origin.file}:${m.origin.line_start??'?'}`:null)}</dl><h3>Inputs</h3>{tensorButtons(m.input_tensor_ids)}<h3>Outputs</h3>{tensorButtons(m.output_tensor_ids)}<h3>Runtime calls</h3>{ir.runtime?.calls.filter(c=>c.module_id===m.id).map(c=><details key={c.id}><summary>{c.id} · entry #{c.sequence} · {c.completed?'completed':'incomplete'}</summary><p>Parent call: {c.parent_call_id??'none'}</p>{tensorButtons(c.input_tensor_ids)}<p>Outputs</p>{tensorButtons(c.output_tensor_ids)}</details>)}</>;
 }else if(selected.kind==='operation'){
  const o=ops.get(selected.id)!;details=<><span className="badge">{o.graph} operation</span><h2>{o.display_name}</h2><dl>{field('ID',o.id)}{field('Operation',o.op_type)}{field('Origin',o.parent_module_id?modules.get(o.parent_module_id)?.origin.kind:'Unknown')}{field('Module',moduleLink(o.parent_module_id))}{field('Observed execution',o.executed?'Yes':'Static only; not inferred')}{field('Sequence',o.sequence)}{field('Call',o.call_id)}{field('Observed scalar arguments',inspection.operations[o.id]?JSON.stringify(inspection.operations[o.id]):'Not captured')}{field('Source',o.source?`${o.source.file}:${o.source.line??'?'}`:null)}</dl><h3>Inputs</h3>{tensorButtons(o.input_tensor_ids)}<h3>Outputs</h3>{tensorButtons(o.output_tensor_ids)}</>;
 }else{
  const t=tensors.get(selected.id)!;details=<><span className="badge">{t.graph} tensor</span><h2>{t.id}</h2><dl>{field('Shape',shape(t))}{field('Values',<TensorSample tensor={t} sample={inspection.tensors[t.id]}/>)}{field('Elements',t.shape.every(d=>typeof d==='number')?t.shape.reduce<number>((a,d)=>a*(d as number),1).toLocaleString():'Symbolic')}{field('Dtype',t.dtype)}{field('Device',t.device)}{field('Requires grad',String(t.requires_grad))}{field('Producer',t.producer_id?opLink(t.producer_id):'External / graph input')}{field('Consumers',t.consumer_ids.length?t.consumer_ids.map(opLink):'None recorded')}{field('Prior object version',t.alias_of?<button className="link" onClick={()=>setSelected({kind:'tensor',id:t.alias_of!})}>{t.alias_of}</button>:'None')}</dl> </>;
 }
 const focus=modules.get(scope)!;
 return <><header><div className="brand">p2i<span>MODEL EXPLORER</span></div><div><h1>{ir.metadata.name}</h1><p>{ir.modules.length} modules · {ir.operations.filter(o=>o.graph==='runtime').length} observed operations · PyTorch {ir.metadata.torch_version}</p></div><span className="local">● Local · {harness.enabled?`architecture r${harness.summary?.revision} / observed r${harness.summary?.observed_revision??"—"}`:"read only"}</span></header>
 <div className="workspace"><aside className="sidebar"><h2>Module hierarchy</h2><label><input type="checkbox" checked={executed} onChange={e=>setExecuted(e.target.checked)}/> Executed only</label><select aria-label="Module origin filter" value={origin} onChange={e=>setOrigin(e.target.value)}><option value="all">All origins</option><option value="user">User modules</option><option value="library">Library modules</option></select><p className="hint">Gray ancestors remain for navigation. ↗ shared instance.</p><ul className="tree">{tree('m0')}</ul></aside>
 <main className="canvas"><nav><button className={mode==='explore'?'active':''} onClick={()=>setMode('explore')}>Explore</button><button className={mode==='hierarchy'?'active':''} onClick={()=>setMode('hierarchy')}>Hierarchy</button><button className={mode==='computation'?'active':''} onClick={()=>setMode('computation')}>Computation</button><button className={mode==='runtime'?'active':''} onClick={()=>setMode('runtime')}>Runtime</button><button className={mode==='edit'?'active':''} onClick={()=>setMode('edit')}>Edit</button><button className={mode==='skills'?'active':''} onClick={()=>setMode('skills')}>Skills</button><button className={mode==='compare'?'active':''} onClick={()=>setMode('compare')}>Compare</button><button className="root-button" onClick={()=>selectModule('m0')}>Model root</button></nav>
 <Breadcrumbs ir={ir} focus={focus} select={selectModule}/>
 {harness.enabled&&harness.summary?.revision!==harness.summary?.observed_revision&&<div className="pending-banner">Architecture r{harness.summary?.revision} has pending changes. This visualization still shows observed r{harness.summary?.observed_revision??"—"}.</div>}
 <div className="scope"><p>FOCUS</p><h2>{focus.qualified_name||focus.name}</h2><span>{focus.class_name} · {focus.origin.kind}</span>{focus.parent_id&&<button className="link" onClick={()=>selectModule(focus.parent_id!)}>↑ Parent module</button>}{mode==='explore'&&ir.runtime&&<button className="link" onClick={()=>setMode('runtime')}>Follow execution trace →</button>}</div>
 {mode==='compare'?<ExecutionDiff key={ir.operations.length+'-'+harness.summary?.observed_revision} path={focus.qualified_name}/>:mode==='skills'?<SkillLibrary/>:mode==='explore'?<ExploreOverview ir={ir} focus={focus} select={selectModule} compute={()=>setMode('computation')} visible={visible} inspect={setSelected}/>:mode==='runtime'?<RuntimeView ir={ir} scope={scope} subtree={subtree} select={setSelected} inspection={inspection} onActiveModule={setActiveCallModule}/>:mode==='edit'?<EditPanel state={harness} focus={focus} onState={setHarness} onModel={updateModel}/>:mode==='hierarchy'?<section className="architecture"><div className="module-summary"><strong>{focus.parameter_count?.toLocaleString()??'?'} parameters</strong><span>{focus.call_ids.length} observed calls</span><p>{focus.input_tensor_ids.map(id=>shape(tensors.get(id))).join(' · ')||'No observed tensor inputs'} → {focus.output_tensor_ids.map(id=>shape(tensors.get(id))).join(' · ')||'No observed tensor outputs'}</p><button onClick={()=>setMode('computation')}>Explore primitive operations →</button></div><h3>Child modules</h3><div className="cards">{ir.module_edges.filter(e=>e.parent_id===scope&&visible(e.child_id)).map(e=>{const m=modules.get(e.child_id)!;return <button className="module-card" key={e.name} onClick={()=>selectModule(m.id)}><span className={`badge ${m.origin.kind}`}>{m.origin.kind}</span><h3>{e.name}{e.shared?' ↗':''}</h3><p>{m.class_name}</p><p>{m.parameter_count?.toLocaleString()??'?'} params · {m.executed?'executed':'not observed'}</p><code>{m.output_tensor_ids.length?shape(tensors.get(m.output_tensor_ids[0])):'No observed output'}</code><span className="card-footer">{m.children.length} children →</span></button>})}</div>{!focus.children.length&&<p className="muted">Leaf module. Open computation to inspect its discovered operations.</p>}</section>:<><div className="toolbar"><label>Graph <select aria-label="Graph source" value={graph} onChange={e=>{setGraph(e.target.value as Graph);setLimit(120)}}><option value="runtime">Runtime · observed ATen</option><option value="export">Export · static graph</option><option value="fx">FX · static fallback</option></select></label><label><input type="checkbox" checked={descendants} onChange={e=>setDescendants(e.target.checked)}/> Include descendants</label><span>{scoped.length} operations</span></div><p className="hint graph-hint">{graph==='runtime'?'One observed execution path; fused operations remain fused.':'Static graph is separate from runtime. Missing tensor metadata is not inferred.'}</p>{scoped.length>limit&&<div className="limit">Large scope: {scoped.length} operations. Raw view is capped at {limit} nodes. Focused view shows a local neighborhood. All operations remain available through the focused selector. Narrow the module scope{limit<500?<> or <button onClick={()=>setLimit(Math.min(500,limit+120))}>Show more (up to 500)</button></>:'.'} Edges outside this slice are omitted; inspect tensors for all consumers.</div>}<GraphView key={`${scope}-${graph}`} ir={ir} ops={scoped} rawLimit={limit} select={setSelected} selected={selected} inspection={inspection}/></>}
 <details className="analysis"><summary>Analysis report · {ir.metadata.analysis.map(a=>`${a.technique}: ${a.status}`).join(' / ')}</summary>{ir.metadata.analysis.map(a=><p key={a.technique}><strong>{a.technique} · {a.status}</strong> {a.message}</p>)}{ir.metadata.warnings.map(w=><p key={w}>{w}</p>)}</details></main>
 <aside className="details" aria-label="Node details"><p className="eyebrow">INSPECTOR · {selected.kind.toUpperCase()}</p>{details}</aside></div></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
