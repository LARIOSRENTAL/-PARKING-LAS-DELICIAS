/* Ventas de bonos comercio y reservas con cobro separado. */
let pendingStayCreateId=null,commerceSaleBusy=false;
let commerceSaleRequestId=null;
function openCommerceSale(){
 commerceSaleRequestId=crypto.randomUUID();
 opsModal('Venta bonos comercio','<div class="grid2"><div class="field"><label for="commerceSalePackages">Cantidad de paquetes de bonos comercio</label><input id="commerceSalePackages" type="number" min="1" step="1" value="1" oninput="updateCommerceSalePrice()"><small id="commerceSalePackageLabel">1 paquete de bonos comercio · 25 tickets</small></div><div class="field"><label for="commerceSaleCategory">Tipo de vehículo</label><select id="commerceSaleCategory" onchange="updateCommerceSalePrice()"><option value="TURISMO">Turismos · 25 tickets = 20 €</option><option value="XL">Furgoneta / XL · 25 tickets = 25 €</option></select></div></div><div class="grid2"><div class="field"><label>Total de tickets</label><input id="commerceSaleQty" type="number" value="25" readonly></div><div class="field"><label>Precio total (€)</label><input id="commerceSalePrice" type="number" value="20.00" readonly></div></div><div class="field"><label>Forma de pago</label><select id="commerceSaleMethod" onchange="commerceSalePaymentChanged()"><option value="cash">Efectivo</option><option value="card">Tarjeta</option></select></div><label id="commerceSaleTicketWrap"><input id="commerceSaleTicket" type="checkbox" style="width:auto"> Imprimir ticket</label><div style="margin-top:14px"><label><input id="commerceSaleInvoice" type="checkbox" style="width:auto" onchange="commerceSaleInvoiceChanged()"> Generar factura</label></div><div id="commerceSaleInvoiceFields" class="hidden" style="margin-top:14px"><div class="field"><label>Nombre / razón social</label><input id="commerceCustomerName" maxlength="200"></div><div class="grid2"><div class="field"><label>NIF / CIF</label><input id="commerceCustomerTax" maxlength="40"></div><div class="field"><label>Teléfono (opcional)</label><input id="commerceCustomerPhone" type="tel" maxlength="40"></div></div><div class="field"><label>Domicilio (calle y número)</label><input id="commerceCustomerStreet" maxlength="350"></div><div class="grid2"><div class="field"><label>Código postal</label><input id="commerceCustomerPostal" maxlength="20"></div><div class="field"><label>Localidad</label><input id="commerceCustomerCity" maxlength="100"></div></div><div class="field"><label>Email (opcional)</label><input id="commerceCustomerEmail" type="email" maxlength="200"></div></div>','<button class="btn green" id="commerceSaleConfirm" onclick="sellCommerceBonuses()">Confirmar venta</button>');
 updateCommerceSalePrice();commerceSalePaymentChanged();
}
function updateCommerceSalePrice(){const n=Number(opsEl('commerceSalePackages').value),valid=Number.isSafeInteger(n)&&n>0&&n<=1000000;opsEl('commerceSaleQty').value=valid?n*25:'';opsEl('commerceSalePackageLabel').textContent=valid?n+(n===1?' paquete de bonos comercio':' paquetes de bonos comercio')+' · '+(n*25)+' tickets':'Cada paquete de bonos comercio contiene 25 tickets';opsEl('commerceSalePrice').value=valid?(n*(opsEl('commerceSaleCategory').value==='XL'?25:20)).toFixed(2):'';opsEl('commerceSaleConfirm').disabled=!valid||commerceSaleBusy;opsEl('parkingOpsMessage').textContent=valid?'':'Introduce una cantidad entera de paquetes mayor que cero.'}
function commerceSalePaymentChanged(){opsEl('commerceSaleTicket').checked=opsEl('commerceSaleMethod').value==='card'}
function commerceSaleInvoiceChanged(){opsEl('commerceSaleInvoiceFields').classList.toggle('hidden',!opsEl('commerceSaleInvoice').checked)}
function commerceInvoiceCustomer(){if(!opsEl('commerceSaleInvoice').checked)return null;const val=id=>opsEl(id).value.trim(),name=val('commerceCustomerName'),tax_id=val('commerceCustomerTax'),street=val('commerceCustomerStreet'),postal_code=val('commerceCustomerPostal'),city=val('commerceCustomerCity'),email=val('commerceCustomerEmail'),phone=val('commerceCustomerPhone');if(!name||!tax_id||!street||!postal_code||!city)throw Error('Completa nombre, NIF/CIF, domicilio, código postal y localidad para la factura.');if(email&&!opsEl('commerceCustomerEmail').checkValidity())throw Error('Revisa el email del cliente.');return{name,tax_id,address:[street,postal_code,city].join(', '),street,postal_code,city,email,phone}}
async function sellCommerceBonuses(){
 if(commerceSaleBusy)return;const button=opsEl('commerceSaleConfirm');let saved=false;
 try{const packages=Number(opsEl('commerceSalePackages').value);if(!Number.isSafeInteger(packages)||packages<1||packages>1000000)throw Error('Introduce una cantidad entera válida.');const customer=commerceInvoiceCustomer();commerceSaleBusy=true;button.disabled=true;
 const r=await db.rpc('parking_sell_commerce_packages',{p_request_id:commerceSaleRequestId,p_packages:packages,p_category:opsEl('commerceSaleCategory').value,p_payment_method:opsEl('commerceSaleMethod').value,p_print_ticket:opsEl('commerceSaleTicket').checked,p_invoice_customer:customer});if(r.error)throw r.error;saved=true;commerceSaleRequestId=null;closeParkingOpsModal();
 if(r.data.invoice)showParkingInvoicePreview(r.data.invoice);
 if(r.data.receipt){try{await printParkingThermal(buildSimplifiedTicket(r.data.receipt))}catch(e){alert('Venta guardada. No se imprimió el ticket: '+e.message+'. Reimprímelo desde Tickets emitidos; no repitas la venta.')}}
 else if(!r.data.invoice)alert('Venta registrada: '+r.data.sale.quantity+' tickets · '+money(r.data.sale.amount_eur));
 }catch(e){if(saved)alert('La venta ya está guardada. '+e.message);else opsEl('parkingOpsMessage').textContent=e.message}finally{commerceSaleBusy=false;if(button)button.disabled=false}
}
createManualReservation=async function(){
 if(manualStayCreateBusy)return;
 const b=document.querySelector('#manual button[onclick="createManualReservation()"]'),msg=opsEl('manualMsg');
 const plate=opsEl('mPlate').value.trim(),model=opsEl('mModel').value.trim();
 if(plate.length<3||model.length<1)return msg.textContent='Completa matrícula y marca/modelo.';
 manualStayCreateBusy=true;if(b)b.disabled=true;
 try{
 const dates=readManualStayDates();
 pendingStayCreateId=pendingStayCreateId||crypto.randomUUID();
 const r=await db.rpc('parking_create_unpaid_stay',{p_request_id:pendingStayCreateId,p_data:{plate,model,vehicle_type_id:opsEl('mType').value,entry_at:dates.entry.toISOString(),exit_at:dates.exit.toISOString(),days:dates.days,name:opsEl('mName').value,phone:opsEl('mPhone').value,email:opsEl('mEmail').value,notes:opsEl('mNotes').value}});
 if(r.error)throw r.error;pendingStayCreateId=null;
 msg.textContent='Reserva '+r.data.reference+' creada, pendiente de cobro.';
 for(const id of ['mName','mPhone','mEmail','mPlate','mModel','mNotes'])opsEl(id).value='';
 showCreatedStay(r.data);
 }catch(e){msg.textContent=e.message}finally{manualStayCreateBusy=false;if(b)b.disabled=false}
};
const previousReservationTable=reservationTable;
reservationTable=function(rows,actions=false){
 let h=previousReservationTable(rows,actions);if(!actions)return h;
 for(const r of rows){
  const paid=r.payment_status==='paid',prefix="onclick=\"checkIn('"+r.id+"')\"";
  h=h.replace(prefix+'\u003eMarcar entrada',paid?prefix+'>Dar entrada':"onclick=\"openStayCollection('"+r.id+"')\">Cobrar y dar entrada");
  if(!paid){h=h.replace("onclick=\"openStayCollection('"+r.id+"')\">Cobrar reserva","onclick=\"openStayCollection('"+r.id+"')\" style=\"display:none\">Cobrar reserva");}
  const status=paid?'PAGADO':'PENDIENTE DE PAGO';
  const pos=h.indexOf('>'+esc(r.reference)+'</b>'); // status changes only in matching row via status cell
  const marker='<td>'+statusTag(r.status)+'</td>';
  if(h.includes(marker))h=h.replace(marker,'<td><span class="tag '+(paid?'green':'red')+'">'+status+'</span></td>');
 }
 const template=document.createElement('template');template.innerHTML=h;for(const button of template.content.querySelectorAll('button')){if(['Generar factura','Ver factura','Ticket de cobro','Cobrar reserva'].includes(button.textContent.trim()))button.remove()}
 return template.innerHTML;
};
openStayCollection=function(id){
 const r=reservations.find(x=>x.id===id);if(!r)return;const paid=r.payment_status==='paid';if(paid)return;
 const spot=document.getElementById('spot-'+id)?.value;if(!spot)return alert('Selecciona una plaza antes de cobrar y dar entrada.');
 window.stayPaymentCurrent={id,spot,entry:r.entry_at,end:r.exit_at,type:r.vehicle_type_id,quoteSerial:0,lastPaymentMethod:'cash'};
 opsModal('Cobrar reserva y dar entrada · '+r.reference,
 '<div class="grid2"><div class="field"><label>Días de estancia</label><input id="stayCollectDays" type="number" min="1" max="24" value="'+Number(r.duration_days)+'" onchange="updateCombinedStayPayment(true)"></div><div class="field"><label>Fecha de salida</label><input id="stayCollectEnd" type="datetime-local" onchange="stayEndChanged()"></div></div><div id="stayCollectPrice" style="font-size:22px;font-weight:bold"></div><div class="field"><label>Forma de pago</label><select id="stayCollectMethod" onchange="updateCombinedStayPayment()"><option value="cash">Efectivo</option><option value="card">Tarjeta</option><option value="hotel_voucher">Bonos hotel</option><option value="hotel_voucher_old">Bonos hotel antiguos</option></select></div><div id="stayCollectHotelWrap" class="field hidden"><label for="stayCollectHotelName">Nombre del hotel / apartamentos</label><input id="stayCollectHotelName" maxlength="120" autocomplete="organization" placeholder="Escribe el nombre del hotel" style="text-transform:uppercase"></div><div id="stayCollectVouchers"></div><div class="field"><label for="stayCollectNotes">Notas de la estancia</label><textarea id="stayCollectNotes">'+esc(r.notes||'')+'</textarea></div><label id="stayCollectPrintWrap"><input type="checkbox" id="stayCollectPrint" style="width:auto"> Imprimir ticket de cobro</label><div id="stayCollectInvoiceWrap" style="margin-top:12px" class="'+(['admin','manager','employee'].includes(currentProfile?.role)?'':'hidden')+'"><label><input type="checkbox" id="stayCollectInvoice" style="width:auto" onchange="stayCollectionInvoiceChanged()"> Generar factura</label><div id="stayCollectInvoiceFields" class="hidden" style="margin-top:10px"><div class="field"><label>Nombre / razón social</label><input id="stayInvoiceName" maxlength="200" value="'+esc(r.customer_name||'')+'"></div><div class="field"><label>NIF / CIF</label><input id="stayInvoiceTax" maxlength="40" value="'+esc(r.customer_tax_id||r.tax_id||'')+'"></div><div class="field"><label>Domicilio completo (calle, número, código postal y localidad)</label><textarea id="stayInvoiceAddress" maxlength="500">'+esc(r.customer_address||r.address||'')+'</textarea></div></div></div>',
 '<button class="btn green" id="stayCollectConfirm" onclick="confirmCombinedStayPayment()">Cobrar y dar entrada</button>');
 updateCombinedStayPayment();
};
function combinedStayDateError(ctx,days,end){if(!Number.isInteger(days)||days<1||days>24)return 'La duración debe estar entre 1 y 24 días.';if(!Number.isFinite(end.getTime())||end<=new Date(ctx.entry))return 'La salida debe ser posterior a la entrada.';return ''}
function stayEndChanged(){const ctx=window.stayPaymentCurrent;if(!ctx)return;const end=new Date(opsEl('stayCollectEnd').value),days=Math.ceil((end-new Date(ctx.entry))/86400000);const error=combinedStayDateError(ctx,days,end);opsEl('parkingOpsMessage').textContent=error;if(error){++ctx.quoteSerial;ctx.quoteReady=false;opsEl('stayCollectConfirm').disabled=true;return}ctx.end=end.toISOString();opsEl('stayCollectDays').value=days;updateCombinedStayPayment(false)}
async function updateCombinedStayPayment(fromDays=false){
 const ctx=window.stayPaymentCurrent;if(!ctx)return;const serial=++ctx.quoteSerial;ctx.quoteReady=false;opsEl('stayCollectConfirm').disabled=true;
 const days=Number(opsEl('stayCollectDays').value),method=opsEl('stayCollectMethod').value;
 opsEl('stayCollectConfirm').textContent=method==='hotel_voucher'||method==='hotel_voucher_old'?'Dar entrada':'Cobrar y dar entrada';
 if(!Number.isInteger(days)||days<1||days>24){opsEl('parkingOpsMessage').textContent='La duración debe estar entre 1 y 24 días.';return}
 if(fromDays||!ctx.end)ctx.end=new Date(new Date(ctx.entry).getTime()+days*86400000).toISOString();
 const end=new Date(ctx.end),error=combinedStayDateError(ctx,days,end);opsEl('parkingOpsMessage').textContent=error;if(error)return;
 opsEl('stayCollectEnd').value=localInput(end);
 const voucher=method==='hotel_voucher'||method==='hotel_voucher_old';opsEl('stayCollectHotelWrap').classList.toggle('hidden',method!=='hotel_voucher_old');opsEl('stayCollectHotelName').required=method==='hotel_voucher_old';opsEl('stayCollectInvoiceWrap').classList.toggle('hidden',voucher||!['admin','manager','employee'].includes(currentProfile?.role));if(voucher){opsEl('stayCollectInvoice').checked=false;stayCollectionInvoiceChanged()}if(ctx.lastPaymentMethod!==method){opsEl('stayCollectPrint').checked=method==='card';ctx.lastPaymentMethod=method}opsEl('stayCollectPrice').classList.toggle('hidden',voucher);opsEl('stayCollectPrintWrap').classList.toggle('hidden',voucher);const forcedCard=parkingProductionDateReached()&&method==='card';opsEl('stayCollectPrint').disabled=forcedCard;if(forcedCard)opsEl('stayCollectPrint').checked=true;
 const wrapper=opsEl('stayCollectVouchers'),previous=[...wrapper.querySelectorAll('input')].map(x=>x.value);
 wrapper.innerHTML=voucher?Array.from({length:days},(_,i)=>'<div class="field"><label>Bono hotel día '+(i+1)+'</label><input class="stayVoucherNumber" placeholder="'+(method==='hotel_voucher'?'Escanear bono':'Número del bono antiguo')+'" value="'+esc(previous[i]||'')+'"></div>').join(''):'';
 if(voucher){opsEl('stayCollectPrice').textContent='';ctx.quoteReady=true;opsEl('stayCollectConfirm').disabled=false;return}
 try{const quote=await db.rpc('parking_stay_price',{p_vehicle_type_id:ctx.type,p_days:days,p_entry_at:ctx.entry});if(ctx!==window.stayPaymentCurrent||serial!==ctx.quoteSerial)return;if(quote.error)throw quote.error;if(quote.data===null)throw Error('No existe tarifa para esa duración.');opsEl('stayCollectPrice').textContent=money(quote.data);ctx.standardAmount=Number(quote.data);ctx.quoteReady=true;opsEl('stayCollectConfirm').disabled=false}catch(e){if(serial===ctx.quoteSerial)opsEl('parkingOpsMessage').textContent='No se pudo calcular el precio: '+e.message}
}
function stayCollectionInvoiceChanged(){opsEl('stayCollectInvoiceFields').classList.toggle('hidden',!opsEl('stayCollectInvoice').checked)}
function readStayCollectionInvoice(){if(!opsEl('stayCollectInvoice').checked)return null;const name=opsEl('stayInvoiceName').value.trim(),tax_id=opsEl('stayInvoiceTax').value.trim(),address=opsEl('stayInvoiceAddress').value.trim();if(!name||!tax_id||!address)throw Error('Completa nombre, NIF/CIF y domicilio para generar la factura.');return{name,tax_id,address}}
async function confirmCombinedStayPayment(){
 const ctx=window.stayPaymentCurrent;if(!ctx||!ctx.quoteReady)return;
 const button=opsEl('stayCollectConfirm');if(button.disabled)return;button.disabled=true;let saved=false;
 try{
 const days=Number(opsEl('stayCollectDays').value),method=opsEl('stayCollectMethod').value,codes=[...document.querySelectorAll('.stayVoucherNumber')].map(x=>method==='hotel_voucher'?parseHotelVoucherCodes(x.value)[0]:x.value.trim().toUpperCase());
 if(!Number.isInteger(days)||days<1||days>24)throw Error('Introduce una duración válida.');
 if(method.startsWith('hotel_voucher')&&(codes.length!==days||codes.some(x=>!x)||new Set(codes).size!==days))throw Error('Se necesita un número de bono distinto para cada día.');
 const standard=Number(ctx.standardAmount),manual=Number(opsEl('stayCollectManualAmount')?.value),reason=String(opsEl('stayCollectAdjustmentReason')?.value||'').trim();
 if(!method.startsWith('hotel_voucher')&&(!Number.isFinite(standard)||!Number.isFinite(manual)||manual<0||manual>999999))throw Error('Revisa el precio de la estancia.');
 const adjusted=!method.startsWith('hotel_voucher')&&Math.round(manual*100)!==Math.round(standard*100);
 if(adjusted&&reason.length<3)throw Error('Es obligatorio escribir el motivo del cambio de precio (mínimo 3 caracteres).');
 const hotelName=opsEl('stayCollectHotelName').value.trim();if(method==='hotel_voucher_old'&&hotelName.length<2){opsEl('stayCollectHotelName').focus();throw Error('Escribe el nombre del hotel para los bonos antiguos.');}
 const result=await db.rpc('parking_pay_enter_stay_named_hotel_notes',{p_notes:opsEl('stayCollectNotes').value,p_hotel_name:method==='hotel_voucher_old'?hotelName:null,p_reservation_id:ctx.id,p_spot_id:ctx.spot,p_exit_at:ctx.end,p_method:method,p_amount_override:adjusted?manual:null,p_adjustment_reason:adjusted?reason:null,p_codes:codes,p_print_ticket:!method.startsWith('hotel_voucher')&&opsEl('stayCollectPrint').checked,p_invoice_customer:readStayCollectionInvoice()});
 if(result.error)throw result.error;saved=true;
 closeParkingOpsModal();
 const refreshed=refreshAffectedStay(ctx.id,{sessions:true,availability:true}).catch(error=>{
  queueStayRefresh(ctx.id,{sessions:true,availability:true});
  return {error};
 });
 if(result.data.invoice)showParkingInvoicePreview(result.data.invoice);
 if(result.data.receipt)try{await printParkingThermal(buildSimplifiedTicket(result.data.receipt))}catch(e){alert('Entrada guardada; error al imprimir el ticket de cobro: '+e.message)}
 const {error}=await refreshed||{};
 if(error)throw Error('No se pudo actualizar la estancia para imprimir el bono. Usa «Reimprimir bono» cuando aparezca en Total estancias.');
 const res=reservations.find(x=>x.id===ctx.id);
 if(res)try{const ps=insideSessions.find(x=>x.reservation_id===ctx.id),sp=spots.find(x=>x.id===ctx.spot);await printEntryVoucher(null,res,sp?.code||'',ps?.actual_entry_at||new Date().toISOString(),null)}catch(e){alert('Entrada y cobro guardados; error al imprimir el bono: '+e.message)}
 }catch(e){if(saved)alert('Cobro y entrada guardados. No repitas el cobro. '+e.message);else opsEl('parkingOpsMessage').textContent=e.message}finally{button.disabled=false}
}

