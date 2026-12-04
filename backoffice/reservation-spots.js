/* A pending reservation can hold a spot before its vehicle details are known. */
spotSelect=function(r){
 const assigned=spots.find(s=>s.id===r.assigned_spot_id);
 const available=freeSpotsFor(r.vehicle_type_id);
 const options=available.filter(s=>s.id!==r.assigned_spot_id);
 const current=r.assigned_spot_id
  ? '<option value="'+esc(r.assigned_spot_id)+'" selected>'+esc(assigned?.code||'Plaza asignada (sin código)')+'</option>'
  : '';
 return '<select aria-label="Plaza asignada" id="spot-'+esc(r.id)+'" data-pending-stay-spot="'+esc(r.id)+'" style="max-width:170px;padding:7px;border:1px solid var(--line);border-radius:8px"><option value="">Sin plaza asignada</option>'+current+options.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.code)+'</option>').join('')+'</select>';
};

document.addEventListener('change',async event=>{
 const field=event.target;
 if(!field.matches('select[data-pending-stay-spot]'))return;
 const id=field.dataset.pendingStaySpot,reservation=reservations.find(r=>r.id===id);
 if(!reservation)return;
 const previous=reservation.assigned_spot_id||'',selected=field.value;
 const buttons=[...(field.closest('tr')?.querySelectorAll('button')||[])],states=buttons.map(button=>button.disabled);
 field.disabled=true;
 buttons.forEach(button=>button.disabled=true);
 try{
  try{
   const result=await db.rpc('parking_set_pending_stay_spot',{p_reservation_id:id,p_spot_id:selected||null});
   if(result.error)throw result.error;
   reservation.assigned_spot_id=result.data.assigned_spot_id;
  }catch(error){
   field.value=previous;
   alert('No se guardó la plaza: '+error.message);
   return;
  }
  await loadReservations().catch(error=>console.error('No se pudo actualizar el listado tras guardar la plaza',error));
 }finally{
  field.disabled=false;
  buttons.forEach((button,index)=>button.disabled=states[index]);
 }
});
