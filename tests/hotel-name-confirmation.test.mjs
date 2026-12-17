import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {rejects}=assert;
const read=name=>readFileSync(new URL('../backoffice/'+name,import.meta.url),'utf8');
const source=read('hotel-name-confirmation.js');

function node(tag){
 const el={tag,style:{},listeners:{},children:[],isConnected:true,focused:false,selected:false,value:'',textContent:'',id:'',
 setAttribute(){},addEventListener(key,fn){this.listeners[key]=fn},append(...children){this.children.push(...children)},
 replaceChildren(...children){this.children=children},focus(){this.focused=true},select(){this.selected=true},
 remove(){this.isConnected=false},showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()}};
 return el;
}
function setup(value,{data=[{id:'one',name:'TRIBUNA',active:true}],error,waiting}={}){
 const window={},input=node('input'),body=node('body'),list=node('datalist');
 input.value=value;input.id='hotelBatchHotel';
 const db={from(table){assert(table==='parking_hotel_balances');return this},select(){return this},order(){return waiting||Promise.resolve({data,error})}};
 const document={body,createElement:node,getElementById(){return list}};
 let dropdown=0;
 new Function('window','db','document','filterHotelBatchOptions',source)(window,db,document,()=>++dropdown);
 return {input,body,list,resolve:()=>window.parkingResolveHotelName(input),get dropdown(){return dropdown}};
}
const next=async()=>{await Promise.resolve();await Promise.resolve()};
await test('hotel existente: normaliza y no muestra alta',async()=>{
 const x=setup('   tribuna ');const hotel=await x.resolve();
 assert(hotel.name==='TRIBUNA'&&hotel.hotel.id==='one'&&x.body.children.length===0);
});
await test('Rectificar conserva el nombre y propone Tribuna',async()=>{
 const x=setup('Hotel Tribuna'),pending=x.resolve();await next();
 const dlg=x.body.children[0];assert(dlg.open&&dlg.children.find(n=>n.textContent.includes('Nombres parecidos ya registrados: TRIBUNA')));
 const [no,yes]=dlg.children.at(-1).children;
 assert(no.textContent==='Rectificar'&&yes.textContent==='Sí, crear nuevo hotel'&&no.focused);
 no.listeners.click();assert(await pending===null);
 assert(x.input.value==='Hotel Tribuna'&&x.input.focused&&x.input.selected&&x.dropdown===1&&x.list.children[0].value==='TRIBUNA'&&!dlg.isConnected);
});
await test('la aceptación explícita permite solo el nombre confirmado',async()=>{
 const x=setup('Nuevo  Hotel'),pending=x.resolve();await next();const dlg=x.body.children[0];
 dlg.children.at(-1).children[1].listeners.click();const result=await pending;
 assert(result.name==='Nuevo Hotel'&&result.hotel===null);
});
await test('cerrar con Escape no autoriza el alta',async()=>{
 const x=setup('Nuevo Hotel'),pending=x.resolve();await next();x.body.children[0].close();
 assert(await pending===null);
});
await test('nombre editado durante consulta no hereda aprobación',async()=>{
 let finish;const waiting=new Promise(r=>finish=r);const x=setup('Nombre anterior',{waiting});const pending=x.resolve();
 x.input.value='Otro nombre';finish({data:[{id:'one',name:'TRIBUNA',active:true}]});
 assert(await pending===null&&x.body.children.length===0);
});
await test('sin catálogo disponible el alta queda bloqueada',async()=>{
 const x=setup('Nuevo Hotel',{error:{message:'unavailable'}});await rejects(()=>x.resolve(),/No se pudo comprobar/);
 assert(x.body.children.length===0);
});
await test('hotel desactivado no se vuelve a crear',async()=>{
 const x=setup('Tribuna',{data:[{id:'one',name:'TRIBUNA',active:false}]});await rejects(()=>x.resolve(),/desactivado/);
 assert(x.body.children.length===0);
});
await test('los cinco flujos de alta esperan confirmación antes de escribir',async()=>{
 const files={'index.html':['await parkingResolveHotelName(input)','parking_buy_hotel_batch'], 'hotel-payments.js':['hotelPendingPrintSelections.set','parking_create_hotel_batch_pending_print'], 'commerce-sales-and-unpaid-stays.js':['await parkingResolveHotelName','parking_pay_enter_stay_named_hotel_notes'], 'stay-workflow.js':['await parkingResolveHotelName','parking_save_stay_changes_with_exit'], 'rotation-to-stay.js':['await parkingResolveHotelName','db.rpc(rpc,args)']};
 for(const [file,[before,after]] of Object.entries(files)){
  const content=read(file);assert(content.indexOf(before)>=0&&content.lastIndexOf(after)>content.indexOf(before),file);
 }
});
await test('Rectificar y doble clic nunca invocan la compra',async()=>{
 const snippet=read('index.html').split('let createHotelBatchBusy=false;')[1].split('function showHotelBatchPrint')[0];
 const fields={hotelBatchHotel:{value:'Hotel Tribuna'},hotelBatchDays:{value:'10'},hotelBatchMethod:{value:'cash'},hotelBatchMsg:{}},button={};
 let rpc=0,prompt=0,resolveName,query=0;
 const namePromise=new Promise(r=>resolveName=r);
 const create=new Function('document','parkingResolveHotelName','confirm','db','money','hotelVoucherUnitPrice','alert','loadParkingHotels','printHotelVoucherBatch','let createHotelBatchBusy=false;'+snippet+'return createHotelBatch;')(
  {getElementById:k=>fields[k],querySelector:()=>button},()=>{++query;return namePromise},()=>{++prompt;return true},{rpc:async()=>{++rpc;return {data:{}}}},String,()=>13,()=>{},async()=>{},async()=>{});
 const first=create();await create();assert(query===1&&button.disabled===true&&rpc===0);
 resolveName(null);await first;
 assert(rpc===0&&prompt===0&&button.disabled===false&&fields.hotelBatchHotel.value==='Hotel Tribuna');
});
