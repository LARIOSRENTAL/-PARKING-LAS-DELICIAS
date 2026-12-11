/* Early exits remain temporary; an overdue departure ends the stay and opens excess collection. */
function compareParkingStayEnd(endA,endB,tieA='',tieB=''){const timestamp=value=>{const n=value?new Date(value).getTime():NaN;return Number.isFinite(n)?n:Infinity},a=timestamp(endA),b=timestamp(endB);return (a<b?-1:a>b?1:0)||String(tieA).localeCompare(String(tieB),'es',{numeric:true})}
function isOpenParkingStay(r){return !!r&&!!r.last_movement_at&&!r.rotation_pending&&!r.finished_at&&['confirmed','checked_in'].includes(r.status)&&(!!r.assigned_spot_id||new Date(r.exit_at)>new Date())}
reservedOutsideSpotIds=function(){return new Set(reservations.filter(r=>isOpenParkingStay(r)&&r.vehicle_presence==='FUERA'&&r.assigned_spot_id).map(r=>r.assigned_spot_id))};
loadOutside=async function(){outsideSessions=reservations.filter(r=>isOpenParkingStay(r)&&r.vehicle_presence==='FUERA').sort((a,b)=>compareParkingStayEnd(a.exit_at,b.exit_at,a.reference,b.reference));renderOutside()};
activeTotalStayRows=function(reservationRows=reservations,sessionRows=insideSessions){const rows=new Map();for(const r of reservationRows){if(!isOpenParkingStay(r)||!['DENTRO','FUERA'].includes(r.vehicle_presence))continue;const spot=spots.find(s=>s.id===r.assigned_spot_id);rows.set(r.id,{reservationId:r.id,reference:stayControlNumber(r),notes:r.notes||'',vehicleType:r.vehicle_types?.code||r.vehicle_type_code||'',spot:spot?.code||'SIN PLAZA',plate:r.plate||'—',vehicle:r.vehicle_make_model||r.vehicle_types?.name||'',customer:r.customer_name||'—',phone:r.customer_phone||'',start:r.entry_at,end:r.exit_at,presence:r.vehicle_presence})}for(const s of sessionRows){if(s.billing_mode!=='reservation'||rows.has(s.reservation_id))continue;const r=reservationRows.find(r=>r.id===s.reservation_id);if(r&&(r.rotation_pending||r.finished_at||['completed','expired','cancelled'].includes(r.status)))continue;rows.set(s.reservation_id||s.id,{reservationId:s.reservation_id,reference:r?stayControlNumber(r):'—',notes:r?.notes||'',vehicleType:r?.vehicle_types?.code||r?.vehicle_type_code||s.vehicle_types?.code||'',spot:s.parking_spots?.code||spots.find(x=>x.id===s.spot_id)?.code||'—',plate:s.plate||'—',vehicle:s.vehicle_make_model||'',customer:s.customer_name||'—',phone:s.customer_phone||'',start:s.actual_entry_at||s.planned_entry_at,end:s.planned_exit_at,presence:'DENTRO'})}return [...rows.values()].sort((a,b)=>compareParkingStayEnd(a.end,b.end,a.spot,b.spot))};
function addFinishStayButton(container,id){if(!container||!id)return;const button=document.createElement('button');button.type='button';button.className='mini red';button.textContent='Finalizar estancia';button.dataset.finishStay=id;button.disabled=finishingParkingStays.has(id);button.onclick=()=>finishParkingStay(id);container.appendChild(button)}
const renderInsideBeforeManualFinish=renderInside;
renderInside=function(){insideSessions.sort((a,b)=>compareParkingStayEnd(a.planned_exit_at,b.planned_exit_at,a.parking_spots?.code,b.parking_spots?.code));renderInsideBeforeManualFinish();for(const s of insideSessions){const r=reservations.find(r=>r.id===s.reservation_id);if(!r||r.rotation_pending||!['confirmed','checked_in'].includes(r.status))continue;const out=opsEl('out-'+s.id);if(out)out.title=new Date(r.exit_at)<new Date()?'Finalizar estancia y cobrar el exceso pendiente en Rotación':'Salida temporal: conserva la estancia y su plaza hasta finalizarla';addFinishStayButton(out?.parentElement,s.reservation_id)}};
const renderOutsideBeforeManualFinish=renderOutside;
renderOutside=function(){outsideSessions.sort((a,b)=>compareParkingStayEnd(a.exit_at,b.exit_at,a.reference,b.reference));renderOutsideBeforeManualFinish();const rows=opsEl('outsideBody')?.querySelectorAll('tbody tr')||[];outsideSessions.forEach((r,i)=>addFinishStayButton(rows[i]?.querySelector('.actions'),r.id))};
checkOut=async function(sessionId,reservationId){
 const button=opsEl('out-'+sessionId);if(button?.disabled)return;if(button)button.disabled=true;
 try{
  const stay=reservations.find(r=>r.id===reservationId);
  if(stay?.exit_at&&new Date(stay.exit_at)<new Date()){
   await finishParkingStay(reservationId,false);
   return;
  }
  const r=reservationId?await db.rpc('record_parking_movement',{p_reservation_id:reservationId,p_direction:'OUT'}):await db.rpc('backoffice_check_out',{p_session_id:sessionId,p_actual_exit_at:new Date().toISOString()});
  if(r.error)throw r.error;
  if(reservationId)queueStayRefresh(reservationId,{sessions:true,availability:true});
  else await loadInside();
 }catch(e){alert('No se pudo marcar la salida: '+e.message)}finally{if(button)button.disabled=false}
};
async function openStayExcessCheckout(plate){
 closeStayRotationModal();
 showArea('rotation');
 opsEl('rotPlate').value=plate;
 const found=await rotationLookupPlate(false);
 if(!found?.billing_only)throw Error('No se pudo recuperar el ticket de exceso pendiente');
 await rotationCheckOut();
 if(!rotationCheckoutIsOpen()||rotationCheckoutSession()?.id!==found.id)throw Error('No se pudo abrir la ventana de cobro');
}
goToPendingRotation=async function(){
 const plate=currentStayRotationPlate;
 if(!plate)return;
 try{await openStayExcessCheckout(plate)}
 catch(e){
  opsEl('stayRotationModal').classList.remove('hidden');
  alert('La estancia está finalizada. El exceso sigue pendiente de cobro en Rotación. '+e.message);
 }
};
async function openStayExcessCollection(rotation,stay=null){
 currentStayRotationPlate=rotation.plate;
 opsEl('stayRotationInfo').textContent=(rotation.plate||'')+' · Rotación desde '+fmt(rotation.entry_at)+' · Ticket nº '+rotation.ticket_number;
 await goToPendingRotation();
 const ticketSession={...rotation,client_text:[stay?.customer_name,stay?.customer_phone].filter(Boolean).join(' · '),leaves_keys:false,shift_code:rotation.shift_code||rotation.entry_shift_code};
 Promise.resolve().then(()=>printParkingThermal(buildRotationEntryTicket(ticketSession)))
  .catch(e=>console.warn('No se pudo imprimir el ticket de exceso de la estancia',e));
}

