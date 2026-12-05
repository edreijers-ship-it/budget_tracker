const { chromium } = require('playwright-core');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args:['--no-sandbox'] });
  const ctx = await b.newContext({ viewport:{width:1280,height:900} });
  await ctx.addInitScript({ content: fs.readFileSync(require('path').join(__dirname,'mocksheets.js'),'utf8') });
  const errs=[]; const ok=(c,m)=>console.log((c?'PASS ':'FAIL ')+m);
  const url='file://'+require('path').resolve(__dirname,'../apps/claude-artifact/index.html');
  const pc = await ctx.newPage(); pc.on('pageerror', e=>errs.push('pc '+e.message));
  await pc.goto(url); await pc.waitForTimeout(500);
  ok(await pc.evaluate(()=>BT.mode)==='sheets','sheets mode');
  await pc.click('button:has-text("Load demo data")');
  await pc.waitForFunction(()=>BT.pending===0, null, {timeout:10000}); await pc.waitForTimeout(300);
  const sh = await pc.evaluate(()=>{ const s=JSON.parse(localStorage.getItem("MOCKSHEETS")); return {tx:s.Transactions.length, acc:s.Accounts.length, plan:s.Planned.length, set:s.Settings.length}; });
  console.log(JSON.stringify(sh));
  const n = await pc.evaluate(()=>BT.state.transactions.length);
  // round trip: reload from sheet equals state
  const same = await pc.evaluate(async()=>{ const before=JSON.stringify(BT.state); await BT.reloadFromSheet(true); const a=JSON.parse(before), c=BT.state; return {n1:a.transactions.length,n2:c.transactions.length, acc:JSON.stringify(a.accounts)===JSON.stringify(c.accounts), plan:JSON.stringify(a.planned)===JSON.stringify(c.planned), pa:JSON.stringify(a.planned[0]), pc:JSON.stringify(c.planned[0]), tx: JSON.stringify(a.transactions.map(t=>[t.id,t.date,t.amount,t.category,t.isTransfer,!!t.isValuation,t.plannedId||null]).sort())===JSON.stringify(c.transactions.map(t=>[t.id,t.date,t.amount,t.category,t.isTransfer,!!t.isValuation,t.plannedId||null]).sort()), budgets: JSON.stringify(a.budgets)===JSON.stringify(c.budgets), cats: JSON.stringify(a.categories)===JSON.stringify(c.categories)}; });
  console.log(JSON.stringify(same)); ok(same.n1===same.n2 && same.acc && same.plan && same.tx && same.budgets && same.cats,'sheet round-trip identical');
  ok(await pc.evaluate(()=>BT.detectTransfers().length)===2,'still 2 suggestions: '+await pc.evaluate(()=>BT.detectTransfers().length));
  ok(await pc.evaluate(()=>BT.state.transactions.filter(t=>t.review).length)===3,'3 demo review items');
  // import card CSV with fee column + broken rows
  await pc.click('nav >> text=Import CSV');
  await pc.fill('#csvText','Date,Description,Amount,Fee\n2026-12-01,Rimi,-12.50,0\n2026-12-02,Some shop XYZ,-30.00,1.50\n31.13.2026,Bad date row,-5,0\n2026-12-03,Unreadable amount,abc,0\n2026-12-04,Refund from shop,9.99,0\nTotal,,,\n');
  await pc.click('text=Parse pasted text');
  console.log('map', JSON.stringify(await pc.evaluate(()=>BT.ui.csv.map)));
  await pc.selectOption('[data-csv=accountId]', {label:'💳 Swedbank credit card'}); await pc.click('[data-act=doImport]');
  await pc.waitForFunction(()=>BT.pending===0);
  const imp = await pc.evaluate(()=>BT.state.transactions.filter(t=>t.accountId==='acc_card' && t.date>='2026-11-30' && t.createdAt && !t.plannedId).map(t=>[t.date,t.description,t.amount,t.category,t.review||'']));
  console.log(JSON.stringify(imp,null,0));
  ok(imp.some(t=>t[1].startsWith('Fee')&&t[2]===-1.5&&t[3]==='Fees & charges'),'fee row created');
  ok(imp.filter(t=>/couldn't be read/.test(t[4])).length===2,'invalid rows kept for review');
  ok(await pc.evaluate(()=>BT.ui.tab)==='review','jumps to review');
  await pc.screenshot({path:'/tmp/review.png', fullPage:true});
  // fix the bad amount via editor
  await pc.click('.rev:has-text("Unreadable amount") [data-act=editTx]');
  await pc.fill('.modal [name=amount]','-7,25'); await pc.selectOption('.modal [name=category]','Shopping'); await pc.click('.modal button.pri');
  await pc.waitForFunction(()=>BT.pending===0); await pc.evaluate(()=>BT.reloadFromSheet(true));
  const fx = await pc.evaluate(()=>BT.state.transactions.find(t=>t.description==='Unreadable amount'));
  ok(fx.amount===-7.25 && fx.category==='Shopping' && !fx.review,'edit fixes and clears review (persisted)');
  await pc.click('.rev:has-text("Refund from shop") [data-act=reviewOk]'); await pc.waitForFunction(()=>BT.pending===0);
  ok(!(await pc.evaluate(()=>BT.state.transactions.find(t=>t.description==='Refund from shop').review)),'accept clears review');

  // phone adds cash expense
  const ph = await ctx.newPage(); ph.on('pageerror', e=>errs.push('ph '+e.message)); await ph.setViewportSize({width:390,height:844});
  await ph.goto(url); await ph.waitForTimeout(500);
  await ph.fill('#quickAdd [name=amount]','7,40'); await ph.click('.chip:has-text("Eating out")'); await ph.fill('#quickAdd [name=note]','Kebab'); await ph.click('#quickAdd button.pri');
  await ph.waitForFunction(()=>BT.pending===0); 
  await pc.evaluate(()=>BT.reloadFromSheet(false)); await pc.waitForTimeout(200);
  ok(await pc.evaluate(()=>BT.state.transactions.some(t=>t.description==='Kebab' && t.amount===-7.4)),'PC sees phone expense after sync');
  // edits: confirm all transfers (4 row updates), unmark, delete
  await pc.click('nav >> text=Transfers'); await pc.click('[data-act=confirmAll]'); await pc.waitForFunction(()=>BT.pending===0);
  await pc.evaluate(()=>BT.reloadFromSheet(true)); ok(await pc.evaluate(()=>BT.detectTransfers().length)===0,'confirm persisted to sheet');
  // plan: mark rent? rent already paid; mark electricity paid
  await pc.click('nav >> text=Monthly plan'); await pc.screenshot({path:'/tmp/plan.png', fullPage:true});
  await pc.click('tr:has-text("Electricity") [data-act=planDone]'); await pc.waitForFunction(()=>BT.pending===0);
  await pc.evaluate(()=>BT.reloadFromSheet(true));
  ok(await pc.evaluate(()=>BT.state.transactions.some(t=>t.plannedId==='pl_power')),'mark paid creates linked tx (persisted)');
  const carBefore = await pc.evaluate(()=>BT.state.transactions.filter(t=>t.accountId==='acc_car').reduce((s,t)=>s+t.amount,0));
  const expBefore = await pc.evaluate(()=>BT.monthTotals(new Date().toISOString().slice(0,7)).expenses);
  await pc.click('tr:has-text("Car loan payment") [data-act=planDone]'); await pc.waitForFunction(()=>BT.pending===0);
  await pc.evaluate(()=>BT.reloadFromSheet(true));
  const carAfter = await pc.evaluate(()=>BT.state.transactions.filter(t=>t.accountId==='acc_car').reduce((s,t)=>s+t.amount,0));
  const expAfter = await pc.evaluate(()=>BT.monthTotals(new Date().toISOString().slice(0,7)).expenses);
  ok(Math.abs(carAfter-carBefore-207)<0.01 && Math.abs(expAfter-expBefore-43.5)<0.01, 'loan payment: principal to loan, interest as expense');
  ok(await pc.evaluate(()=>BT.detectTransfers().length)===0,'no new suggestions from loan payment: '+JSON.stringify(await pc.evaluate(()=>BT.detectTransfers().map(p=>[p.out.description,p.in.description]))));
  await pc.fill('#addPlan [name=name]','Gym'); await pc.fill('#addPlan [name=amount]','35'); await pc.selectOption('#addPlan [name=category]','Health'); await pc.fill('#addPlan [name=day]','20'); await pc.click('#addPlan button');
  await pc.waitForFunction(()=>BT.pending===0); await pc.evaluate(()=>BT.reloadFromSheet(true));
  ok(await pc.evaluate(()=>BT.state.planned.some(p=>p.name==='Gym' && p.amount===35 && p.day===20)),'plan item persisted');
  // investments & loans
  await pc.click('nav >> text=Investments, loans');
  await pc.fill('.item[data-acc=acc_fund] [name=value]','3200'); await pc.click('.item[data-acc=acc_fund] button'); await pc.waitForFunction(()=>BT.pending===0);
  const fundBal = await pc.evaluate(()=>{ const a=BT.state.transactions.filter(t=>t.accountId==='acc_fund'); return 2400 + a.reduce((s,t)=>s+t.amount,0); });
  ok(Math.abs(fundBal-3200)<0.01,'investment value update');
  const incBefore = await pc.evaluate(()=>BT.monthTotals(new Date().toISOString().slice(0,7)).income);
  await pc.fill('.item[data-acc=acc_car] [data-loan=balance]','8000'); await pc.press('.item[data-acc=acc_car] [data-loan=balance]','Tab'); await pc.waitForFunction(()=>BT.pending===0);
  await pc.fill('.item[data-acc=acc_car] [data-loan=principal]','210'); await pc.press('.item[data-acc=acc_car] [data-loan=principal]','Tab'); await pc.waitForFunction(()=>BT.pending===0);
  await pc.evaluate(()=>BT.reloadFromSheet(true));
  const car = await pc.evaluate(()=>{ const a=BT.state.accounts.find(a=>a.id==='acc_car'); const bal=a.startingBalance+BT.state.transactions.filter(t=>t.accountId==='acc_car').reduce((s,t)=>s+t.amount,0); return {bal:Math.round(bal*100)/100, p:a.principal, i:a.interest, e:a.endDate}; });
  console.log(JSON.stringify(car)); ok(car.bal===-8000 && car.p===210 && car.i===43.5 && /^\d{4}-\d\d$/.test(car.e),'loan fields persisted');
  ok(await pc.evaluate(()=>BT.monthTotals(new Date().toISOString().slice(0,7)).income)===incBefore,'value updates not counted as income');
  await pc.screenshot({path:'/tmp/invest.png', fullPage:true});
  await pc.click('nav >> text=Dashboard'); await pc.screenshot({path:'/tmp/dash2.png', fullPage:true});
  // delete tx + many deletes (rewrite path) via demo reload
  await pc.click('nav >> text=Accounts & data'); await pc.click('[data-act=demo]'); await pc.click('.dlg [data-r="1"]'); await pc.waitForFunction(()=>BT.pending===0, null, {timeout:15000});
  await pc.evaluate(()=>BT.reloadFromSheet(true)); ok(await pc.evaluate(()=>BT.state.transactions.length)===n,'demo reload via full rewrite: '+await pc.evaluate(()=>BT.state.transactions.length)+' vs '+n);
  // erase
  await pc.click('[data-act=reset]'); await pc.click('.dlg [data-r="1"]'); await pc.waitForTimeout(500);
  await pc.evaluate(()=>BT.reloadFromSheet(true)); ok(await pc.evaluate(()=>BT.state.transactions.length+BT.state.accounts.length+BT.state.planned.length)===0,'erase clears sheet');
  console.log('errors', errs);
  await b.close();
})();
