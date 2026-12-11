/* Server-derived availability shared by reservations, space changes and rotation. */
let parkingFreeStaySpotIds=new Set(),parkingFreeStaySpotsReady=false;
let stayAvailabilitySerial=0;
async function refreshSharedStayAvailability(){
 const serial=++stayAvailabilitySerial;
 const r=await db.rpc('parking_available_stay_spots');
 if(serial!==stayAvailabilitySerial)return;
 if(r.error){
  parkingFreeStaySpotsReady=false;
  throw Error('No se pudieron comprobar las plazas libres: '+r.error.message);
 }
 parkingFreeStaySpotIds=new Set(r.data||[]);
 parkingFreeStaySpotsReady=true;
}
freeSpotsFor=function(typeId){return parkingFreeStaySpotsReady?spots.filter(s=>parkingFreeStaySpotIds.has(s.id)&&spotFitsVehicle(s,typeId)):[]};
const loadReservationsBeforeSharedAvailability=loadReservations;
loadReservations=function(options={}){
 const beforeRender=refreshSharedStayAvailability().catch(error=>console.warn('No se pudieron actualizar las plazas libres',error));
 return loadReservationsBeforeSharedAvailability({...options,beforeRender});
};
const moveActiveStayBeforeSharedAvailability=moveActiveStay;
moveActiveStay=async function(id){try{await refreshSharedStayAvailability();await moveActiveStayBeforeSharedAvailability(id)}catch(e){alert(e.message)}};
