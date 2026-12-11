const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');const root=path.resolve(__dirname,'..');const nodes=new Map(),focus=[],calls=[],prints=[];
function node(id){if(!nodes.has(id))nodes.set(id,{id,value:'',textContent:'',innerHTML:'',checked:false,disabled:false,style:{},classList:{toggle(){}},focus(){focus.push(id)},setSelectionRange(){},querySelectorAll(){return[]}});return nodes.get(id)}
const reservation={id:'stay',reference:'E-TEST',vehicle_type_id:'tourism',entry_at:'2026-10-19T08:00:00Z',exit_at:'2026-10-20T08:00:00Z',duration_days:1,amount_eur:19,tariff_amount_eur:19,plate:'1234ABC',vehicle_make_model:'SEAT',payment_method:'cash',payment_status:'paid',updated_at:'2026-10-19T08:00:00Z'};
let gate=null;const ctx={console,Map,Set,Date,Number,Promise,crypto:{randomUUID:()=>String(Math.random())},opsEl:node,esc:v=>String(v??''),fmt:v=>v,money:v=>v+' €',vehicleTypes:[{id:'tourism',code:'TURISMO',name:'Turismo'},{id:'xl',code:'XL',name:'XL'}],currentProfile:{role:'employee'},reservations:[reservation],insideSessions:[],outsideSessions:[],spots:[],updateManualPaymentUI(){},createManualReservation(){},modifyReservation(){},openStayCollection(){},renderOutside(){},insideAttention:({planned_exit_at})=>new Date(planned_exit_at)<new Date()?'overdue':'normal',localInput:d=>d.toISOString().slice(0,16),standardPrice:()=>19,activeTotalStayRows:()=>[],refreshAll:async()=>{},showCreatedStay(){},queueStayRefresh(){},loadParkingHotels:async()=>{},loadReservations:async()=>{},printParkingThermal:async html=>prints.push(html),buildSimplifiedTicket:r=>r.number,closeParkingOpsModal(){},showParkingInvoicePreview(){},setTimeout:()=>1,clearTimeout(){},alert(){},openInvoiceCustomerForm:async()=>({name:'Cliente',tax_id:'B12345678',address:'Calle 1'}),document:{querySelector:()=>node('createButton'),querySelectorAll:()=>[],addEventListener(){}},opsModal(_title,html,actions=''){html+=actions;for(const m of html.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*>/g)){node(m[1]).value=m[0].match(/value="([^"]*)"/)?.[1]||''}for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const options=[...m[2].matchAll(/<option value="([^"]+)"([^>]*)>/g)];node(m[1]).value=(options.find(x=>x[2].includes('selected'))||options[0])?.[1]||''}},db:{rpc:async(name,args)=>{calls.push({name,args});if(gate)await gate;if(name==='parking_stay_price')return{data:args.p_days*19};if(name==='parking_resolve_hotel_vouchers')return{data:{hotel_name:'HOTEL',days:args.p_codes.length,available_days:5}};return{data:{reservation:{...reservation,payment_method:args.p_data?.payment_method||'cash'},receipt:null}}}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(root,'backoffice/hotel-vouchers.js'),'utf8'),ctx);vm.runInContext(fs.readFileSync(path.join(root,'backoffice/stay-workflow.js'),'utf8'),ctx);
const enter=id=>({key:'Enter',target:node(id),preventDefault(){},stopImmediatePropagation(){}});
(async()=>{
 await ctx.handleManualStayEnter(enter('mPlate'));assert.equal(focus.at(-1),'mModel');await ctx.handleManualStayEnter(enter('mModel'));assert.equal(focus.at(-1),'mPayment');assert.equal(calls.length,0);
 for(const [id,v]of Object.entries({mPlate:'1234ABC',mModel:'SEAT',mEntry:'2026-10-19T08:00',mDays:'1',mPrice:'19',mType:'tourism',mPayment:'cash'}))node(id).value=v;
 let release;gate=new Promise(r=>release=r);const first=ctx.handleManualStayEnter(enter('mPayment'));await Promise.resolve();await ctx.createManualReservation();assert.equal(calls.filter(x=>x.name==='parking_create_paid_stay').length,1);gate=null;release();await first;assert.equal(node('mPlate').value,'');
 node('mPayment').value='hotel_voucher';node('mType').value='xl';ctx.updateManualPaymentUI();assert.equal(node('mType').value,'tourism');assert.equal(node('mType').disabled,true);node('mPlate').value='5678DEF';node('mModel').value='FORD';node('mDays').value='2';node('mVoucherCodes').value='H-1';await ctx.maybeCreateManualFromVouchers();assert.equal(calls.filter(x=>x.name==='parking_create_paid_stay').length,1);node('mVoucherCodes').value='H-1 H-2';await ctx.maybeCreateManualFromVouchers();assert.equal(calls.filter(x=>x.name==='parking_create_paid_stay').length,2);
 reservation.last_movement_at=reservation.entry_at;await ctx.modifyReservation('stay');await new Promise(r=>setImmediate(r));assert.equal(node('stayEditAmount').value,'19.00');node('stayEditDays').value='2';await ctx.quoteStayEdit();assert.equal(node('stayEditAmount').value,'38.00');assert(node('stayEditSummary').textContent.includes('19 €'));
 node('stayEditAmount').value='40';node('stayEditModel').value='KIA';await ctx.prepareStayEditInvoice();assert.equal(node('stayEditModel').value,'KIA');assert.equal(Number(node('stayEditAmount').value),40);assert.equal(node('stayEditDays').value,2);await ctx.saveStayEdit();const saved=calls.find(x=>x.name==='parking_save_stay_changes');assert(saved);assert.equal(saved.args.p_data.amount_eur,40);assert.equal(saved.args.p_data.invoice_customer.tax_id,'B12345678');
 delete reservation.last_movement_at;
 const editDocuments=[];
 ctx.printStayEditVoucher=async()=>editDocuments.push('voucher');
 ctx.printParkingThermal=async()=>editDocuments.push('receipt');
 ctx.showParkingInvoicePreview=async()=>editDocuments.push('invoice');
 ctx.db.rpc=async(name,args)=>{
  calls.push({name,args});
  if(name==='parking_stay_price')return {data:args.p_days*19};
  const charge=args.p_data.amount_eur>reservation.amount_eur;
  return {data:{reservation,receipt:charge?{number:'1'}:null,invoice:charge?{number:'2'}:null}};
 };
 for(const price of [19,40]){
  await ctx.modifyReservation('stay');
  node('stayEditAmount').value=String(price);
  node('stayEditModel').value='KIA';
  ctx.updateStayEditSummary();
  assert.equal(node('stayEditSave').textContent,price===19?'Guardar cambios':'Cobrar 21 € y guardar');
  await ctx.saveStayEdit();
  assert.equal(calls.at(-1).name,'parking_save_stay_changes');
  assert.equal(calls.at(-1).args.p_data.print_ticket,false);
  assert.deepEqual(editDocuments,[]);
 }
 reservation.last_movement_at=reservation.entry_at;
 await ctx.modifyReservation('stay');
 await ctx.quoteStayEdit();
 node('stayEditNotes').value='Actualizar solo las notas';
 await ctx.saveStayEdit();
 assert.equal(calls.at(-1).args.p_data.notes,'Actualizar solo las notas');
 assert.deepEqual(editDocuments,[]);
 const html=fs.readFileSync(path.join(root,'backoffice/index.html'),'utf8');const manual=html.slice(html.indexOf('<section id="manual"'),html.indexOf('</section>',html.indexOf('<section id="manual"')));assert(manual.indexOf('id="mNotes"')<manual.indexOf('<details'));assert(manual.indexOf('id="mName"')>manual.indexOf('<details'));assert(!manual.includes('<details open'));assert(!html.includes('Cobrar / Ticket'));
 const inside=html.split('\n').find(l=>l.startsWith('function renderInside(')),outside=html.split('\n').find(l=>l.startsWith('function renderOutside('));for(const text of [inside,outside])assert(!/Cambiar plaza|Reimprimir bono|Modificar reserva/.test(text));
 const printSource=html.slice(html.indexOf('async function printTotalStays('),html.indexOf('async function loadInside()'));assert(printSource.includes("over?'overdue':x.presence==='DENTRO'?'inside':'outside'"));assert(!printSource.includes('<button'));
 console.log('Estancias UI: matrícula→marca→pago, bloqueo doble alta, turismo automático, último bono crea, edición única conserva datos/factura, acciones solo Total y listado impreso sin botones con colores verificados.');
})().catch(e=>{console.error(e);process.exitCode=1});
