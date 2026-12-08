const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
(async()=>{const root=path.resolve(__dirname,'..'),ops=fs.readFileSync(path.join(root,'backoffice/operations.js'),'utf8'),html=fs.readFileSync(path.join(root,'backoffice/index.html'),'utf8'),nodes=new Map(),prints=[];let fail=false,release,selected;
const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'stale',textContent:'',innerHTML:'',disabled:false,options:[{}],classList:{add(c){this[c]=true}},focus(){this.focused=true}});return nodes.get(id)};
const c={console,rotationCheckoutReprintBusy:false,rotationCheckoutContext:null,currentRotationSession:{id:'older',plate:'1234ABC',ticket_number:15,entry_at:'2026-10-19T09:00:00Z'},currentRotationPreview:{amount_eur:10},rotationPlateTimer:1,rotationLookupSerial:2,rotationFreeHoursSerial:3,clearTimeout(){},opsEl:node,document:{getElementById:node},buildRotationEntryTicket:s=>'ENTRY:'+s.ticket_number+':'+s.plate+':'+s.entry_at,printParkingThermal:async body=>{if(fail)throw Error('Sin impresora');if(release===true)await new Promise(r=>release=r);prints.push(body)},toggleRotationKey(){},hideRotationMatches(){},hideRotationSpotMatches(){},normalizeRotationPlate:v=>String(v||'').replace(/[^a-z0-9]/gi,'').toUpperCase(),esc:String,fmt:String,scanRotationPlate:async plate=>selected=plate,rotationOccupancyRows:[{plate:'1234-ABC',ticket_number:15,entry_at:'date',rotation_tariffs:{name:'Turismo'}},{plate:'5678DEF',ticket_number:16,entry_at:'date'}]};
for(const id of ['rotationCheckoutModal','rotPlate','rotClient','rotAuthorized','rotLeavesKeys','rotKeyNumber','rotEntryAt','rotExitAt','rotTotalTime','rotAmount','rotTariff','historyModal'])c[id]=node(id);
vm.createContext(c);for(const name of ['rotationCheckoutSession','reprintCheckoutEntry'])vm.runInContext(ops.split('\n').find(l=>l.startsWith('function '+name+'(')||l.startsWith('async function '+name+'(')),c);for(const name of ['clearRotationDisplay','closeRotationCheckout','renderRotationOccupancy','selectRotationFromList'])vm.runInContext(html.split('\n').find(l=>l.startsWith('function '+name+'(')||l.startsWith('async function '+name+'(')),c);
await c.reprintCheckoutEntry();assert.deepEqual(prints,['ENTRY:15:1234ABC:2026-10-19T09:00:00Z']);assert.equal(c.currentRotationSession.id,'older','printing does not check out');assert.match(node('rotCheckoutReprintStatus').textContent,/reimpreso/);
fail=true;await c.reprintCheckoutEntry();assert.match(node('rotCheckoutReprintStatus').textContent,/Sin impresora/);assert.equal(node('rotCheckoutReprintEntry').disabled,false);fail=false;
release=true;const pending=c.reprintCheckoutEntry();await c.reprintCheckoutEntry();assert.equal(prints.length,1);release();await pending;assert.equal(prints.length,2);
const occupancySource=html.slice(html.indexOf('async function rotationOccupancy(){'),html.indexOf('let rotationReportRows='));
vm.runInContext(occupancySource,c);
c.historyTitle=node('historyTitle');c.historyBody=node('historyBody');c.historyModal.classList.remove=()=>{};
c.spots=[];let countedSpots;
c.rotationOccupiedSpotsByZone=rows=>{countedSpots=rows;return new Map()};
const rows=[
 {...c.rotationOccupancyRows[0],status:'inside',billing_only:false},
 {...c.rotationOccupancyRows[1],status:'inside',billing_only:true},
 {plate:'9999ZZZ',ticket_number:17,status:'departed',billing_only:true}
];
c.db={from:table=>{assert.equal(table,'rotation_sessions');let filtered=rows;return {
 select(fields){assert.match(fields,/billing_only/);return this},
 eq(field,value){filtered=filtered.filter(row=>row[field]===value);return this},
 order:async()=>({data:filtered})
}}};
node('rotationOccupancySearch').value='';
await c.rotationOccupancy();
assert.match(c.historyTitle.textContent,/\(2\)/);
assert.equal(countedSpots.length,1);
assert.match(node('rotationOccupancyResults').innerHTML,/5678DEF.*Pendiente de cobro/);
assert.doesNotMatch(node('rotationOccupancyResults').innerHTML,/9999ZZZ/);
node('rotationOccupancySearch').value='1234abc';c.renderRotationOccupancy();assert(node('rotationOccupancyResults').innerHTML.includes('1234-ABC'));assert(!node('rotationOccupancyResults').innerHTML.includes('5678DEF'));node('rotationOccupancySearch').value='16';c.renderRotationOccupancy();assert(node('rotationOccupancyResults').innerHTML.includes('5678DEF'));await c.selectRotationFromList({dataset:{plate:'5678DEF'}});assert.equal(selected,'5678DEF');
c.closeRotationCheckout();assert.equal(c.currentRotationSession,null);assert.equal(c.currentRotationPreview,null);for(const id of ['rotPlate','rotClient','rotAuthorized','rotKeyNumber','rotEntryAt','rotExitAt','rotTotalTime'])assert.equal(node(id).value,'');assert.equal(node('rotAmount').value,'—');assert.equal(node('rotTariff').selectedIndex,0);assert.equal(c.rotationLookupSerial,3);assert.equal(c.rotationFreeHoursSerial,4);assert(node('rotPlate').focused);
assert.match(html,/id="rotCheckoutReprintEntry"[^>]*reprintCheckoutEntry\(\)/);for(const k of ['opening_balance','loose_coins','wrapped_coins','banknotes','vouchers']){const field=html.match(new RegExp('<(?:input|output) id="cashCount_'+k+'"[^>]*>'))[0];if(field.startsWith('<input'))assert.match(field,/readonly/);else assert.match(field,/<output/)}
console.log('Ticket anterior desde salida sin cobro, búsqueda de matrícula/ticket en Ocupación, reimpresión sin doble clic y fallo recuperable; cerrar limpia formulario e invalida consultas pendientes. Totales readonly.');})().catch(e=>{console.error(e);process.exitCode=1});
