/* Reservation edits never collect money; paid stays use the amendment workflow. */
let pendingStayEditState=null;
function pendingStayPeriod(){
 const state=pendingStayEditState,original=state.reservation,input=opsEl('pendingStayEntry').value;
 const fixed=input!==stayEditMadridInput(original.entry_at);
 const entry=fixed?stayEditMadridDate(input,'entrada').getTime():Date.parse(original.entry_at);
 const originalExit=Date.parse(original.exit_at),originalDays=Number(original.duration_days);
 if(!Number.isFinite(entry))throw Error('Indica una fecha y hora de entrada válidas.');
 const entryAt=fixed?new Date(entry).toISOString():original.entry_at;
 if(state.explicitExit){
  const value=opsEl('pendingStayEnd').value;
  const requested=value===stayEditMadridInput(original.exit_at)?new Date(originalExit):stayEditMadridDate(value,'salida');
  if(requested.getTime()<=entry)throw Error('La salida debe ser posterior a la entrada.');
  if(requested.getTime()===originalExit){
   const days=fixed?Math.max(originalDays,Math.ceil((originalExit-entry)/86400000)):originalDays;
   if(days>24)throw Error('Indica una estancia de entre 1 y 24 días.');
   return {entry_at:entryAt,duration_days:days,keep_exit_at:fixed};
  }
  const days=Math.ceil((requested.getTime()-entry)/86400000);
  if(days<1||days>24)throw Error('Indica una estancia de entre 1 y 24 días.');
  return {entry_at:entryAt,duration_days:days,keep_exit_at:false,requested_exit_at:requested.toISOString()};
 }
 const required=Math.ceil((originalExit-entry)/86400000);
 const days=fixed?Math.max(originalDays,required):Number(opsEl('pendingStayDays').value);
 if(!Number.isInteger(days)||days<1||days>24)throw Error('Indica fecha de entrada y entre 1 y 24 días.');
 if(fixed&&required<1)throw Error('La entrada debe ser anterior a la salida prevista.');
 return {entry_at:entryAt,duration_days:days,keep_exit_at:fixed};
}
function pendingStayExitChanged(){
 if(!pendingStayEditState)return;
 pendingStayEditState.explicitExit=true;
 return quotePendingStayEdit();
}
function pendingStayDaysChanged(){
 if(!pendingStayEditState)return;
 pendingStayEditState.explicitExit=false;
 return quotePendingStayEdit();
}
function compactPendingStayModal(){const modal=opsEl('parkingOpsModal');if(!modal)return;const card=modal.querySelector('.modalCard'),body=modal.querySelector('.modalBody'),actions=body?.querySelector('.actions');if(!card||!body||!actions)return;card.style.cssText='max-width:860px;max-height:94vh;display:flex;flex-direction:column;overflow:hidden';body.style.cssText='overflow:auto;min-height:0;padding:12px 20px';const footer=document.createElement('div');footer.style.cssText='padding:8px 20px;background:white;border-top:1px solid #ddd;flex-shrink:0';actions.style.marginTop='0';footer.append(actions,opsEl('parkingOpsMessage'));card.append(footer);for(const el of body.querySelectorAll('.field'))el.style.marginBottom='6px';for(const el of body.querySelectorAll('input,select,textarea'))el.style.padding='8px';}

