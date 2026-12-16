const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
(async()=>{
const byId=new Map(),calls=[],alerts=[];
let modalHtml='', roles={role:'manager'}, synthetic;
const el=id=>byId.get(id)??byId.set(id,{value:'',checked:false,disabled:false,readOnly:false,isConnected:true,textContent:'',classList:{toggle(){}},before(){},focus(){}}).get(id);
const deps={
 opsEl:id=>id==='parkingOpsModal'?null:el(id),
 opsModal:(title,body,footer)=>{
   modalHtml=body+footer;
   byId.clear();
   for(const hit of modalHtml.matchAll(/<input\b([^>]*)>/g)){
    const [, attrs]=hit,id=/\bid="([^"]+)"/.exec(attrs)?.[1];
    if(!id)continue;
    const field=el(id);
    field.value=/\bvalue="([^"]*)"/.exec(attrs)?.[1]??'';
    field.disabled=/\bdisabled\b/.test(attrs);
   }
   for(const hit of modalHtml.matchAll(/<textarea\b[^>]*\bid="([^"]+)"[^>]*>([^<]*)<\/textarea>/g))el(hit[1]).value=hit[2];
   el('stayEditType').value=synthetic.vehicle_type_id;
   el('pendingStayType').value=synthetic.vehicle_type_id;
 },
 closeParkingOpsModal:()=>{},
 openInvoiceCustomerForm:async()=>({name:'TEST'}),
 queueStayRefresh:()=>{},
 crypto:{randomUUID:()=> 'synthetic-request'},
 document:{createElement:()=>({}),addEventListener:()=>{},querySelector:()=>null},
 window:{},
 setInterval:()=>{},
 hotelVoucherFields:()=>'<input id="editStayVoucherCodes">',
 db:{rpc:async (name,args)=>{calls.push({name,args});return {data:name==='parking_stay_price'?20:name==='parking_stay_category_quote'?80:{},error:null};}},
 stayControlNumber:r=>r.reference,
 esc:String, fmt:String, money:n=>Number(n).toFixed(2)+' EUR',
 alert:s=>alerts.push(s),
 updateManualPaymentUI:()=>{},openStayCollection:()=>{},renderOutside:()=>{},renderTotalStays:()=>{},
 modifyReservation:()=>{},editVehicleData:()=>{},createManualReservation:()=>{}
};
const runtime=vm.createContext(deps);
const run=(code)=>vm.runInContext(code,runtime);
for(const file of ['stay-workflow.js','pending-stay-edit.js'])run(fs.readFileSync(path.join(__dirname,'..','backoffice',file),'utf8'));
const npmOpen=async ({paid=true,role='manager',source='admin',started=false}={})=>{
 synthetic={id:'synthetic-id',reference:'SYNTHETIC',entry_at:'2027-01-19T14:00:00.000Z',exit_at:'2027-01-22T11:00:00.000Z',
  vehicle_type_id:'tourism',payment_method:'cash',payment_status:paid?'paid':'pending',last_movement_at:started?'2027-01-19T14:00:00.000Z':null,
  duration_days:3,amount_eur:54,plate:'1234ABC',vehicle_make_model:'TEST',notes:'',source,updated_at:'2027-01-01T10:00:00.000Z'};
 roles.role=role;calls.length=0;alerts.length=0;
 Object.assign(runtime,{reservations:[synthetic],vehicleTypes:[{id:'tourism',name:'Turismo'}],currentProfile:roles});
 await run('editVehicleData("synthetic-id")');
};
let n=0;
const it=async(name,f)=>{await f();n++;console.log('PASS '+name)};
const set=(id,value)=>{el(id).value=value};
const last=()=>calls.at(-1);
await it('Editar estancia (pagada) renders date/time exit and sends exact Madrid time',async()=>{
 await npmOpen({source:'web'});
 assert.match(modalHtml,/<input id="stayEditExit" type="datetime-local"/);
 assert.equal(el('stayEditExit').value,'2027-01-22T12:00');
 set('stayEditExit','2027-01-22T13:15');await run('stayEditExitChanged()');await run('saveStayEdit()');
 assert.equal(last().name,'parking_save_stay_changes_with_exit');
 assert.equal(last().args.p_data.requested_exit_at,'2027-01-22T12:15:00.000Z');
 assert.equal(last().args.p_data.amount_eur,54);assert.equal(last().args.p_data.days,3);
});
await it('Entry-only paid edit keeps original exit, existing paid days and legacy RPC',async()=>{
 await npmOpen();set('stayEditEntry','2027-01-20T15:00');await run('quoteStayEdit()');await run('saveStayEdit()');
 assert.equal(last().name,'parking_save_stay_changes');
 assert.equal(last().args.p_data.exit,'2027-01-22T11:00:00.000Z');assert.equal(last().args.p_data.days,3);
 assert.equal(last().args.p_data.keep_exit_at,true);assert.equal(last().args.p_data.amount_eur,54);
});
await it('Paid day reduction does not invoke save or payment',async()=>{
 await npmOpen();set('stayEditExit','2027-01-21T12:00');await run('stayEditExitChanged()');await run('saveStayEdit()');
 assert.equal(el('stayEditSave').disabled,true);assert.match(el('stayEditSummary').textContent,/reducir una estancia pagada/i);
 assert.equal(calls.length,0);
});
await it('Employee cannot shorten even the same paid day',async()=>{
 await npmOpen({role:'employee'});set('stayEditExit','2027-01-22T11:00');await run('stayEditExitChanged()');await run('saveStayEdit()');
 assert.equal(el('stayEditSave').disabled,true);assert.match(el('stayEditSummary').textContent,/Solo gerente/);assert.equal(calls.length,0);
});
await it('Paid extension quotes, keeps exact minutes and uses existing incremental amount',async()=>{
 await npmOpen();set('stayEditExit','2027-01-23T12:45');await run('stayEditExitChanged()');await run('saveStayEdit()');
 assert.equal(calls[0].name,'parking_stay_price');assert.equal(calls[0].args.p_entry_at,'2027-01-22T11:00:00.000Z');
 assert.equal(last().args.p_data.requested_exit_at,'2027-01-23T11:45:00.000Z');assert.equal(last().args.p_data.days,4);assert.equal(last().args.p_data.amount_eur,74);
});
await it('Vehicle already checked in has locked start, editable exit',async()=>{
 await npmOpen({started:true});assert.equal(el('stayEditEntry').disabled,true);
 set('stayEditExit','2027-01-22T13:30');await run('stayEditExitChanged()');await run('saveStayEdit()');
 assert.equal(last().args.p_data.entry_at,'2027-01-19T14:00:00.000Z');assert.equal(last().args.p_data.requested_exit_at,'2027-01-22T12:30:00.000Z');
});
await it('Pending branch edits a precise end without collecting or printing',async()=>{
 await npmOpen({paid:false});
 assert.match(modalHtml,/<input id="pendingStayEnd" type="datetime-local"/);
 set('pendingStayEnd','2027-01-21T11:45');await run('pendingStayExitChanged()');await run('savePendingStayEdit()');
 assert.equal(last().name,'parking_edit_pending_stay_with_exit');assert.equal(last().args.p_data.requested_exit_at,'2027-01-21T10:45:00.000Z');
 assert.equal(last().args.p_data.duration_days,2);assert.equal(last().args.p_data.amount_eur,undefined);
});
await it('Pending entry-only keeps end and legacy RPC',async()=>{
 await npmOpen({paid:false});set('pendingStayEntry','2027-01-20T15:30');await run('quotePendingStayEdit()');await run('savePendingStayEdit()');
 assert.equal(el('pendingStayEnd').value,'2027-01-22T12:00');assert.equal(last().name,'parking_edit_pending_stay');
 assert.equal(last().args.p_data.keep_exit_at,true);assert.equal(last().args.p_data.duration_days,3);
});
await it('Invalid and >24-day periods do not reach save',async()=>{
 await npmOpen({paid:false});set('pendingStayEnd','2027-01-19T14:59');await run('pendingStayExitChanged()');await run('savePendingStayEdit()');
 assert.equal(el('pendingStaySave').disabled,true);assert.match(el('parkingOpsMessage').textContent,/posterior a la entrada/);
 set('pendingStayEnd','2027-02-20T12:00');await run('pendingStayExitChanged()');await run('savePendingStayEdit()');
 assert.equal(el('pendingStaySave').disabled,true);assert.match(el('parkingOpsMessage').textContent,/24 días/);assert.equal(calls.length,0);
});
await it('Editing days again recalculates exit through legacy route',async()=>{
 await npmOpen();set('stayEditExit','2027-01-22T13:15');await run('stayEditExitChanged()');
 set('stayEditDays','4');await run('stayEditDaysChanged()');await run('saveStayEdit()');
 assert.equal(el('stayEditExit').value,'2027-01-23T12:00');assert.equal(last().name,'parking_save_stay_changes');
});
await it('Invoice form restores exact exit in the edit form',async()=>{
 await npmOpen({started:true});set('stayEditExit','2027-01-22T13:15');await run('stayEditExitChanged()');
 await run('prepareStayEditInvoice()');await run('saveStayEdit()');
 assert.equal(el('stayEditExit').value,'2027-01-22T13:15');
 assert.equal(last().args.p_data.requested_exit_at,'2027-01-22T12:15:00.000Z');
 assert.equal(last().args.p_data.invoice_customer.name,'TEST');
});
await it('Madrid time: winter, summer, and unsafe DST hours',async()=>{
 assert.equal(run('stayEditMadridDate("2027-01-23T12:00","salida").toISOString()'),'2027-01-23T11:00:00.000Z');
 assert.equal(run('stayEditMadridDate("2027-06-23T12:00","salida").toISOString()'),'2027-06-23T10:00:00.000Z');
 assert.throws(()=>run('stayEditMadridDate("2027-03-28T02:30","salida")'),/cambio de hora/);
 assert.throws(()=>run('stayEditMadridDate("2027-10-31T02:30","salida")'),/cambio de hora/);
});
console.log(n+' pruebas sintéticas sin conexiones ni cobros');
})().catch(err=>{console.error(err);process.exitCode=1;});
