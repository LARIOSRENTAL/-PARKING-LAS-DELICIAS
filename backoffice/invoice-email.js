/* Manual customer invoice email, attached as the standard A4 invoice PDF. */
(function(){
 let invoiceForEmail=null,invoiceEmailBusy=false;
 function ensureInvoiceEmailModal(){
  let modal=document.getElementById('parkingInvoiceEmailModal');if(modal)return modal;
  modal=document.createElement('div');modal.id='parkingInvoiceEmailModal';modal.className='modalBack hidden';modal.style.zIndex='14000';
  modal.innerHTML='<div class="modalCard" role="dialog" aria-modal="true" aria-labelledby="parkingInvoiceEmailTitle" style="max-width:560px;width:94vw"><div class="modalHead"><h3 id="parkingInvoiceEmailTitle">Enviar factura por correo</h3><button class="btn light" onclick="closeParkingInvoiceEmail()">Cerrar</button></div><div class="modalBody"><p id="parkingInvoiceEmailInfo"></p><div class="field"><label for="parkingInvoiceRecipient">Correo electrónico del cliente</label><input id="parkingInvoiceRecipient" type="email" maxlength="254" autocomplete="email" placeholder="cliente@ejemplo.com"></div><p id="parkingInvoiceEmailStatus" role="status"></p><div id="parkingInvoiceEmailHistory" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;margin:12px 0"></div><div class="actions" style="justify-content:flex-end"><button class="btn light" onclick="closeParkingInvoiceEmail()">Cancelar</button><button id="parkingInvoiceEmailSend" class="btn green" onclick="sendParkingInvoiceToCustomer()">Enviar factura</button></div></div></div>';
  document.body.appendChild(modal);return modal;
 }
 window.closeParkingInvoiceEmail=function(){if(invoiceEmailBusy)return;document.getElementById('parkingInvoiceEmailModal')?.classList.add('hidden')};
 async function lookupEmail(invoice){
  if(invoice.customer_email||invoice.email)return invoice.customer_email||invoice.email;
  if(!invoice.customer_tax_id)return '';
  const r=await db.rpc('parking_invoice_customer_email',{p_tax_id:invoice.customer_tax_id});if(r.error)throw r.error;return r.data||'';
 }
 async function refreshInvoiceEmailHistory(invoice){
 const target=document.getElementById('parkingInvoiceEmailHistory');if(!target)return;
 target.textContent='Consultando justificantes…';
 const result=await db.rpc('parking_invoice_email_history',{p_invoice_id:invoice.id});
 if(invoiceForEmail?.id!==invoice.id)return;
 if(result.error){target.textContent='No se pudo consultar el historial: '+result.error.message;return;}
 const rows=result.data||[];target.textContent='';
 const title=document.createElement('strong');title.textContent='Historial de envíos';target.append(title);
 if(!rows.length){target.append(document.createTextNode('\nSin justificantes registrados.'));return;}
 for(const row of rows){const item=document.createElement('div');item.style.cssText='border-top:1px solid #ddd;padding:8px 0';item.textContent=(row.status==='accepted'?'Aceptado por Resend (entrega no confirmada)':row.status==='pending'?'Pendiente de confirmación':'Error / envío no confirmado')+'\nFactura '+row.invoice_number+' · '+row.recipient+'\n'+new Date(row.accepted_at||row.requested_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid'})+(row.provider_id?'\nID: '+row.provider_id:'')+(row.error_detail?'\n'+row.error_detail:'');target.append(item);if(row.status==='accepted'){const copy=document.createElement('button');copy.className='mini';copy.textContent='Copiar justificante';copy.onclick=async()=>{try{await navigator.clipboard.writeText(item.textContent);copy.textContent='Copiado'}catch(e){copy.textContent='No se pudo copiar'}};target.append(copy);}}
 }
 async function sendUsingEmail(invoice,email,status,button){
  if(invoiceEmailBusy)return;
  invoiceEmailBusy=true;button.disabled=true;status.textContent='Generando el PDF A4 y enviando el correo desde oficina@parkinglasdelicias.com…';
  try{
   const saved=await db.rpc('parking_save_invoice_customer_email',{p_tax_id:invoice.customer_tax_id,p_email:email});if(saved.error)throw saved.error;
   const result=await db.functions.invoke('bank-invoice-mail',{body:{action:'send_customer',invoice_id:invoice.id,recipient:email,pending_payment:invoice.pending_payment===true||invoice.payment_status==='pending'}});
   if(result.error){let detail='';try{detail=(await result.error.context?.json())?.error||''}catch(_){}throw new Error(detail||result.error.message);}
   if(!result.data?.emailSent)throw new Error(result.data?.error||'El servicio de correo no confirmó el envío.');
   status.textContent='Envío aceptado por Resend · Factura '+(result.data.invoiceNumber||invoice.number||'')+' · Destinatario: '+email+' · '+new Date().toLocaleString('es-ES')+' · Identificador: '+result.data.providerId+'. Pendiente de confirmar entrega.';status.style.color='#167344';button.textContent='Reenviar factura';
  }catch(e){status.style.color='#b42318';status.textContent='No se pudo confirmar el envío: '+e.message}
  finally{invoiceEmailBusy=false;button.disabled=false;await refreshInvoiceEmailHistory(invoice)}
 }
 window.sendParkingInvoiceToCustomer=async function(){
  const invoice=invoiceForEmail,modal=document.getElementById('parkingInvoiceEmailModal');if(!invoice||!modal)return;
  const input=document.getElementById('parkingInvoiceRecipient'),status=document.getElementById('parkingInvoiceEmailStatus'),button=document.getElementById('parkingInvoiceEmailSend'),email=input.value.trim().toLowerCase();
  if(!email||!/^\S+@\S+\.\S+$/.test(email)){status.textContent='Introduce un correo electrónico válido.';input.focus();return}
  await sendUsingEmail(invoice,email,status,button);
 };
 window.openParkingInvoiceEmail=async function(invoice){
  invoiceForEmail=invoice;const modal=ensureInvoiceEmailModal(),input=document.getElementById('parkingInvoiceRecipient'),status=document.getElementById('parkingInvoiceEmailStatus'),button=document.getElementById('parkingInvoiceEmailSend');
  document.getElementById('parkingInvoiceEmailInfo').textContent='Factura '+(invoice.display_number||invoice.number||'')+(invoice.pending_payment||invoice.payment_status==='pending'?' · pendiente de pago':'');
  input.value='';status.style.color='';button.textContent='Enviar factura';status.textContent='';modal.classList.remove('hidden');button.disabled=true;status.textContent='Buscando el correo guardado en la ficha del cliente…';
  try{input.value=await lookupEmail(invoice);status.textContent=input.value?'Correo encontrado en la ficha. Pulsa Enviar factura para confirmar. Se enviará una copia a la oficina.':'La ficha no tiene correo electrónico. Escribe el correo y confirma el envío.'}
  catch(e){status.textContent='No se pudo consultar la ficha: '+e.message+' Puedes indicar el correo manualmente.'}
  button.disabled=false;input.focus();
  await refreshInvoiceEmailHistory(invoice);
 }
 const originalPreview=window.showParkingInvoicePreview;
 if(typeof originalPreview==='function'){
  window.showParkingInvoicePreview=function(invoice){
   originalPreview(invoice);
   const modal=document.getElementById('parkingInvoicePreview'),toolbar=modal?.firstElementChild;
   if(!toolbar)return;
   let button=toolbar.querySelector('#parkingInvoiceEmailOpen');
   if(!button){button=document.createElement('button');button.id='parkingInvoiceEmailOpen';button.className='btn light';button.textContent='Enviar por correo';}
   button.onclick=()=>window.openParkingInvoiceEmail(parkingInvoicePreviewData||invoice);
   const close=toolbar.querySelector('button[onclick*="closeParkingInvoicePreview"]');(close?.parentElement||toolbar).insertBefore(button,close||null);
  };
 }
})();
