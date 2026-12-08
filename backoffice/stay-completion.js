/* Early exits remain temporary; an overdue departure ends the stay and opens excess collection. */
function compareParkingStayEnd(endA,endB,tieA='',tieB=''){const timestamp=value=>{const n=value?new Date(value).getTime():NaN;return Number.isFinite(n)?n:Infinity},a=timestamp(endA),b=timestamp(endB);return (a<b?-1:a>b?1:0)||String(tieA).localeCompare(String(tieB),'es',{numeric:true})}
function isOpenParkingStay(r){return !!r&&!!r.last_movement_at&&!r.rotation_pending&&!r.finished_at&&['confirmed','checked_in'].includes(r.status)&&(!!r.assigned_spot_id||new Date(r.exit_at)>new Date())}
reservedOutsideSpotIds=function(){return new Set(reservations.filter(r=>isOpenParkingStay(r)&&r.vehicle_presence==='FUERA'&&r.assigned_spot_id).map(r=>r.assigned_spot_id))};
loadOutside=async function(){outsideSessions=reservations.filter(r=>isOpenParkingStay(r)&&r.vehicle_presence==='FUERA').sort((a,b)=>compareParkingStayEnd(a.exit_at,b.exit_at,a.reference,b.reference));renderOutside()};
activeTotalStayRows=function(reservationRows=reservations,sessionRows=insideSessions){const rows=new Map();for(const r of reservationRows){if(!isOpenParkingStay(r)||!['DENTRO','FUERA'].includes(r.vehicle_presence))continue;const spot=spots.find(s=>s.id===r.assigned_spot_id);rows.set(r.id,{reservationId:r.id,reference:stayControlNumber(r),notes:r.notes||'',vehicleType:r.vehicle_types?.code||r.vehicle_type_code||'',spot:spot?.code||'SIN PLAZA',plate:r.plate||'—',vehicle:r.vehicle_make_model||r.vehicle_types?.name||'',customer:r.customer_name||'—',phone:r.customer_phone||'',start:r.entry_at,end:r.exit_at,presence:r.vehicle_presence})}for(const s of sessionRows){if(s.billing_mode!=='reservation'||rows.has(s.reservation_id))continue;const r=reservationRows.find(r=>r.id===s.reservation_id);if(r&&(r.rotation_pending||r.finished_at||['completed','expired','cancelled'].includes(r.status)))continue;rows.set(s.reservation_id||s.id,{reservationId:s.reservation_id,reference:r?stayControlNumber(r):'—',notes:r?.notes||'',vehicleType:r?.vehicle_types?.code||r?.vehicle_type_code||s.vehicle_types?.code||'',spot:s.parking_spots?.code||spots.find(x=>x.id===s.spot_id)?.code||'—',plate:s.plate||'—',vehicle:s.vehicle_make_model||'',customer:s.customer_name||'—',phone:s.customer_phone||'',start:s.actual_entry_at||s.planned_entry_at,end:s.planned_exit_at,presence:'DENTRO'})}return [...rows.values()].sort((a,b)=>compareParkingStayEnd(a.end,b.end,a.spot,b.spot))};
function addFinishStayButton(container,id){if(!container||!id)return;const button=document.createElement('button');button.type='button';button.className='mini red';button.textContent='Finalizar estancia';button.dataset.finishStay=id;button.onclick=()=>finishParkingStay(id);container.appendChild(button)}
const renderInsideBeforeManualFinish=renderInside;
renderInside=function(){insideSessions.sort((a,b)=>compareParkingStayEnd(a.planned_exit_at,b.planned_exit_at,a.parking_spots?.code,b.parking_spots?.code));renderInsideBeforeManualFinish();for(const s of insideSessions){const r=reservations.find(r=>r.id===s.reservation_id);if(!r||r.rotation_pending||!['confirmed','checked_in'].includes(r.status))continue;const out=opsEl('out-'+s.id);if(out)out.title=new Date(r.exit_at)<new Date()?'Finalizar estancia y cobrar el tiempo excedido en Rotación':'Salida temporal: conserva la estancia y su plaza hasta finalizarla';addFinishStayButton(out?.parentElement,s.reservation_id)}};
const renderOutsideBeforeManualFinish=renderOutside;
renderOutside=function(){outsideSessions.sort((a,b)=>compareParkingStayEnd(a.exit_at,b.exit_at,a.reference,b.reference));renderOutsideBeforeManualFinish();const rows=opsEl('outsideBody')?.querySelectorAll('tbody tr')||[];outsideSessions.forEach((r,i)=>addFinishStayButton(rows[i]?.querySelector('.actions'),r.id))};
checkOut=async function(sessionId,reservationId){
 const button=opsEl('out-'+sessionId);if(button?.disabled)return;if(button)button.disabled=true;
 try{
  const stay=reservations.find(r=>r.id===reservationId);
  if(stay&&new Date(stay.exit_at)<new Date()){await finishParkingStay(reservationId,false);return}
  const r=reservationId?await db.rpc('record_parking_movement',{p_reservation_id:reservationId,p_direction:'OUT'}):await db.rpc('backoffice_check_out',{p_session_id:sessionId,p_actual_exit_at:new Date().toISOString()});
  if(r.error)throw r.error;await refreshAll();
 }catch(e){alert('No se pudo marcar la salida: '+e.message)}finally{if(button)button.disabled=false}
};
let pendingStayExcessLoad=0;
const initRotationBeforePendingExcess=initRotation;
initRotation=function(){
 const result=initRotationBeforePendingExcess.apply(this,arguments);
 void loadPendingStayExcess();
 return result;
};
async function loadPendingStayExcess(){
 const section=opsEl('rotation');
 if(!section)return;
 let panel=opsEl('pendingStayExcess');
 if(!panel){
  panel=document.createElement('div');
  panel.id='pendingStayExcess';
  panel.className='panel';
  panel.hidden=true;
  section.prepend(panel);
  panel.addEventListener('click',async event=>{
   const button=event.target.closest('button');
   if(!button||button.disabled)return;
   if(button.dataset.refreshPending!==undefined){await loadPendingStayExcess();return}
   button.disabled=true;
   try{await openStayExcessCheckout(button.dataset.plate,button.dataset.ticket)}
   catch(error){alert(error.message);await loadPendingStayExcess()}
   finally{button.disabled=false}
  });
 }
 const version=++pendingStayExcessLoad,rows=[],pageSize=500;
 try{
  for(let offset=0;;offset+=pageSize){
   const {data,error}=await db.from('rotation_sessions').select('ticket_number,plate,entry_at')
    .eq('status','inside').eq('billing_only',true).order('ticket_number').range(offset,offset+pageSize-1);
   if(version!==pendingStayExcessLoad)return;
   if(error)throw error;
   rows.push(...data);
   if(data.length<pageSize)break;
  }
  panel.hidden=!rows.length;
  panel.innerHTML=rows.length?'<div class="toolbar"><strong>Excesos de estancia pendientes de cobro ('+rows.length+')</strong>'
    +'<button type="button" class="mini" data-refresh-pending>Actualizar</button></div>'
    +rows.map(row=>'<div class="eventRow"><div class="eventType">#'+esc(row.ticket_number)+'</div><div><b>'+esc(row.plate)
    +'</b> · Exceso desde '+fmt(row.entry_at)+' <button type="button" class="mini blue" data-plate="'+esc(row.plate)
    +'" data-ticket="'+esc(row.ticket_number)+'">Abrir cobro</button></div></div>').join(''):'';
 }catch(error){
  if(version!==pendingStayExcessLoad)return;
  panel.hidden=false;
  panel.innerHTML='<div class="toolbar"><span>No se pudieron consultar los excesos pendientes. '+esc(error.message)
    +'</span><button type="button" class="mini" data-refresh-pending>Reintentar</button></div>';
 }
}

