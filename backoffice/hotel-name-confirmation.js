/* A hotel can only be created from a typed name after explicit confirmation. */
(function(){
  function normalName(value){return String(value??'').trim().replace(/\s+/g,' ');}
  function hotelKey(value){return normalName(value).normalize('NFC').toLocaleUpperCase('es');}
  function suggestedHotels(name,hotels){
    const words=value=>hotelKey(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(?:HOTEL(?:ES)?|APARTAMENTOS?|APARTAMENTS?|APARTMENTS?)\b/g,' ').replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
    const needle=words(name);
    if(needle.length<3)return [];
    return hotels.filter(h=>h.active!==false).map(h=>({name:h.name,key:words(h.name)}))
      .filter(h=>h.key.length>=3&&(h.key.includes(needle)||needle.includes(h.key)))
      .sort((a,b)=>Number(b.key===needle)-Number(a.key===needle)).map(h=>h.name).slice(0,4);
  }
  function focusHotel(input){
    if(!input.isConnected)return;
    input.focus();
    if(typeof input.select==='function')input.select();
  }
  function confirmNewHotel(name,suggestions){
    return new Promise((resolve,reject)=>{
      const dialog=document.createElement('dialog');
      dialog.setAttribute('aria-labelledby','parkingHotelNameConfirmTitle');
      dialog.setAttribute('aria-describedby','parkingHotelNameConfirmMessage');
      Object.assign(dialog.style,{width:'min(440px, calc(100vw - 32px))',boxSizing:'border-box',border:'1px solid #dce5ef',borderRadius:'14px',padding:'20px',color:'#14283c',background:'#fff'});
      const title=document.createElement('h3');
      title.id='parkingHotelNameConfirmTitle';title.textContent='¿Crear un hotel nuevo?';title.style.margin='0 0 10px';
      const message=document.createElement('p');
      message.id='parkingHotelNameConfirmMessage';
      message.textContent='«'+name+'» no está en la lista. Si confirmas, se dará de alta como hotel o apartamento nuevo.';
      dialog.append(title,message);
      if(suggestions.length){
        const hint=document.createElement('p');
        hint.textContent='Nombres parecidos ya registrados: '+suggestions.join(', ')+'.';
        dialog.append(hint);
      }
      const buttons=document.createElement('div');
      Object.assign(buttons.style,{display:'flex',flexWrap:'wrap',justifyContent:'flex-end',gap:'8px',marginTop:'16px'});
      const rectify=document.createElement('button');
      rectify.type='button';rectify.className='btn light';rectify.textContent='Rectificar';rectify.autofocus=true;
      const create=document.createElement('button');
      create.type='button';create.className='btn green';create.textContent='Sí, crear nuevo hotel';
      buttons.append(rectify,create);dialog.append(buttons);
      let accepted=false;
      rectify.addEventListener('click',()=>dialog.close());
      create.addEventListener('click',()=>{accepted=true;dialog.close();});
      dialog.addEventListener('close',()=>{dialog.remove();resolve(accepted);},{once:true});
      document.body.append(dialog);
      try{dialog.showModal();rectify.focus();}catch(e){dialog.remove();reject(Error('No se pudo abrir la confirmación de alta. Actualiza el navegador antes de continuar.'));}
    });
  }
  window.parkingResolveHotelName=async function(input){
    if(!input?.isConnected)return null;
    const name=normalName(input.value);
    if(name.length<2){focusHotel(input);throw Error('Escribe o selecciona un hotel / apartamento.');}
    const result=await db.from('parking_hotel_balances').select('id,name,active').order('name');
    if(result.error||!Array.isArray(result.data))throw Error('No se pudo comprobar la lista de hoteles. No se ha creado ningún hotel. Inténtalo de nuevo.');
    if(!input.isConnected||normalName(input.value)!==name)return null;
    const known=result.data.filter(h=>h.name&&hotelKey(h.name)===hotelKey(name));
    const existing=known.find(h=>h.active!==false);
    if(existing)return {name:existing.name,hotel:existing};
    if(known.length){focusHotel(input);throw Error('Ese hotel está desactivado. Rectifica el nombre o selecciona un hotel activo.');}
    const list=document.getElementById('hotelNameList');
    if(list)list.replaceChildren(...result.data.filter(h=>h.active!==false&&h.name).map(h=>{
      const option=document.createElement('option');option.value=h.name;return option;
    }));
    if(!await confirmNewHotel(name,suggestedHotels(name,result.data))||!input.isConnected||normalName(input.value)!==name){
      focusHotel(input);
      if(input.id==='hotelBatchHotel'&&typeof filterHotelBatchOptions==='function')filterHotelBatchOptions(true);
      return null;
    }
    return {name,hotel:null};
  };
})();