/* Focus only on navigation; background refreshes never move the cursor. */
function focusParkingEntryField(id){const field=document.getElementById(id);if(!field||field.disabled||!field.getClientRects().length)return;if([...document.querySelectorAll('.modalBack:not(.hidden)')].some(x=>x.getClientRects().length))return;field.focus({preventScroll:true});field.select?.()}
const showParkingAreaBeforeEntryFocus=showArea;
showArea=function(area){const result=showParkingAreaBeforeEntryFocus(area);if(area==='rotation'&&opsEl('rotation').classList.contains('active'))focusParkingEntryField('rotPlate');return result};
const loadParkingStayTabBeforeEntryFocus=loadStayTab;
loadStayTab=function(tab){const result=loadParkingStayTabBeforeEntryFocus(tab);if(tab==='manual'&&opsEl('manual').classList.contains('active'))focusParkingEntryField('mPlate');return result};

// The previous hotel-payment shortcut targeted fields hidden in the unpaid form.
if(typeof handleManualStayEnter==='function')document.removeEventListener('keydown',handleManualStayEnter,true);
function manualStayKeyboardFields(){const ids=['mPlate','mModel','mType','mEntry','mDays','mExit','mNotes','mName','mPhone','mEmail'];return ids.map(id=>document.getElementById(id)).concat(document.querySelector('#manual button[onclick="createManualReservation()"]')).filter(x=>x&&!x.disabled&&!x.readOnly&&!x.closest('details:not([open])')&&x.getClientRects().length)}
function validateManualStayKeyboardField(field){
 const message=opsEl('manualMsg');let error='';
 if(field.id==='mPlate'&&normalizeRotationPlate(field.value).length<3)error='Introduce una matrícula válida.';
 if(field.id==='mModel'&&field.value.trim().length<1)error='Introduce la marca / modelo.';
 if(['mType','mEntry','mDays','mExit'].includes(field.id))field.dispatchEvent(new Event('change',{bubbles:true}));
 if(['mEntry','mDays','mExit'].includes(field.id)){try{readManualStayDates()}catch(e){error=e.message}}
 if(error){message.textContent=error;field.focus();return false}
 if(!field.checkValidity()){field.reportValidity();return false}
 message.textContent='';return true;
}
document.addEventListener('keydown',event=>{
 if(event.key!=='Enter'||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||!event.target?.closest('#manual')||!opsEl('manual').classList.contains('active'))return;
 const fields=manualStayKeyboardFields(),index=fields.indexOf(event.target);if(index<0)return;
 event.preventDefault();event.stopImmediatePropagation();if(event.repeat||manualStayCreateBusy)return;
 if(event.shiftKey){fields[Math.max(0,index-1)]?.focus();return}
 if(!validateManualStayKeyboardField(event.target))return;
 if(event.target.tagName==='BUTTON'){event.target.click();return}
 fields[index+1]?.focus();
},true);