async function openStayExcessCheckout(plate,expectedTicket){
 closeStayRotationModal();
 showArea('rotation');
 opsEl('rotPlate').value=plate;
 const found=await rotationLookupPlate(false);
 if(!found?.billing_only||(expectedTicket!=null&&String(found.ticket_number)!==String(expectedTicket)))
  throw Error('El ticket de exceso seleccionado ya no está disponible para cobrar');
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
async function finishParkingStay(id,askConfirmation=true){if(finishingParkingStays.has(id))return;const r=reservations.find(x=>x.id===id);if(!r)return;const overdueInside=r.vehicle_presence==='DENTRO'&&new Date(r.exit_at)<new Date();if(r.vehicle_presence!=='FUERA'&&askConfirmation&&!confirm('¿Finalizar la estancia de '+(r.plate||r.reference)+' y liberar su plaza?'+(overdueInside?' El tiempo excedido se gestionará en Rotación.':'')))return;let remove=false;if(r.vehicle_presence==='FUERA'){const choice=await chooseOutsideStayFinish();if(choice===null)return;remove=choice}finishingParkingStays.add(id);const buttons=[...document.querySelectorAll('[data-finish-stay]')].filter(b=>b.dataset.finishStay===id);buttons.forEach(b=>b.disabled=true);try{const result=await db.rpc(remove?'parking_finish_outside_stay':'parking_finish_stay',{p_reservation_id:id});if(result.error)throw result.error;const rotation=result.data.rotation;if(rotation)await openStayExcessCollection(rotation,r);await refreshAll().catch(e=>console.warn('No se pudo actualizar el listado tras finalizar la estancia',e));if(result.data.early_release)alert('Plaza liberada. La estancia seguirá vigente hasta la fecha y hora previstas, sin plaza asignada.')}catch(e){alert('No se pudo finalizar la estancia: '+e.message)}finally{finishingParkingStays.delete(id);buttons.forEach(b=>b.disabled=false)}}

function chooseOutsideStayFinish(){return new Promise(resolve=>{const d=document.createElement('dialog');d.style.cssText='border:0;border-radius:15px;padding:24px;max-width:540px';d.innerHTML='<h3>¿Cómo quieres finalizar la estancia?</h3><p>Puedes conservarla hasta su fecha prevista sin plaza asignada, o retirarla definitivamente de las estancias activas. El historial y los cobros se conservan.</p><div class="actions"><button class="btn light" data-choice="keep">Conservar sin plaza</button><button class="btn red" data-choice="remove">Eliminar estancia activa</button><button class="btn light" data-choice="cancel">Cancelar</button></div>';const finish=value=>{d.close();d.remove();resolve(value)};d.oncancel=e=>{e.preventDefault();finish(null)};for(const b of d.querySelectorAll('button'))b.onclick=()=>finish(b.dataset.choice==='cancel'?null:b.dataset.choice==='remove');document.body.append(d);d.showModal()})}

