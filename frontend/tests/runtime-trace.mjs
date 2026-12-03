// Run against the built GUI and a directory of canonical P2I snapshots.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,expect} from '@playwright/test';
const archive=process.env.P2I_SNAPSHOT_DIR;
if(!archive)throw Error('Set P2I_SNAPSHOT_DIR to the Atlas model-archive/snapshots directory');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:960}});
const errors=[];
page.on('pageerror',e=>errors.push(String(e)));
let snapshot;
const url=process.env.P2I_URL??'http://127.0.0.1:8041';
await page.route('**/api/model/manifest',route=>route.fulfill({status:404,body:''}));
await page.route('**/api/model',route=>route.fulfill({json:snapshot.observed}));
await page.route('**/api/inspection',route=>route.fulfill({json:snapshot.inspection}));
await page.route('**/api/harness',route=>route.fulfill({json:{enabled:false}}));
const load=async name=>{
 snapshot=JSON.parse(await readFile(join(archive,name+'.json'),'utf8'));
 await page.goto(url);
 await page.getByRole('button',{name:'Follow execution trace →'}).click();
};
try {
 for(const name of ['seq2seq','cnn','lstm','gcn','ddpm','mamba2']){
  await load(name);
  const initial=await page.locator('.runtime-controls strong').innerText();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.locator('.runtime-controls strong')).not.toHaveText(initial);
  await page.getByRole('button',{name:'Previous',exact:true}).click();
  await expect(page.locator('.runtime-controls strong')).toHaveText(initial);
  await expect(page.locator('.trace-step-io button').first()).toBeVisible();
 }
 await load('seq2seq');
 // A known tensor chain crosses distinct owning modules in this captured model.
 const ops=snapshot.observed.operations;
 const byId=new Map(ops.map(o=>[o.id,o]));
 const t=snapshot.observed.tensors.find(t=>{
  const p=byId.get(t.producer_id);
  return p?.parent_module_id&&snapshot.observed.modules.find(m=>m.id===p.parent_module_id)?.parent_id&&
    t.consumer_ids.some(key=>byId.get(key)?.parent_module_id!==p.parent_module_id);
 });
 const producer=byId.get(t.producer_id);
 const moduleName=snapshot.observed.modules.find(m=>m.id===producer.parent_module_id).name;
 await page.locator('.tree-name').filter({hasText:moduleName}).first().click();
 await expect(page.getByLabel('Execution scope')).toHaveValue('scope');
 await page.getByLabel('Jump to operation').selectOption(producer.id);
 await page.locator('.trace-step-io button').filter({has:page.locator('code',{hasText:new RegExp('^'+t.id+'$')})}).first().click();
 await expect(page.locator('.trace-selected-tensor h4')).toContainText(t.id);
 const consumer=t.consumer_ids.find(key=>byId.get(key)?.parent_module_id!==producer.parent_module_id);
 const n=ops.findIndex(o=>o.id===consumer)+1;
 await page.locator('.trace-dependencies button').filter({hasText:new RegExp('^'+n+' ·')}).click();
 await expect(page.getByLabel('Jump to operation')).toHaveValue(consumer);
 await expect(page.getByLabel('Execution scope')).toHaveValue('model');
 const positionModule=snapshot.observed.modules.find(m=>m.qualified_name==='positions');
 const repeated=[...new Map(ops.filter(op=>op.parent_module_id===positionModule.id).map(op=>[op.call_id,op])).values()];
 expect(repeated.length).toBeGreaterThan(1);
 for(const op of repeated){
  await page.getByLabel('Jump to operation').selectOption(op.id);
  await expect(page.locator('.current-call>span')).toContainText('CALL '+op.call_id);
 }
 await expect(page.locator('.runtime-active')).toHaveCount(1);
 await page.setViewportSize({width:390,height:844});
 await expect(page.locator('.trace-step-io button').first()).toBeVisible();
 // A static-only import is still navigable without fabricated runtime steps.
 snapshot.observed={...snapshot.observed,runtime:null,operations:[],tensors:[],data_edges:[],
   modules:snapshot.observed.modules.map(m=>({...m,input_tensor_ids:[],output_tensor_ids:[],call_ids:[],executed:false}))};
 snapshot.inspection={tensors:{},operations:{}};
 await page.reload();
 await page.getByRole('button',{name:'Runtime',exact:true}).click();
 await expect(page.locator('.runtime-controls')).toContainText('Step 0 / 0');
 await expect(page.locator('.runtime-view')).toContainText('No observed primitive operations');
 expect(errors).toEqual([]);
 console.log('PASS: six recorded model families, tensor navigation, graph sync, mobile, static-only import');
}finally {await browser.close()}