editVehicleData=async function(id){
 const r=reservations.find(x=>x.id===id);if(!r)return;
 if(r.payment_status==='paid'||r.last_movement_at)return modifyReservation(id);
 const state={reservation:{...r},busy:false,ready:true,serial:0,explicitExit:false};pendingStayEditState=state;
 const types=[...vehicleTypes];if(!types.some(t=>t.id===r.vehicle_type_id))types.unshift({id:r.vehicle_type_id,name:r.vehicle_types?.name||r.vehicle_type_name||'Tarifa actual'});
 const field=(id,label,value,type='text')=>'<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+type+'" value="'+esc(value||'')+'"></div>';
 opsModal('Editar estancia · '+stayControlNumber(r),'<div class="grid3"><div class="field"><label for="pendingStayEntry">Fecha y hora de entrada</label><input id="pendingStayEntry" type="datetime-local" value="'+stayEditMadridInput(r.entry_at)+'" onchange="quotePendingStayEdit()"></div><div class="field"><label for="pendingStayDays">Días</label><input id="pendingStayDays" type="number" min="1" max="24" step="1" value="'+Number(r.duration_days)+'" oninput="pendingStayDaysChanged()"></div><div class="field"><label for="pendingStayEnd">Fecha y hora de salida</label><input id="pendingStayEnd" type="datetime-local" value="'+stayEditMadridInput(r.exit_at)+'" onchange="pendingStayExitChanged()"></div></div><div class="grid2">'+field('pendingStayPlate','Matrícula',r.plate)+field('pendingStayModel','Marca / modelo',r.vehicle_make_model)+'</div><div class="field"><label for="pendingStayType">Tarifa / categoría del vehículo</label><select id="pendingStayType" onchange="quotePendingStayEdit()">'+types.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===r.vehicle_type_id?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select><small id="pendingStayTariffPrice">Precio de la estancia: '+money(r.amount_eur)+'</small></div><p class="muted">Se guardan los datos sin cobrar ni imprimir. Si la nueva categoría no cabe en la plaza asignada, se elegirá otra al dar entrada.</p>'+'<details><summary>Datos del cliente (opcional)</summary>'+field('pendingStayName','Cliente',r.customer_name)+'<div class="grid2">'+field('pendingStayPhone','Teléfono',r.customer_phone,'tel')+field('pendingStayEmail','Email',r.customer_email,'email')+'</div><div class="field"><label for="pendingStayNotes">Observaciones</label><textarea id="pendingStayNotes">'+esc(r.notes||'')+'</textarea></div></details>','<button class="btn light" type="button" onclick="closeParkingOpsModal()">Cancelar</button><button class="btn green" type="button" id="pendingStaySave" onclick="savePendingStayEdit()">Guardar estancia</button>');compactPendingStayModal();
};
async function quotePendingStayEdit(){
 const state=pendingStayEditState;if(!state)return;const serial=++state.serial,type=opsEl('pendingStayType').value;state.ready=false;opsEl('pendingStaySave').disabled=true;
 try{
  const daysInput=opsEl('pendingStayDays'),r=state.reservation;
  const fixed=opsEl('pendingStayEntry').value!==stayEditMadridInput(r.entry_at);
  daysInput.disabled=fixed;
  if(!state.explicitExit&&!fixed&&state.fixed)daysInput.value=r.duration_days;
  state.fixed=fixed;
  const period=pendingStayPeriod();
  if(fixed||state.explicitExit)daysInput.value=period.duration_days;
  const exit=period.requested_exit_at||(fixed||period.duration_days===Number(r.duration_days)?r.exit_at:new Date(Date.parse(period.entry_at)+period.duration_days*86400000).toISOString());
  opsEl('pendingStayEnd').value=stayEditMadridInput(exit);
  let price=state.reservation.amount_eur;
  if(type!==state.reservation.vehicle_type_id||period.duration_days!==Number(state.reservation.duration_days)){const result=state.reservation.source==='web'?await db.rpc('parking_stay_category_quote',{p_reservation_id:state.reservation.id,p_days:period.duration_days,p_vehicle_type_id:type}):await db.rpc('parking_stay_price',{p_vehicle_type_id:type,p_days:period.duration_days,p_entry_at:period.entry_at});if(result.error)throw result.error;if(result.data===null)throw Error('No hay tarifa para esta categoría y duración.');price=result.data;}
  if(pendingStayEditState!==state||state.serial!==serial||!opsEl('pendingStaySave'))return;
  state.ready=true;opsEl('pendingStayTariffPrice').textContent='Precio de la estancia: '+money(price);opsEl('pendingStaySave').disabled=state.busy;opsEl('parkingOpsMessage').textContent='';
 }catch(e){if(pendingStayEditState===state&&state.serial===serial&&opsEl('parkingOpsMessage'))opsEl('parkingOpsMessage').textContent=e.message;}
}
async function savePendingStayEdit(){
 const state=pendingStayEditState;if(!state||state.busy||!state.ready)return;
 const data={plate:opsEl('pendingStayPlate').value.trim(),model:opsEl('pendingStayModel').value.trim(),vehicle_type_id:opsEl('pendingStayType').value,name:opsEl('pendingStayName').value,phone:opsEl('pendingStayPhone').value,email:opsEl('pendingStayEmail').value,notes:opsEl('pendingStayNotes').value,expected_updated_at:state.reservation.updated_at};
 if(data.plate.length<3||data.model.length<1){opsEl('parkingOpsMessage').textContent='Completa matrícula y marca/modelo.';return;}
 try{Object.assign(data,pendingStayPeriod())}catch(e){opsEl('parkingOpsMessage').textContent=e.message;return;}
 state.busy=true;const button=opsEl('pendingStaySave');button.disabled=true;button.textContent='Guardando…';
 try{const result=await db.rpc(data.requested_exit_at?'parking_edit_pending_stay_with_exit':'parking_edit_pending_stay',{p_reservation_id:state.reservation.id,p_data:data});if(result.error)throw result.error;closeParkingOpsModal();queueStayRefresh(state.reservation.id,{availability:true});}
 catch(e){if(opsEl('parkingOpsMessage'))opsEl('parkingOpsMessage').textContent='No se pudieron guardar los datos: '+e.message;}
 finally{state.busy=false;if(button.isConnected){button.disabled=!state.ready;button.textContent='Guardar estancia';}}
}

function refreshStayCountdowns(){for(const el of document.querySelectorAll('[data-stay-countdown]'))el.textContent=stayRemainingText(el.dataset.stayCountdown);}
setInterval(refreshStayCountdowns,1000);
document.addEventListener('visibilitychange',refreshStayCountdowns);
