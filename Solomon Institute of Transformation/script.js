// Keeps the footer year up to date
document.getElementById('yr').textContent=new Date().getFullYear();

// Sends the enrollment form to the back-end (/api/enroll) without reloading the page
const form=document.getElementById('enrollForm');
const note=document.getElementById('formNote');
function show(msg,ok){note.textContent=msg;note.className='note '+(ok?'ok':'bad');}
const q=new URLSearchParams(location.search);
if(q.get('sent'))show('Thank you! The school will contact you soon.',true);
if(q.get('error'))show('Sorry, something went wrong. Please call the school.',false);
form.addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=form.querySelector('button');
  btn.disabled=true;btn.textContent='Sending...';
  const data=Object.fromEntries(new FormData(form));
  data.consent=form.consent.checked;
  try{
    const r=await fetch('/api/enroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const j=await r.json();
    show(j.message,j.ok);
    if(j.ok)form.reset();
  }catch(err){show('No connection. Please try again or call the school.',false);}
  btn.disabled=false;btn.textContent='Send enrollment';
});
