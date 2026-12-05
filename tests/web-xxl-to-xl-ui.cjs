const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const code=fs.readFileSync('backoffice/web-xxl-to-xl.js','utf8');
(async()=>{
 const dom=new JSDOM('<div id="modal"></div>',{runScripts:'outside-only'});
 const w=dom.window,d=w.document,$=k=>d.getElementById(k), calls=[],alerts=[];
 try{
  w.esc=x=>String(x);w.opsEl=$;w.stayControlNumber=r=>r.reference;w.money=x=>x+' €';w.refreshAll=async()=>{};
  w.alert=s=>alerts.push(s);w.currentProfile={role:'employee'};
  const r={id:'fixture',reference:'E-TEST',status:'confirmed',source:'web',payment_status:'paid',vehicle_type_id:'xxl',duration_days:2};
  w.reservations=[r];w.vehicleTypes=[{id:'xxl',code:'XXL'},{id:'xl',code:'XL'}];
  w.stayEditState={reservation:r};w.stayEditPriceSerial=0;
  w.closeParkingOpsModal=()=>$('modal').replaceChildren();
  w.opsModal=(title,body,footer)=>{$('modal').innerHTML=title+body+footer+'<div id="parkingOpsMessage"></div>';};
  w.modifyReservation=async()=>{$('modal').innerHTML='<select id="stayEditType"><option value="xl">XL</option></select><input id="stayEditDays" value="2"><button id="stayEditSave">Guardar</button><div id="stayEditSummary"></div>';};
  w.quoteStayEdit=async()=>{throw Error('regular paid downgrade must not be used');};
  w.db={rpc:async(fn,args)=>{calls.push({fn,args});if(fn==='parking_web_xxl_to_xl_options')return{data:{spots:[{id:'free',code:'LL-11'}],xl_tariff_eur:37,paid_eur:43,expected_updated_at:'fixture-version'}};if(fn==='parking_web_xxl_to_xl_without_refund')return{data:{spot_code:'LL-11'}};throw Error('unexpected RPC '+fn);}};
  w.eval(code);
  await w.modifyReservation(r.id);assert.ok($('stayChangeWebXL'));
  await w.quoteStayEdit();assert.equal($('stayEditSave').disabled,true);assert.match($('stayEditSummary').textContent,/sin devolución/);
  $('stayChangeWebXL').click();await new Promise(resolve=>setImmediate(resolve));
  assert.match($('modal').textContent,/Tarifa XL: 37 € · Ya cobrado: 43 €/);
  await $('webXLSave').onclick();assert.equal(calls.length,1);
  $('webXLSpot').value='free';$('webXLFits').checked=true;
  await $('webXLSave').onclick();
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].args)),{p_reservation_id:'fixture',p_spot_id:'free',p_expected_updated_at:'fixture-version',p_fits_confirmed:true});
  assert.match(alerts[0],/Se conserva el cobro original/);
  w.currentProfile={role:'visitor'};await w.modifyReservation(r.id);assert.equal($('stayChangeWebXL'),null);
  w.currentProfile={role:'employee'};r.source='office';await w.modifyReservation(r.id);assert.equal($('stayChangeWebXL'),null);
  console.log('PASS authorized employee edit, actual XL vs paid, explicit fit acknowledgement and only two nonfinancial RPCs');
 }finally{dom.window.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
