const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');const read=n=>fs.readFileSync(path.join(__dirname,'../backoffice',n),'utf8');
(async()=>{const dom=new JSDOM('<main id="modal"></main><div id="totalStaysBody"></div>',{runScripts:'outside-only'}),w=dom.window,d=w.document,el=id=>d.getElementById(id),calls=[];let closed=0,refreshed=0,paidEdit;
const r={id:'pending',reference:'E-305',vehicle_type_id:'type1',vehicle_make_model:'SEAT',plate:'1234ABC',duration_days:2,entry_at:'2026-11-06T09:00:00Z',exit_at:'2026-11-08T09:00:00Z',amount_eur:40,payment_status:'pending',status:'confirmed',customer_name:'Cliente',updated_at:'2026-11-05T15:00:00Z'};
Object.assign(w,{opsEl:el,reservations:[r],vehicleTypes:[{id:'type1',name:'Turismo'},{id:'type2',name:'Furgon/cochera'}],currentProfile:{role:'employee'},esc:x=>String(x??''),money:x=>x+' €',fmt:x=>x,stayControlNumber:r=>r.control_reference||r.reference||'',modifyReservation:async id=>paidEdit=id,closeParkingOpsModal:()=>closed++,queueStayRefresh:()=>refreshed++,opsModal:(title,body,actions)=>{el('modal').innerHTML='<h2>'+title+'</h2>'+body+actions+'<p id="parkingOpsMessage"></p>'},db:{rpc:async(name,args)=>{calls.push({name,args});await Promise.resolve();return{data:name==='parking_stay_price'?55:{...r,...args.p_data}}}}});const workflow=read('stay-workflow.js'),formatterStart=workflow.indexOf('function stayRemainingText('),formatterEnd=workflow.indexOf('const renderOutsideWithFinish',formatterStart),clockStart=workflow.indexOf('const stayEditMadridClock='),clockEnd=workflow.indexOf('function stayEditInput(',clockStart);assert(clockStart>=0&&clockEnd>clockStart);w.eval(workflow.slice(formatterStart,formatterEnd)+workflow.slice(clockStart,clockEnd)+read('pending-stay-edit.js'));await w.editVehicleData(r.id);assert.equal(el('pendingStayType').value,'type1');assert.equal(el('pendingStayPlate').value,'1234ABC');assert(el('modal').textContent.includes('Editar estancia'));el('pendingStayType').value='type2';await w.quotePendingStayEdit();assert(el('pendingStayTariffPrice').textContent.includes('55 €'));el('pendingStayPlate').value='9876XYZ';el('pendingStayName').value='Nombre nuevo';await Promise.all([w.savePendingStayEdit(),w.savePendingStayEdit()]);const saves=calls.filter(x=>x.name==='parking_edit_pending_stay');assert.equal(saves.length,1);assert.equal(saves[0].args.p_data.vehicle_type_id,'type2');assert.equal(saves[0].args.p_data.plate,'9876XYZ');assert.equal(saves[0].args.p_data.expected_updated_at,r.updated_at);assert.equal(closed,1);assert.equal(refreshed,1);assert(!calls.some(x=>/collect|payment|paid/.test(x.name)));
r.payment_status='paid';await w.editVehicleData(r.id);assert.equal(paidEdit,r.id);r.payment_status='pending';await w.editVehicleData(r.id);el('pendingStayModel').value='';await w.savePendingStayEdit();assert.equal(calls.filter(x=>x.name==='parking_edit_pending_stay').length,1);assert(el('parkingOpsMessage').textContent.includes('Completa'));
const now=Date.parse('2026-11-05T10:00:00Z');assert.equal(w.stayRemainingText(new Date(now+2*3600000+14*60000).toISOString(),now),'Quedan 2 h 14 min 0 s');assert.equal(w.stayRemainingText(new Date(now+42000).toISOString(),now),'Quedan 42 s');assert.equal(w.stayRemainingText(new Date(now-1).toISOString(),now),'Tiempo previsto agotado');w.Date.now=()=>now;el('totalStaysBody').innerHTML='<span data-stay-countdown="'+new Date(now+90000).toISOString()+'"></span>';w.refreshStayCountdowns();assert.equal(el('totalStaysBody').textContent,'Quedan 1 min 30 s');w.Date.now=()=>now+40000;w.refreshStayCountdowns();assert.equal(el('totalStaysBody').textContent,'Quedan 50 s');
const html=read('index.html'),a=html.indexOf('function hasStayVehicleData('),b=html.indexOf('async function editVehicleData(',a);Object.assign(w,{spotSelect:()=>'',statusTag:()=>'',storedInvoice:()=>null,paymentMethodLabel:()=>'',spots:[{id:'assigned',code:'LL-72'}],freeSpotsFor:()=>[{id:'free',code:'LL-41'}],loadReservations:async()=>refreshed++});w.eval(html.slice(a,b)+read('reservation-spots.js'));const table=w.reservationTable([r],true);assert(table.includes('Editar estancia'));assert(!table.includes('Editar vehículo'));assert(!table.includes('Completar vehículo'));assert(read('stay-workflow.js').includes('data-stay-countdown'));assert(!read('stay-workflow.js').includes('Finaliza en menos de 3 h'));
// A confirmed web booking keeps its assigned space visible while first entry is blocked.
Object.assign(r,{source:'web',payment_status:'paid',assigned_spot_id:'assigned',vehicle_make_model:''});
el('modal').innerHTML=w.reservationTable([r],true);
const selector=el('spot-'+r.id);
assert.equal(selector.selectedOptions[0].textContent,'LL-72');
assert.equal(selector.querySelector('option[value="free"]').textContent,'LL-41');
assert(!el('modal').querySelector('button[onclick^="checkIn"]'));
w.db.rpc=async(name,args)=>{calls.push({name,args});return{data:{assigned_spot_id:args.p_spot_id}}};
selector.value='free';
selector.dispatchEvent(new w.Event('change',{bubbles:true}));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(r.assigned_spot_id,'free');
assert.equal(calls.at(-1).name,'parking_set_pending_stay_spot');
r.vehicle_make_model='SEAT';
el('modal').innerHTML=w.reservationTable([r],true);
assert(el('modal').querySelector('button[onclick^="checkIn"]'));
const operations=read('operations.js');
const checkInStart=operations.indexOf('async function checkIn(');
const checkInEnd=operations.indexOf('\n',checkInStart);
const entryPrints=[],entryAlerts=[];
Object.assign(w,{
 alert:message=>entryAlerts.push(message),
 registerIssuedDocument:async()=>null,
 printEntryVoucher:async(_window,reservation)=>entryPrints.push(reservation.id)
});
w.db.rpc=async(name,args)=>{calls.push({name,args});return{data:{receipt:null}}};
w.eval(operations.slice(checkInStart,checkInEnd));
r.plate=' ';
await w.checkIn(r.id);
assert(entryAlerts.at(-1).includes('Guarda la matrícula'));
assert.equal(calls.at(-1).name,'parking_set_pending_stay_spot');
r.plate='9876XYZ';
await w.checkIn(r.id);
assert.equal(calls.at(-1).name,'parking_check_in_and_collect');
assert.deepEqual(entryPrints,[r.id]);
// Displayed hotel controls may differ from internal references: actions still use reservation IDs.
const staySource=read('stay-workflow.js'),renderStart=staySource.indexOf('renderTotalStays=function(){'),renderEnd=staySource.indexOf('\nasync function reprintActiveStay',renderStart);Object.assign(w,{totalStayDisplayRows:()=>[{reservationId:r.id,reference:'ANT-9',spot:'A-1',plate:r.plate,end:new Date(now+3600000).toISOString(),presence:'DENTRO'}],normalizeRotationPlate:x=>x,insideAttention:()=> 'due_soon',stayAttentionClass:()=> 'soonRow'});w.eval(staySource.slice(renderStart,renderEnd));w.renderTotalStays();assert(el('totalStaysBody').innerHTML.includes("modifyReservation('pending')"));assert(el('totalStaysBody').textContent.includes('Quedan'));
console.log('PASS: Editar estancia shows vehicle/current tariff and saves selected category without collection; paid stays keep amendment workflow; exact remaining time updates; hotel control labels keep actions tied to reservation IDs.');dom.window.close();})().catch(e=>{console.error(e);process.exitCode=1});