const finishingParkingStays=new Set();
async function finishParkingStay(id,askConfirmation=true){
 if(finishingParkingStays.has(id))return;
 const stay=reservations.find(row=>row.id===id);
 if(!stay)return;
 const outside=stay.vehicle_presence==='FUERA';
 const overdueInside=stay.vehicle_presence==='DENTRO'&&new Date(stay.exit_at)<new Date();
 if(!outside&&askConfirmation&&!confirm('¿Finalizar la estancia de '+(stay.plate||stay.reference)+' y liberar su plaza?'+(overdueInside?' El tiempo excedido se gestionará en Rotación.':'')))return;

 finishingParkingStays.add(id);
 const buttons=()=>[...document.querySelectorAll('[data-finish-stay]')].filter(button=>button.dataset.finishStay===id);
 buttons().forEach(button=>button.disabled=true);
 try{
  const remove=outside?await chooseOutsideStayFinish():false;
  if(remove===null)return;
  const result=await db.rpc(remove?'parking_finish_outside_stay':'parking_finish_stay',{p_reservation_id:id});
  if(result.error)throw result.error;
  const {rotation,early_release:earlyRelease}=result.data;
  if(rotation)await openStayExcessCollection(rotation,stay);
  try{
   if(outside&&!rotation)await refreshFinishedOutsideStay(id);
   else await refreshAll();
  }catch(error){
   console.warn('No se pudo actualizar la estancia tras finalizarla',error);
   if(outside&&!rotation){
    alert('La operación se ha guardado, pero no se pudo actualizar el listado.');
    void refreshAll().catch(refreshError=>console.warn('No se pudo actualizar el listado de estancias',refreshError));
   }
  }
  if(earlyRelease)alert('Plaza liberada. La estancia seguirá vigente hasta la fecha y hora previstas, sin plaza asignada.');
 }catch(error){
  alert('No se pudo finalizar la estancia: '+error.message);
 }finally{
  finishingParkingStays.delete(id);
  buttons().forEach(button=>button.disabled=false);
 }
}

function chooseOutsideStayFinish(){return new Promise(resolve=>{const d=document.createElement('dialog');d.style.cssText='border:0;border-radius:15px;padding:24px;max-width:540px';d.innerHTML='<h3>¿Cómo quieres finalizar la estancia?</h3><p>Puedes conservarla hasta su fecha prevista sin plaza asignada, o retirarla definitivamente de las estancias activas. El historial y los cobros se conservan.</p><div class="actions"><button class="btn light" data-choice="keep">Conservar sin plaza</button><button class="btn red" data-choice="remove">Eliminar estancia activa</button><button class="btn light" data-choice="cancel">Cancelar</button></div>';const finish=value=>{d.close();d.remove();resolve(value)};d.oncancel=e=>{e.preventDefault();finish(null)};for(const b of d.querySelectorAll('button'))b.onclick=()=>finish(b.dataset.choice==='cancel'?null:b.dataset.choice==='remove');document.body.append(d);d.showModal()})}

