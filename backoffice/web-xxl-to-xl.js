/* Change a web booking's category and parking space without moving money. */
(function(){
'use strict';
const originalEdit=modifyReservation,originalQuote=quoteStayEdit;
let generation=0;
const officeRoles=['employee','manager','admin'];
const eligible=r=>r?.source==='web'&&r.payment_status==='paid'&&['confirmed','checked_in'].includes(r.status)&&!r.finished_at&&!r.rotation_pending&&
    (r.vehicle_types?.code||vehicleTypes.find(t=>t.id===r.vehicle_type_id)?.code)==='XXL'&&officeRoles.includes(currentProfile?.role);

modifyReservation=async function(id){
 const result=await originalEdit(id),r=reservations.find(x=>x.id===id),save=opsEl('stayEditSave');
 if(!eligible(r)||!save||opsEl('stayChangeWebXL'))return result;
 const b=document.createElement('button');b.type='button';b.id='stayChangeWebXL';b.className='btn light';
 b.textContent='Cambiar a XL sin devolución';b.onclick=()=>void openDowngrade(r);save.before(b);
 return result;
};
quoteStayEdit=async function(){
 const reservation=stayEditState?.reservation;
 const chosenType=vehicleTypes.find(t=>t.id===opsEl('stayEditType')?.value)?.code;
 if(eligible(reservation)&&chosenType==='XL'&&Number(opsEl('stayEditDays')?.value)===Number(reservation.duration_days)){
  stayEditPriceSerial++;
  stayEditState.quoteReady=false;
  opsEl('stayEditSave').disabled=true;
  opsEl('stayEditSummary').textContent='Usa «Cambiar a XL sin devolución» para elegir la plaza y conservar el cobro ya registrado.';
  return;
 }
 return originalQuote();
};
async function openDowngrade(r){
 if(!eligible(r))return;
 const mark=++generation;
 opsModal('Cambiar a XL sin devolución · '+stayControlNumber(r),'<p id="webXLLoading">Buscando plazas XL libres para toda la estancia…</p>',
   '<button type="button" class="btn light" onclick="closeParkingOpsModal()">Cancelar</button>');
 const pending=opsEl('webXLLoading');
 try{
  const {data,error}=await db.rpc('parking_web_xxl_to_xl_options',{p_reservation_id:r.id});
  if(mark!==generation||!pending?.isConnected)return;
  if(error)throw error;
  if(!Array.isArray(data?.spots)||!data.spots.length){pending.textContent='No hay plazas XL libres para toda la estancia.';return}
  opsModal('Cambiar a XL sin devolución · '+stayControlNumber(r),
    '<p>Tarifa XL: <b>'+money(data.xl_tariff_eur)+'</b> · Ya cobrado: <b>'+money(data.paid_eur)+'</b></p>'+
    '<p>Se guardará la categoría y la plaza. No se realizará ni registrará ningún reembolso, ni se cobrará nada.</p>'+
    '<label for="webXLSpot">Plaza XL disponible<select id="webXLSpot"><option value="">Selecciona la plaza</option>'+
        data.spots.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.code)+'</option>').join('')+'</select></label>'+
    '<p><label><input id="webXLFits" type="checkbox" style="width:auto"> He comprobado que el vehículo cabe en la plaza XL elegida.</label></p>',
    '<button type="button" class="btn light" onclick="closeParkingOpsModal()">Cancelar</button>'+
    '<button type="button" class="btn green" id="webXLSave">Guardar cambio sin devolución</button>');
  const button=opsEl('webXLSave');
  button.onclick=async()=>{
   if(button.disabled)return;
   const spot=opsEl('webXLSpot'),fit=opsEl('webXLFits'),msg=opsEl('parkingOpsMessage');
   if(!spot.value||!fit.checked){msg.textContent='Elige la plaza y confirma que el vehículo cabe.';return}
   button.disabled=true;spot.disabled=true;fit.disabled=true;
   let saved=false;
   try{
    const res=await db.rpc('parking_web_xxl_to_xl_without_refund',{p_reservation_id:r.id,p_spot_id:spot.value,
          p_expected_updated_at:data.expected_updated_at,p_fits_confirmed:true});
    if(res.error)throw res.error;
    saved=true;
    closeParkingOpsModal();
    await refreshAll();
    if(typeof renderTotalStays==='function')renderTotalStays();
    alert('Categoría XL y plaza '+String(res.data.spot_code)+' guardadas. Se conserva el cobro original.');
   }catch(e){if(saved)alert('El cambio ya se guardó sin reembolso. Actualiza el listado.');else if(msg.isConnected)msg.textContent=e.message;else alert(e.message);}
   finally{button.disabled=false;spot.disabled=false;fit.disabled=false;}
  };
 }catch(e){if(mark===generation&&pending?.isConnected)pending.textContent=e.message;}
}
})();
