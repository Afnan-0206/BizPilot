const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createOrderLedger } = require('../lib/orderLedger');
const { runApprovalAgent } = require('../agents/approval');

const items = (a,b=0) => [{id:'A',type:'product',quantity:a}, ...(b ? [{id:'B',type:'product',quantity:b}] : [])];
test('failed, pending, declined and insufficient orders cannot change stock; verified confirmed order commits once across restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'bizpilot-ledger-'));
  try {
    const file = path.join(dir,'orders.json');
    const initial = { A: 10, B: 2 };
    let ledger = createOrderLedger(file,initial);
    const stock = () => [ledger.getStock('A'),ledger.getStock('B')];
    assert.equal(ledger.register('failed','F',items(2),false,false).status,'review_failed');
    assert.throws(()=>ledger.confirm('failed'),/not verified/);
    assert.equal(ledger.register('pending','P',items(2),true,true).status,'pending_approval');
    assert.throws(()=>ledger.confirm('pending'),/not verified/);
    ledger.decision('pending',false);
    assert.throws(()=>ledger.confirm('pending'),/not verified/);
    assert.deepEqual(stock(),[10,2]);
    ledger.register('unavailable','U',items(2,3),true,false);
    assert.throws(()=>ledger.confirm('unavailable'),/Insufficient stock/);
    assert.deepEqual(stock(),[10,2]);
    ledger.register('ok','C',items(2,1),true,true);
    ledger.decision('ok',true);
    const result = ledger.confirm('ok');
    assert.equal(result.status,'confirmed');
    assert.deepEqual(stock(),[8,1]);
    assert.deepEqual(ledger.confirm('ok'),result);
    ledger = createOrderLedger(file,initial);
    assert.deepEqual(ledger.confirm('ok'),result);
    assert.deepEqual(stock(),[8,1]);
    assert.equal(ledger.register('duplicate','D',[...items(5),...items(5)],true,false).status,'ready_to_confirm');
    assert.throws(()=>ledger.confirm('duplicate'),/Insufficient stock/);
    assert.deepEqual(stock(),[8,1]);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('simulated high-value and shortfall routing remains pending',async()=>{
  for (const doc of [{financials:{total:15000}}, {financials:{total:500},stockNotes:[{status:'out_of_stock',product:'A'}]}]) {
    const r=await runApprovalAgent(doc);
    assert.equal(r.output.status,'pending_approval');
    assert.equal(r.output.simulation,true);
  }
  const auto=await runApprovalAgent({financials:{total:500}});
  assert.equal(auto.output.status,'ready_to_confirm');
  assert.equal(auto.output.simulation,true);
});

test('HTTP invoice confirmation enforces owner auth and explicit one-time stock commit', {timeout:45000}, async () => {
  const { spawn } = require('node:child_process');
  const { setTimeout:delay } = require('node:timers/promises');
  const { randomBytes } = require('node:crypto');
  const token = randomBytes(24).toString('hex');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'bizpilot-http-'));
  const port = 33128, url = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath,['server.js'],{
    cwd:path.resolve(__dirname,'..'),
    env:{...process.env,PORT:String(port),GEMINI_API_KEY:'',ANTHROPIC_API_KEY:'',ORDER_OWNER_TOKEN:token,ORDER_LEDGER_PATH:path.join(dir,'orders.json')},stdio:'ignore',
  });
  const post = (route,body,authorized=true) => fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const stock = async () => (await fetch(url+'/api/stats').then(r=>r.json())).allStockLevels;
  try {
    for (let i=0;i<50;i++) {try {if ((await fetch(url+'/health')).ok) break;}catch {} await delay(100);}
    const before=await stock();
    const quote = await post('/api/process',{message:'Need quote for 2 CCTV cameras'}).then(r=>r.json());
    assert.equal(quote.order,null);
    const draft = await post('/api/process',{message:'Generate invoice for 2 CCTV cameras'}).then(r=>r.json());
    assert.equal(draft.verified,true);
    assert.equal(draft.order.status,'ready_to_confirm');
    assert.deepEqual(await stock(),before);
    const confirm='/api/orders/'+draft.order.id+'/confirm';
    assert.equal((await post(confirm,{confirm:true},false)).status,401);
    assert.equal((await post(confirm,{confirm:false})).status,400);
    assert.deepEqual(await stock(),before);
    const first=await post(confirm,{confirm:true});assert.equal(first.status,200);
    assert.equal((await first.json()).status,'confirmed');
    const after=await stock();
    const old=before.find(p=>p.id==='P001').stockQty, current=after.find(p=>p.id==='P001').stockQty;
    assert.equal(old-current,2);
    assert.equal((await post(confirm,{confirm:true})).status,200);
    assert.deepEqual(await stock(),after);
  } finally {child.kill();fs.rmSync(dir,{recursive:true,force:true});}
});