const manualEntryCreateButton=document.querySelector('#manual button[onclick="createManualReservation()"]');
if(manualEntryCreateButton&&!document.getElementById('manualEntryKeyboardHint')){const hint=document.createElement('small');hint.id='manualEntryKeyboardHint';hint.className='muted';hint.style.cssText='display:block;margin-top:6px';hint.textContent='Intro: avanzar al siguiente campo. En Crear estancia, Intro confirma.';manualEntryCreateButton.insertAdjacentElement('afterend',hint)}

/* Production behavior: effective from 1 November 2026 in Málaga. */
function parkingProductionDateReached(){return Date.now()>=Date.parse('2026-10-31T21:00:00Z')}
const readClosingCashbookBeforeProduction=readClosingCashbook;
readClosingCashbook=async function(shift){const report=await readClosingCashbookBeforeProduction(shift),state=report.cash_state||{};if(String(shift?.shift_date||report.date||'')>='2026-11-01'&&state.saved&&Math.round(Number(state.difference)*100)!==0)throw Error('La caja está descuadrada en '+money(state.difference)+'. Corrige y guarda el arqueo antes de cerrar.');return report};
function enforceRotationCardTicket(){const field=opsEl('rotCheckoutPrint');if(!field)return;const forced=parkingProductionDateReached()&&opsEl('rotCheckoutPayment').value==='card'&&Number(opsEl('rotCheckoutTotal').value)>0;field.disabled=forced;if(forced)field.checked=true}
const rotationPaymentBeforeProduction=rotationPaymentChanged;rotationPaymentChanged=function(){rotationPaymentBeforeProduction();enforceRotationCardTicket()};
const rotationCheckoutBeforeProduction=rotationCheckOut;rotationCheckOut=async function(...args){const result=await rotationCheckoutBeforeProduction(...args);enforceRotationCardTicket();return result};
const loadInvoicesBeforeProduction=loadIssuedParkingInvoices;
loadIssuedParkingInvoices=async function(){await loadInvoicesBeforeProduction();issuedParkingInvoices=issuedParkingInvoices.map(i=>({...i,number:i.display_number||i.number}));renderMonthlySubscribers();renderReservations()};
const buildInvoiceBeforeProduction=buildParkingInvoiceHtml;
function subscriberPaymentPrintData(document){
 const c=document.payment_context||{},automatic=!!c.automatic_bank_payment;
 const date=(value,withTime=false)=>{if(!value)return 'No consta';const d=new Date(value);return Number.isNaN(d.getTime())?'No consta':d.toLocaleString('es-ES',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',...(withTime?{hour:'2-digit',minute:'2-digit',second:'2-digit'}:{})});};
 const shift=c.shift_code?'T'+c.shift_code:c.shift_number?'Turno '+c.shift_number:'No consta';
 return {employee:c.employee_name||(automatic?'AUTOMÁTICO · BANCO':'No consta'),shift:automatic&&!c.shift_code&&!c.shift_number?'Sin turno · pago automático':shift+(c.shift_date?' · '+c.shift_date.split('-').reverse().join('/'):''),paid:date(c.paid_at,true)};
}
function addSubscriberPaymentDetails(html,document){
 const page=new DOMParser().parseFromString(html,'text/html'),data=subscriberPaymentPrintData(document),safe=s=>esc(String(s));
 if(document.doc_kind==='monthly_receipt'){
  const customer=page.querySelector('.customer');if(customer){const box=page.createElement('div');box.className='subscriber-payment-details';box.innerHTML='<b>Cobrado por:</b> '+safe(data.employee)+'<br><b>Turno:</b> '+safe(data.shift)+'<br><b>Pago:</b> '+safe(data.paid);box.style.cssText='border-top:1px solid #bbb;margin-top:3mm;padding-top:2mm;font-size:10.5px;line-height:1.35';customer.appendChild(box);}
 }else if(document.entity_type==='subscriber'){
  const sign=page.querySelector('.sign');if(sign){sign.innerHTML='<b>Cobrado por:</b><br>'+safe(data.employee)+'<br>'+safe(data.shift)+'<br><b>Fecha:</b><br>'+safe(data.paid);sign.style.cssText='font-size:9px;line-height:1.2;padding:4px;overflow-wrap:anywhere';}
 }
 return '<!doctype html>'+page.documentElement.outerHTML;
}

function duplicateSubscriberMonthlyReceipt(html){const page=new DOMParser().parseFromString(html,'text/html'),receipt=page.querySelector('main.receipt');if(!receipt)throw Error('No se pudo preparar el recibo de abono.');const copies=page.createElement('div');copies.className='monthly-receipt-copies';receipt.replaceWith(copies);const cut=page.createElement('hr');cut.className='monthly-receipt-cut';cut.setAttribute('aria-hidden','true');copies.append(receipt,cut,receipt.cloneNode(true));const style=page.createElement('style');style.textContent='body{margin:0}.monthly-receipt-copies{display:flex;flex-direction:column;gap:0;padding:5mm 4mm}.monthly-receipt-copies>.receipt{width:100%;max-width:none;min-height:100mm;padding:5mm;margin:0;font-size:14px;break-inside:avoid;page-break-inside:avoid}.monthly-receipt-copies .header h2{font-size:20px}.monthly-receipt-copies .label{font-size:10.5px}.monthly-receipt-copies .receiptTotal{font-size:20px}.monthly-receipt-cut{height:0;width:100%;flex:none;margin:6mm 0;border:0;border-top:1px dashed #555}@media print{.monthly-receipt-copies{break-inside:avoid;page-break-inside:avoid}}';page.head.appendChild(style);return '<!doctype html>'+page.documentElement.outerHTML;}
buildParkingInvoiceHtml=function(invoice,options){if(invoice.doc_kind==='simplified'){const fiscalStay=['rotation','reservation','stay_change','hotel_batch','commerce_sale','subscriber'].includes(invoice.entity_type)&&['OTH','OTD'].includes(invoice.series)&&[invoice.customer_name,invoice.customer_tax_id,invoice.customer_address].every(v=>String(v||'').trim());if(!fiscalStay)return buildSimplifiedTicket(invoice);return buildInvoiceBeforeProduction({...invoice,discount_eur:invoice.discount_eur??0},options);}if(invoice.doc_kind==='monthly_receipt'){const month=new Date(invoice.billing_month+'T12:00:00').toLocaleDateString('es-ES',{month:'long',year:'numeric'});const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibo mensual</title><style>@page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:15px Arial;color:#111}.receipt{border:1px solid #65b4c6;border-radius:12px;padding:20px;max-width:820px;margin:auto}.header,.details{display:flex;justify-content:space-between;gap:20px;align-items:center}.logo{width:155px}h2{font-size:21px}.box{border:1px solid #65b4c6;border-radius:8px;padding:12px 16px}.label{display:block;color:#276777;font-size:11px;letter-spacing:.4px;margin-bottom:7px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}.customer{line-height:1.65;min-width:55%}.amount{font-size:25px;font-weight:bold;white-space:nowrap}.receiptTotals{border-collapse:collapse;white-space:nowrap}.receiptTotals td{padding:5px 0}.receiptTotals td:last-child{text-align:right;padding-left:24px}.receiptTotal{font-weight:bold;font-size:21px}.details{align-items:stretch;margin-top:30px}p{margin:0}</style></head><body><main class="receipt"><div class="header"><h2>RECIBO DE ABONO</h2><p><span class="label">NÚMERO DE ORDEN</span><strong>'+esc(invoice.order_number??'—')+'</strong></p></div><div class="meta"><div class="box"><span class="label">LOCALIDAD DE EXPEDICIÓN</span>Málaga</div><div class="box"><span class="label">MES AL QUE CORRESPONDE</span>'+esc(month)+'</div></div><div class="details"><div class="box customer"><span class="label">DATOS DEL CLIENTE</span><p>'+esc(invoice.customer_name)+'<br>'+esc(invoice.customer_tax_id||'')+'<br>'+esc(invoice.customer_address||'')+'</p></div><div class="box"><table class="receiptTotals"><tr><td>PRECIO</td><td>'+money(invoice.price_eur??invoice.amount_eur)+'</td></tr><tr><td>Dto. P. P.</td><td>'+money(invoice.discount_eur??0)+'</td></tr><tr class="receiptTotal"><td>TOTAL</td><td>'+money(invoice.amount_eur)+'</td></tr></table></div></div></main></body></html>';return duplicateSubscriberMonthlyReceipt(addSubscriberPaymentDetails(html,invoice))}const html=buildInvoiceBeforeProduction({...invoice,number:invoice.display_number||invoice.number},options);return invoice.entity_type==='subscriber'?addSubscriberPaymentDetails(html,invoice):html};
const printInvoiceBeforeProduction=printParkingInvoicePreview;
printParkingInvoicePreview=async function(){if(parkingInvoicePreviewData?.doc_kind==='simplified'){try{await printParkingThermal(buildSimplifiedTicket(parkingInvoicePreviewData))}catch(e){alert('No se pudo imprimir el ticket con los datos del cliente: '+e.message)}return}return printInvoiceBeforeProduction()};
const buildReceiptBeforeCustomer=buildSimplifiedTicket;
buildSimplifiedTicket=function(receipt){let html=buildReceiptBeforeCustomer(receipt);if(receipt.customer_name||receipt.customer_tax_id||receipt.customer_address){const customer='<div class="rule"></div><p><b>CLIENTE</b><br>'+esc(receipt.customer_name||'')+'<br>NIF/CIF: '+esc(receipt.customer_tax_id||'')+'<br>'+esc(receipt.customer_address||'')+'</p>';const height=215+Math.ceil(String(receipt.customer_address||'').length/45)*4;html=html.replace('</body>',customer+'</body>').replace(/@page\{size:80mm \d+(?:\.\d+)?mm/,'@page{size:80mm '+height+'mm').replace('<body','<body data-parking-fiscal-enriched="true"')}return html};
const thermalConfigBeforeFiscal=parkingThermalPrintConfig;
parkingThermalPrintConfig=function(html){const cfg=thermalConfigBeforeFiscal(html);if(html.includes('data-parking-fiscal-enriched')){const h=Number(html.match(/@page\{size:80mm ([\d.]+)mm/)?.[1]);if(h)cfg.size={width:80,height:h}}return cfg};
const htmlDataBeforeFiscal=parkingHtmlPrintData;
parkingHtmlPrintData=function(kind,html){const data=htmlDataBeforeFiscal(kind,html);if(kind==='ticket'&&html.includes('data-parking-fiscal-enriched')){data.options={pageWidth:80,pageHeight:parkingThermalPrintConfig(html).size.height}}return data};
async function viewSubscriberMonthlyReceipt(id){try{const r=await db.rpc('parking_get_monthly_receipt',{p_subscriber_id:id,p_month:billingMonth()+'-01'});if(r.error)throw r.error;showParkingInvoicePreview({...r.data,number:'RECIBO MENSUAL',doc_kind:'monthly_receipt'})}catch(e){alert(e.message)}}
const issueInvoiceBeforeMonthlyReceipt=issueParkingInvoice;
issueParkingInvoice=async function(type,id,month){if(type==='subscriber'&&monthlySubscribers.find(x=>x.id===id)?.receipt_only)return viewSubscriberMonthlyReceipt(id);return issueInvoiceBeforeMonthlyReceipt(type,id,month)};
const openSubscriberBeforeReceiptMode=openSubscriberEdit;
openSubscriberEdit=function(id){openSubscriberBeforeReceiptMode(id);if(currentProfile?.role!=='admin')return;let row=opsEl('subscriberReceiptOnlySetting');if(!row){row=document.createElement('div');row.id='subscriberReceiptOnlySetting';row.className='field';row.style.marginTop='12px';row.innerHTML='<label><input type="checkbox" id="editSubReceiptOnly" style="width:auto"> Solo recibo mensual, sin factura ni IVA</label><small>Conserva el importe mensual acordado. Solo para los abonados expresamente identificados.</small>';opsEl('editSubNotes').parentElement.appendChild(row)}opsEl('editSubReceiptOnly').checked=!!monthlySubscribers.find(x=>x.id===id)?.receipt_only};
const saveSubscriberBeforeReceiptMode=saveSubscriberEdit;
saveSubscriberEdit=async function(){const id=opsEl('editSubId').value,flag=currentProfile?.role==='admin'?opsEl('editSubReceiptOnly')?.checked:null,previous=!!monthlySubscribers.find(x=>x.id===id)?.receipt_only;await saveSubscriberBeforeReceiptMode();if(flag!==null&&flag!==undefined&&flag!==previous&&opsEl('subscriberEditModal').classList.contains('hidden')){const r=await db.rpc('parking_set_monthly_receipt_only',{p_subscriber_id:id,p_receipt_only:flag});if(r.error){alert('Ficha guardada, pero no se cambió el régimen documental: '+r.error.message);return}await loadMonthlySubscribers();closeSubscriberProfile()}};
const paySubscribersBeforeReceipts=paySubscriberIds;
paySubscriberIds=async function(ids,method){return paySubscribersBeforeReceipts(ids,method)};
const renderSubscribersBeforeReceiptLabels=renderMonthlySubscribers;
renderMonthlySubscribers=function(){renderSubscribersBeforeReceiptLabels();for(const check of document.querySelectorAll('.subscriberCheck')){if(!monthlySubscribers.find(s=>s.id===check.value)?.receipt_only)continue;for(const button of check.closest('tr')?.querySelectorAll('button')||[]){if(/factura/i.test(button.textContent)){button.textContent='Ver recibo mensual';button.onclick=()=>viewSubscriberMonthlyReceipt(check.value)}}}};
const invoiceBatchBeforeReceiptOnly=invoiceSelectedSubscribers;
invoiceSelectedSubscribers=async function(){const selected=[...selectedSubscribers],receipts=selected.filter(id=>monthlySubscribers.find(s=>s.id===id)?.receipt_only),normal=selected.filter(id=>!receipts.includes(id));selectedSubscribers.clear();normal.forEach(id=>selectedSubscribers.add(id));try{if(normal.length)await invoiceBatchBeforeReceiptOnly();for(const id of receipts)await viewSubscriberMonthlyReceipt(id)}finally{selectedSubscribers.clear();selected.forEach(id=>selectedSubscribers.add(id))}};
/* Ask for the first production cash balance before opening the shift. */
function askParkingInitialCashBalance(){return new Promise(resolve=>{const dialog=document.createElement('dialog');dialog.id='parkingInitialCashDialog';dialog.setAttribute('aria-labelledby','parkingInitialCashTitle');dialog.style.cssText='border:0;border-radius:16px;padding:24px;width:min(520px,92vw);box-shadow:0 12px 60px #0005';dialog.innerHTML='<form><h2 id="parkingInitialCashTitle">Saldo inicial · Turno 1 del 1/11/2026</h2><p>Este turno comienza el 31/10 a las 22:00. Introduce el dinero con el que se inicia la caja.</p><div class="field"><label for="parkingInitialCashAmount">Saldo de caja a la entrada (€)</label><input id="parkingInitialCashAmount" inputmode="decimal" autocomplete="off" required autofocus></div><p id="parkingInitialCashError" role="alert"></p><div style="display:flex;gap:12px;margin-top:18px"><button type="submit" class="btn green">Guardar saldo e iniciar turno</button><button type="button" class="btn" id="parkingInitialCashCancel">Cancelar</button></div></form>';document.body.append(dialog);let finished=false;const finish=value=>{if(finished)return;finished=true;dialog.close();dialog.remove();resolve(value)};dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null)});dialog.querySelector('#parkingInitialCashCancel').onclick=()=>finish(null);dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const amount=normalCashAmount(dialog.querySelector('input').value);if(amount===null){dialog.querySelector('#parkingInitialCashError').textContent='Introduce un importe válido con un máximo de dos decimales.';dialog.querySelector('input').focus();return}finish(amount)};dialog.showModal();dialog.querySelector('input').focus()})}
const parkingRpcBeforeOpening=db.rpc.bind(db);
let parkingShiftOpeningRequest=null;
db.rpc=function(name,args,options){if(name!=='open_staff_shift')return parkingRpcBeforeOpening(name,args,options);if(parkingShiftOpeningRequest)return parkingShiftOpeningRequest;parkingShiftOpeningRequest=(async()=>{const requirement=await parkingRpcBeforeOpening('parking_shift_opening_requirement');if(requirement.error)return requirement;let balance=null;if(requirement.data?.required){balance=await askParkingInitialCashBalance();if(balance===null)return{data:null,error:{message:'Apertura cancelada. El turno no se ha iniciado.'}}}return parkingRpcBeforeOpening('parking_start_staff_shift',{p_opening_balance:balance})})().finally(()=>{parkingShiftOpeningRequest=null});return parkingShiftOpeningRequest};

/* Print the document for the payment just recorded, without a second charge. */
const subscriberPaymentPrintJobs=new Map();
function buildSubscriberPaymentPrintHtml(document){return buildParkingInvoiceHtml(document)}
function renderSubscriberPaymentPrintJobs(){let box=opsEl('subscriberPaymentPrintJobs');if(!box){box=document.createElement('div');box.id='subscriberPaymentPrintJobs';box.setAttribute('role','status');opsEl('subscribersBody')?.before(box)}const pending=[...subscriberPaymentPrintJobs.values()].filter(job=>job.state!=='done');box.hidden=!pending.length;box.innerHTML=pending.map(job=>'<div class="msg"><b>'+esc(job.name)+'</b> · Pago registrado. '+(job.state==='printing'?'Preparando impresión…':esc(job.error||'Documento pendiente de impresión.')+' <button class="mini" onclick="retrySubscriberPaymentPrint(\''+esc(job.id)+'\')">Reintentar impresión sin volver a cobrar</button>')+'</div>').join('')}
async function retrySubscriberPaymentPrint(id){const job=subscriberPaymentPrintJobs.get(id);if(!job||job.state==='printing')return;job.state='printing';renderSubscriberPaymentPrintJobs();try{const r=await db.rpc('parking_monthly_payment_document',{p_payment_id:id});if(r.error)throw r.error;await sendParkingPrint('invoice',buildSubscriberPaymentPrintHtml(r.data));job.state='done'}catch(e){job.state='error';job.error='No se pudo imprimir: '+e.message}finally{renderSubscriberPaymentPrintJobs()}}
const subscriberRpcBeforeAutoPrint=db.rpc.bind(db);
db.rpc=function(name,args,options){if(name!=='mark_monthly_subscription_paid')return subscriberRpcBeforeAutoPrint(name,args,options);const alreadyPaid=!!subscriberPayment(args.p_subscriber_id)||!!monthlySubscribers.find(s=>s.id===args.p_subscriber_id)?.monthly_charge?.paid;return(async()=>{const r=await subscriberRpcBeforeAutoPrint(name,args,options);const p=r.data;if(!r.error&&p?.id&&!alreadyPaid&&!p.pricing_snapshot?.training&&['cash','card'].includes(p.payment_method)&&!subscriberPaymentPrintJobs.has(p.id)){subscriberPaymentPrintJobs.set(p.id,{id:p.id,name:monthlySubscribers.find(s=>s.id===p.subscriber_id)?.customer_name||'Abonado',state:'pending'});await retrySubscriberPaymentPrint(p.id)}return r})()};
const renderSubscribersBeforeAutoPrint=renderMonthlySubscribers;
renderMonthlySubscribers=function(){renderSubscribersBeforeAutoPrint();const bulk=opsEl('bulkInvoiceBtn');if(bulk){bulk.hidden=true;bulk.classList.add('hidden')}for(const b of document.querySelectorAll('#subscribersBody button[onclick*="subscriberInvoicePending("]'))b.remove();renderSubscriberPaymentPrintJobs()};

/* Zero-fee subscriptions are editable records, never collection rows. */
function subscriberHasZeroCharge(s){if(s?.monthly_charge?.not_started)return false;const raw=s?.monthly_charge?.total_eur??s?.total_eur;return raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(raw))&&Math.round(Number(raw)*100)===0}
const renderSubscribersBeforeZeroCharge=renderMonthlySubscribers;
renderMonthlySubscribers=function(){if(subscriberListMode==='starts')return renderSubscribersBeforeZeroCharge();const all=monthlySubscribers,zeroIds=new Set(all.filter(subscriberHasZeroCharge).map(s=>s.id));for(const id of zeroIds)selectedSubscribers.delete(id);monthlySubscribers=all.filter(s=>!zeroIds.has(s.id));try{renderSubscribersBeforeZeroCharge()}finally{monthlySubscribers=all}if(!['admin','manager'].includes(currentProfile?.role))return;const q=(opsEl('subscriberSearch')?.value||'').trim().toLowerCase(),inactive=false;const profiles=all.filter(s=>zeroIds.has(s.id)&&subscriberMatchesListMode(s)&&(!q||[s.customer_name,s.tax_id,s.plate,...subscriberExtraPlatesFor(s.id),s.vehicle,s.phone,s.address,s.email,s.parking_space_label].some(v=>String(v||'').toLowerCase().includes(q))));opsEl('subscriberCount').textContent=all.filter(subscriberMatchesListMode).length+' abonados';if(!profiles.length)return;const section=document.createElement('details');section.id='zeroChargeSubscriberProfiles';section.open=!!q;const summary=document.createElement('summary');summary.textContent='Fichas de abonados sin cuota ('+profiles.length+') · Solo consulta y edición';summary.style.cssText='font-weight:800;cursor:pointer;padding:18px 0';section.append(summary);const list=document.createElement('div');list.className='tableWrap';list.innerHTML='<table class="tbl"><thead><tr><th>Abonado</th><th>Matrícula / plaza</th><th>Cuota</th><th>Ficha</th></tr></thead><tbody>'+profiles.map(s=>'<tr><td>'+esc(s.customer_name)+'</td><td>'+esc(s.plate||'')+'<br><small>'+esc(s.parking_space_label||'')+'</small></td><td>Sin cuota · '+money(0)+'</td><td><button class="mini" data-free-profile="'+esc(s.id)+'">Ver ficha</button> <button class="mini blue" data-free-edit="'+esc(s.id)+'">Editar ficha</button></td></tr>').join('')+'</tbody></table>';for(const b of list.querySelectorAll('[data-free-profile]'))b.onclick=()=>openSubscriberProfile(b.dataset.freeProfile);for(const b of list.querySelectorAll('[data-free-edit]'))b.onclick=()=>openSubscriberEdit(b.dataset.freeEdit);section.append(list);opsEl('subscribersBody').append(section)};
const paySubscribersBeforeZeroCharge=paySubscriberIds;
paySubscriberIds=async function(ids,method){const billable=ids.filter(id=>!subscriberHasZeroCharge(monthlySubscribers.find(s=>s.id===id)));if(!billable.length)return alert('Los abonados sin cuota no tienen recibo que cobrar. Su ficha está disponible para consulta y edición.');return paySubscribersBeforeZeroCharge(billable,method)};
const rpcBeforeZeroCharge=db.rpc.bind(db);
db.rpc=function(name,args,options){if(name==='mark_monthly_subscription_paid'&&subscriberHasZeroCharge(monthlySubscribers.find(s=>s.id===args.p_subscriber_id)))return Promise.resolve({data:null,error:{message:'Este abonado tiene cuota de 0 €. No hay recibo que cobrar.'}});return rpcBeforeZeroCharge(name,args,options)};
function canCancelPendingParkingStay(reservation){
 if(!reservation || reservation.last_movement_at)return false;
 if(reservation.source==='web' && reservation.payment_status==='paid')return false;
 return ['pending_payment','confirmed'].includes(reservation.status);
}
const reservationTableBeforeCancel=reservationTable;
reservationTable=function(rows,actions=false){
 const html=reservationTableBeforeCancel(rows,actions);
 if(!actions)return html;
 const template=document.createElement('template');
 template.innerHTML=html;
 const rendered=template.content.querySelectorAll('tbody tr');
 rows.forEach((reservation,index)=>{
  if(!canCancelPendingParkingStay(reservation))return;
  const button=document.createElement('button');
  button.type='button';
  button.className='mini red';
  button.textContent='Anular estancia';
  button.dataset.cancelStay=reservation.id;
  button.setAttribute('onclick',"cancelPendingParkingStay('"+reservation.id+"')");
  rendered[index]?.querySelector('.actions')?.append(button);
 });
 return template.innerHTML;
};
const cancellingPendingStays=new Set();
async function cancelPendingParkingStay(id){
 if(cancellingPendingStays.has(id))return;
 const reservation=reservations.find(row=>row.id===id);
 if(!canCancelPendingParkingStay(reservation))return;
 const paymentWarning=reservation.payment_status==='paid'
  ? ' Ya está pagada: se conservarán el cobro y la factura. Esta acción no realiza ninguna devolución.'
  : '';
 if(!confirm('¿Anular la reserva '+(reservation.control_reference||reservation.reference)+' · '+(reservation.plate||'sin matrícula')+'? Se retirará del listado de reservas.'+paymentWarning))return;
 cancellingPendingStays.add(id);
 const buttons=[...document.querySelectorAll('[data-cancel-stay]')].filter(button=>button.dataset.cancelStay===id);
 buttons.forEach(button=>button.disabled=true);
 try{
  const result=await db.rpc('parking_cancel_pending_stay',{p_reservation_id:id});
  if(result.error)throw result.error;
  await refreshAll();
 }catch(error){
  alert('No se pudo anular la estancia: '+error.message);
 }finally{
  cancellingPendingStays.delete(id);
  buttons.forEach(button=>button.disabled=false);
 }
}

/* Route keyboard-wedge voucher scans without submitting the payment. */
let stayVoucherScan=null;
window.addEventListener('keydown',event=>{
 const method=opsEl('stayCollectMethod')?.value,fields=[...document.querySelectorAll('.stayVoucherNumber')],modal=opsEl('parkingOpsModal');
 if(!method?.startsWith('hotel_voucher')||!fields.length||modal?.classList.contains('hidden')){stayVoucherScan=null;return;}
 if(event.key==='Shift')return;
 if(event.isComposing||event.ctrlKey||event.altKey||event.metaKey){stayVoucherScan=null;return;}
 const now=performance.now();
 if(event.key==='Enter'||event.key==='Tab'){
  const scan=stayVoucherScan;stayVoucherScan=null;
  const valid=scan&&scan.text.length>=3&&now-scan.last<100&&scan.last-scan.started<=Math.max(120,scan.text.length*45)&&/^[A-Z0-9][A-Z0-9-]*$/i.test(normalizeHotelVoucherScan(scan.text));
  if(!valid){if(fields.includes(event.target)&&event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();fields[fields.indexOf(event.target)+1]?.focus();}return;}
  event.preventDefault();event.stopImmediatePropagation();
  const target=scan.target;
  if(target&&typeof target.value==='string'&&scan.start!==null){const expected=scan.before.slice(0,scan.start)+scan.text+scan.before.slice(scan.end);if(target.value.toUpperCase()===expected.toUpperCase())target.value=scan.before;}
  const field=fields.includes(target)?target:fields.find(f=>!f.value.trim());
  if(!field)return;
  field.value=normalizeHotelVoucherScan(scan.text);field.dispatchEvent(new Event('input',{bubbles:true}));
  (fields[fields.indexOf(field)+1]||field).focus();return;
 }
 if(event.key.length!==1){stayVoucherScan=null;return;}
 const target=event.target;
 if(!stayVoucherScan||now-stayVoucherScan.last>80||stayVoucherScan.target!==target)stayVoucherScan={text:'',target,before:typeof target.value==='string'?target.value:'',start:target.selectionStart??null,end:target.selectionEnd??null,started:now,last:now};
 stayVoucherScan.text+=event.key;stayVoucherScan.last=now;
},true);

/* Display editable price in combined stay collection; enforcement remains in Supabase. */
(function(){
 const originalOpen=openStayCollection,originalUpdate=updateCombinedStayPayment;
 openStayCollection=function(id){
  const result=originalOpen(id);
  const price=opsEl('stayCollectPrice');
  if(price&&!opsEl('stayCollectManualAmount')){
   const fields=document.createElement('div');fields.id='stayCollectPriceAdjustment';
   fields.innerHTML='<div class="field"><label for="stayCollectManualAmount">Precio de la estancia (€) · editable</label><input id="stayCollectManualAmount" type="number" min="0" max="999999" step="0.01" placeholder="Importe a cobrar"></div><div class="field"><label for="stayCollectAdjustmentReason">Motivo del cambio de precio (obligatorio si se modifica)</label><textarea id="stayCollectAdjustmentReason" rows="2" maxlength="500" placeholder="Indica por qué se modifica la tarifa"></textarea></div>';
   price.insertAdjacentElement('afterend',fields);
  }
  return result;
 };
 updateCombinedStayPayment=async function(fromDays=false){
  const ctx=window.stayPaymentCurrent;if(!ctx)return;
  const method=opsEl('stayCollectMethod')?.value||'';
  const key=[ctx.entry,ctx.type,opsEl('stayCollectDays')?.value].join('|');
  const changed=ctx._priceQuoteKey!==key;ctx._priceQuoteKey=key;
  const previous=opsEl('stayCollectManualAmount')?.value;
  const result=await originalUpdate(fromDays);
  if(ctx!==window.stayPaymentCurrent)return result;
  const field=opsEl('stayCollectManualAmount');
  const voucher=method.startsWith('hotel_voucher'),wrap=opsEl('stayCollectPriceAdjustment');
  if(wrap)wrap.classList.toggle('hidden',voucher);
  if(!voucher&&ctx.quoteReady&&field&&Number.isFinite(ctx.standardAmount)){
   if(changed||!previous||ctx._priceEdited!==true){
    field.value=ctx.standardAmount.toFixed(2);
    ctx._priceEdited=false;
   }
   if(!field.dataset.adjustmentListener){
    field.addEventListener('input',()=>{ctx._priceEdited=true});
    field.dataset.adjustmentListener='true';
   }
  }
  return result;
 };
})();

/* Keep reservation entry confirmation visible independently of the form scroll. */
function compactStayCollectionDialog(){
 const confirm=opsEl('stayCollectConfirm'),modal=opsEl('parkingOpsModal');
 if(!confirm||!modal)return;
 const card=confirm.closest('.modalCard'),body=confirm.closest('.modalBody'),actions=confirm.closest('.actions');
 if(!card||!body||!actions)return;
 if(!opsEl('stayCollectionCompactStyle')){
  const style=document.createElement('style');style.id='stayCollectionCompactStyle';
  style.textContent='.stayCollectionCard{width:calc(100vw - 28px)!important;max-width:900px!important;max-height:94vh!important;display:flex!important;flex-direction:column;overflow:hidden!important}.stayCollectionCard>.modalHead{flex-shrink:0;padding:12px 18px}.stayCollectionCard>.modalBody{overflow:auto;min-height:0;padding:12px 18px}.stayCollectionCard .field{margin-bottom:7px;gap:3px}.stayCollectionCard input,.stayCollectionCard select{padding:7px 10px;min-height:36px}.stayCollectionCard textarea{padding:7px 10px;min-height:48px;height:48px}.stayCollectionCard #stayCollectVouchers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}.stayCollectionCard .stayCollectionFooter{padding:9px 18px;border-top:1px solid #ddd;background:white;flex-shrink:0}.stayCollectionCard .stayCollectionFooter .actions{margin-top:0!important}.stayCollectionCard #parkingOpsMessage:empty{display:none}.stayCollectionCard details{margin:8px 0}.stayCollectionCard summary{cursor:pointer;font-weight:700}@media(max-width:540px){.stayCollectionCard #stayCollectVouchers{grid-template-columns:1fr}}';
  document.head.appendChild(style);
 }
 card.classList.add('stayCollectionCard');
 const notes=opsEl('stayCollectNotes')?.closest('.field');
 if(notes&&!notes.closest('details')){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Notas de la estancia'+(opsEl('stayCollectNotes').value.trim()?' · con anotaciones':' (opcional)');notes.before(details);details.append(summary,notes);}
 const footer=document.createElement('div');footer.className='stayCollectionFooter';
 footer.append(actions);
 const message=opsEl('parkingOpsMessage');if(message)footer.append(message);
 card.append(footer);
}
const openStayCollectionBeforeCompactDialog=openStayCollection;
openStayCollection=function(...args){const result=openStayCollectionBeforeCompactDialog.apply(this,args);compactStayCollectionDialog();return result;};
