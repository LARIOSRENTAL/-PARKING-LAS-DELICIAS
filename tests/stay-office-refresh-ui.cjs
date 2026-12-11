const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '../backoffice', file), 'utf8');
const source = read('index.html');
const manualSource = read('commerce-sales-and-unpaid-stays.js');

(async () => {
 const dom = new JSDOM(source);
 const { document } = dom.window;
 const get = id => document.getElementById(id);
 const saved = {
  id: 'new-stay', reference: 'E-101', vehicle_type_id: 'type',
  entry_at: '2026-12-11T12:00:00Z', exit_at: '2026-12-13T12:00:00Z',
  status: 'confirmed', payment_status: 'pending', updated_at: '2026-12-11T12:00:00Z'
 };
 let releaseReservationPage;
 let releaseAvailability;
 const calls = [];
 const context = vm.createContext({
  document, console, reservations: [], vehicleTypes: [{ id: 'type', code: 'XL', name: 'Furgoneta' }],
  crypto: { randomUUID: () => 'request' }, opsEl: get, manualStayCreateBusy: false,
  readManualStayDates: () => ({ entry: new Date(saved.entry_at), exit: new Date(saved.exit_at), days: 2 }),
  saveParkingNavigation: () => {},
  refreshSharedStayAvailability: () => new Promise(resolve => { releaseAvailability = resolve; }),
  renderReservations: () => { get('reservationsBody').textContent = context.reservations.map(r => r.reference).join(','); },
  loadIssuedParkingInvoices: () => assert.fail('La pestaña no debe esperar por facturas'),
  db: {
   rpc: async (name, args) => { calls.push({ name, args }); return { data: saved }; },
   from: () => ({
    select: () => ({
     order: () => ({
      order: () => ({ range: () => new Promise(resolve => { releaseReservationPage = resolve; }) })
     })
    })
   })
  }
 });
 vm.runInContext(source.slice(source.indexOf('function reservationRowsQuery()'), source.indexOf('async function refreshAffectedStay(')), context);
 vm.runInContext('let pendingStayCreateId=null; let createManualReservation; let currentStayTab="manual";\n'+manualSource.slice(manualSource.indexOf('createManualReservation=async function(){'), manualSource.indexOf('const previousReservationTable')), context);

 get('manual').classList.add('active');
 get('mPlate').value = '1234ABC';
 get('mModel').value = 'FORD';
 get('searchRes').value = 'búsqueda anterior';
 get('reservationOrder').value = 'spot';
 const pendingPage = context.loadReservations({ includeInvoices: false });
 await vm.runInContext('createManualReservation()', context);
 assert.equal(get('reservations').classList.contains('active'), true);
 assert.equal(get('reservationsBody').textContent, 'E-101');
 assert.equal(get('searchRes').value, '');
 assert.equal(get('reservationOrder').value, 'entry');
 assert.equal(context.reservations[0].vehicle_types.code, 'XL');
 assert.deepEqual(calls.map(call => call.name), ['parking_create_unpaid_stay']);

 releaseReservationPage({ data: [] });
 await pendingPage;
 assert.equal(get('reservationsBody').textContent, 'E-101');
 releaseAvailability();
 await Promise.resolve();
 assert.equal(context.reservations.length, 1);
 dom.window.close();
 console.log('Alta visible tras la confirmación, sin esperar facturas, disponibilidad ni una carga anterior del listado.');
})().catch(error => {
 console.error(error);
 process.exitCode = 1;
});
