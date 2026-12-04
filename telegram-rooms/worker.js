const slots=['08:45–10:05','10:15–11:35','12:10–13:30','13:40–15:00','15:35–16:55','17:05–18:25','18:50–20:10','20:20–21:40'];
function roomBuilding(name) {
 if (/иинтб/i.test(name)) return 'ИИНТБ';
 return name.match(/\((\d+|кир|ник)(?:;[^)]*)?\)/i)?.[1] || 'ГЗ';
}
function catalog(raw){
 if(!Array.isArray(raw))throw Error('Неверный формат справочника');
 const rooms=[];
 for(const entry of raw){
  const [label,...parts]=String(entry.data||'').split(/\s*-\s*вместимость:\s*/i);
  const name=label.trim(),meta=parts.join('');
  if(!name||/онлайн|выезд|radio\.|rosetta|мираполис|нетология|^б\/а|^с\/р/i.test(name))continue;
  const capacity=Number(meta.match(/^\d+/)?.[0])||null;
  rooms.push({id:String(entry.id),name,capacity,building:roomBuilding(name)});
 }
 if(!rooms.length)throw Error('Справочник пуст');return rooms;
}
function iso(value){const m=String(value).match(/^(\d{2})\.(\d{2})\.(\d{4})/);return m&&[m[3],m[2],m[1]].join('-')}
function timetable(data,name){
 const range=String(data.interval).match(/\d{2}\.\d{2}\.\d{4}/g);
 if(data.item?.trim()!==name||!Array.isArray(data.tblData)||range?.length!==2)throw Error('Расписание не подтверждено');
 const days={};for(const day of data.tblData){
  const date=iso(day.date);if(!date||!Array.isArray(day.pairs))throw Error('Некорректный день');
  let mask=days[date]||0;for(const p of day.pairs){const number=Number(p.pair);if(!Number.isInteger(number)||number<1||number>8||!Array.isArray(p.flows))throw Error('Некорректная пара');if(p.flows.length)mask|=1<<(number-1)}days[date]=mask;
 }
 return {start:iso(range[0]),end:iso(range[1]),updated:data.updatetime,days};
}

const sourceURL = 'https://functions.yandexcloud.net/d4e3jfkud94j5ovcurg2?method=/';
const batchSize = 12;
const today = offset => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(Date.now()+offset*86400000);
const button = (text,data) => ({text,callback_data:data});
const restart = [button('Новый поиск','rooms')];
const rowsOf = (items,width) => Array.from({length:Math.ceil(items.length/width)},(_,i)=>items.slice(i*width,(i+1)*width));
const dateMenu = () => ({text:'На какой день ищем аудиторию?',keys:[[
  button('Сегодня','day|'+today(0)),button('Завтра','day|'+today(1))],
  ...rowsOf(Array.from({length:5},(_,i)=>{const date=today(i+2);return button(date.slice(8)+'.'+date.slice(5,7),'day|'+date)}),5)]});

async function requestSource(method,body) {
  const response = await fetch(sourceURL+method,{method:'POST',body,signal:AbortSignal.timeout(7000)});
  if (!response.ok) throw Error('schedule unavailable');
  return response.json();
}
let cachedRooms;
async function rooms() {
  if(cachedRooms && cachedRooms.until>Date.now()) return cachedRooms.value;
  const value=catalog(await requestSource('Get_Rooms_List'));
  cachedRooms={value,until:Date.now()+300000};
  return value;
}
async function freePairs(room,date,pair) {
  try {
    const form=new FormData();
    for(const [key,value] of Object.entries({menuMode:'room',intervalMode:'4',room:room.id})) form.set(key,value);
    const schedule=timetable(await requestSource('Get_Schedule_Table',form),room.name);
    if(date<schedule.start||date>schedule.end) return null;
    const occupied=schedule.days[date]||0;
    return slots.map((_,i)=>i+1).filter(n=>(pair==='any'||n===Number(pair)) && !(occupied & (1<<(n-1))));
  } catch {return null}
}
async function findRooms(date,pair,building,min,offset,order='asc') {
  const allRooms=await rooms();
  const candidates=allRooms.filter(r=>(building==='*'||r.building===building)&&(!Number(min)||r.capacity>=Number(min)))
    .sort((a,b)=>a.name.localeCompare(b.name,'ru',{numeric:true})||a.id.localeCompare(b.id));
  if(order==='desc') candidates.reverse();
  const page=candidates.slice(Number(offset),Number(offset)+batchSize);
  const statuses=[];
  for(let i=0;i<page.length;i+=6) statuses.push(...await Promise.all(page.slice(i,i+6).map(r=>freePairs(r,date,pair))));
  const free=page.flatMap((room,i)=>statuses[i]?.length?[{...room,freePairs:statuses[i]}]:[]);
  const unknown=statuses.filter(s=>s===null).length;
  return {free,unknown,checked:page.length,total:candidates.length,
    buildings:[...new Set(allRooms.map(r=>r.building))].sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}))};
}
async function screen(data) {
  if(data==='rooms') return dateMenu();
  const [step,date,pair,building,min,offset]=data.split('|');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today(0)) return dateMenu();
  if(step==='day') return {text:'Выбери пару на '+date,keys:rowsOf(slots.map((slot,i)=>button((i+1)+' · '+slot,['pair',date,i+1].join('|'))),2)};
  if(!/^[1-8]$/.test(pair)) return dateMenu();
  if(step==='pair'){
    const buildings=[...new Set((await rooms()).map(r=>r.building))].sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));
    return {text:'В каком корпусе?',keys:rowsOf(['*',...buildings].map(b=>button(b==='*'?'Все корпуса':b,['building',date,pair,b].join('|'))),3)};
  }
  if(step==='building') return {text:'Сколько нужно мест?',keys:rowsOf([0,15,30,50,100].map(n=>button(n?'От '+n:'Любая вместимость',['find',date,pair,building,n,0].join('|'))),2)};
  if(step!=='find'||!/^\d{1,3}$/.test(min)||!/^\d{1,5}$/.test(offset)) return dateMenu();
  const {free,unknown,checked,total}=await findRooms(date,pair,building,min,offset);
  const lines=free.map(r=>'• '+r.name+' · '+r.building+' · '+(r.capacity?r.capacity+' мест':'вместимость неизвестна'));
  const keys=[];
  if(Number(offset)+checked<total) keys.push([button('Проверить ещё',['find',date,pair,building,min,Number(offset)+checked].join('|'))]);
  keys.push(restart);
  return {text:[date+' · '+pair+' пара ('+slots[Number(pair)-1]+')',
    checked?'Проверены аудитории '+(Number(offset)+1)+'–'+(Number(offset)+checked)+' из '+total:'Аудиторий по этим фильтрам нет.',
    ...(checked?[free.length?'Свободны по расписанию:':'В этой группе свободных аудиторий не подтверждено.',...lines]:[]),
    ...(unknown?['Без подтверждённых данных: '+unknown]:[])].join('\n'),keys};
}
async function telegram(token,method,payload) {
  const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await r.json();
  if(!result.ok) throw Error('Telegram request failed');
}
async function handle(update,token,origin){
  const q=update.callback_query;
  const message=q?q.message:update.message;
  if(!message||message.chat.type!=='private') return;
  if(q) await telegram(token,'answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
  if(!q&&!/^\/(start|rooms|help)(?:@\w+)?(?:\s|$)/.test(message.text||'')) return;
  let result;
  try {result=await screen(q?.data||'rooms')}
  catch {result={text:'Справочник расписания сейчас недоступен. Попробуй ещё раз.',keys:[[button('Повторить',q?.data||'rooms')],restart]}}
  if(!q) result.keys.unshift([{text:'Найти аудиторию',web_app:{url:origin+'/app'}}]);
  const payload={chat_id:message.chat.id,text:result.text,reply_markup:{inline_keyboard:result.keys}};
  if(q) await telegram(token,'editMessageText',{...payload,message_id:message.message_id});
  else await telegram(token,'sendMessage',payload);
}
const appHTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Свободные аудитории · ОСО</title>
<script src="https://telegram.org/js/telegram-web-app.js?65"></script>
<style>
:root{color-scheme:light dark;--bg:var(--tg-theme-secondary-bg-color,Canvas);--card:var(--tg-theme-bg-color,Canvas);--ink:var(--tg-theme-text-color,CanvasText);--muted:var(--tg-theme-subtitle-text-color,GrayText);--edge:color-mix(in srgb,var(--ink) 18%,transparent);font:16px/1.45 Inter,system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink)}main{max-width:680px;margin:auto;padding:20px 16px max(32px,env(safe-area-inset-bottom))}
header{background:#213e89;color:white;border-radius:22px;padding:24px;background-image:radial-gradient(ellipse at 110% 0%,#486cbb,transparent 65%)}header{position:relative;overflow:hidden}header h1,header button{position:relative}.snow{position:absolute;inset:0;pointer-events:none;user-select:none}.snow i{position:absolute;top:-18px;font:14px sans-serif;opacity:.38;animation:fall 7s linear infinite}@keyframes fall{to{transform:translate(15px,230px) rotate(90deg)}}@media(prefers-reduced-motion:reduce){.snow{display:none}}h1{font-size:clamp(27px,6vw,40px);line-height:1.08;letter-spacing:-.04em;margin:12px 0 20px}
button,input,select{font:inherit;color:inherit}button,select,input{min-height:44px;border:1px solid var(--edge);background:var(--card);border-radius:11px;padding:8px 10px}button{cursor:pointer}header button{background:white;color:#203e86;font-weight:700}
section{margin-top:16px}fieldset{margin:16px 0;padding:16px;border:1px solid var(--edge);border-radius:18px;background:var(--card)}label{display:grid;gap:4px;font-size:14px}select,input{width:100%;min-width:0;font-size:16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.dates{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.dates button[aria-pressed=true]{background:#284e9f;color:white}.wide{grid-column:1/-1}h2{font-size:22px;margin:20px 0 2px}p{margin:4px 0 12px;color:var(--muted)}ul{list-style:none;padding:0;display:grid;gap:8px}li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;background:var(--card);border:1px solid var(--edge);border-left:4px solid #6187e9;border-radius:12px}li small{display:block;color:var(--muted)}li b{font-size:20px;overflow-wrap:anywhere}li span{white-space:nowrap}button[hidden]{display:none}
</style></head><body><main>
<header><div class="snow" aria-hidden="true"><i style="left:0%;animation-delay:-0.00s;animation-duration:6s">❄</i><i style="left:37%;animation-delay:-0.71s;animation-duration:7s">❄</i><i style="left:74%;animation-delay:-1.42s;animation-duration:8s">❄</i><i style="left:12%;animation-delay:-2.13s;animation-duration:9s">❄</i><i style="left:49%;animation-delay:-2.84s;animation-duration:6s">❄</i><i style="left:86%;animation-delay:-3.55s;animation-duration:7s">❄</i><i style="left:24%;animation-delay:-4.26s;animation-duration:8s">❄</i><i style="left:61%;animation-delay:-4.97s;animation-duration:9s">❄</i><i style="left:98%;animation-delay:-5.68s;animation-duration:6s">❄</i><i style="left:36%;animation-delay:-6.39s;animation-duration:7s">❄</i><i style="left:73%;animation-delay:-7.10s;animation-duration:8s">❄</i><i style="left:11%;animation-delay:-7.81s;animation-duration:9s">❄</i><i style="left:48%;animation-delay:-8.52s;animation-duration:6s">❄</i><i style="left:85%;animation-delay:-9.23s;animation-duration:7s">❄</i></div><h1>Свободные аудитории</h1><button id="now">Свободно сейчас</button></header>
<fieldset aria-label="Фильтры"><div class="dates"><button id="today">Сегодня</button><button id="tomorrow">Завтра</button></div>
<label>Дата<input type="date" id="day"></label>
<div class="grid"><label class="wide">Пара · московское время<select id="pair"><option value="any">Любая пара</option></select></label>
<label>Корпус<select id="building"><option value="*">Все корпуса</option></select></label>
<label>Вместимость<select id="min"><option value="0">Любая</option><option value="15">От 15 мест</option><option value="30">От 30 мест</option><option value="50">От 50 мест</option><option value="100">От 100 мест</option></select></label><label class="wide">По номеру аудитории<select id="order"><option value="asc">По возрастанию</option><option value="desc">По убыванию</option></select></label></div></fieldset>
<section><h2>Свободны по расписанию</h2><p id="status" role="status"></p><ul id="list"></ul><button id="more" hidden>Проверить ещё</button></section>
</main><script>
const slots = ${JSON.stringify(slots)};
const get = id => document.getElementById(id);
const app = window.Telegram?.WebApp;
function theme(){if(app?.colorScheme) document.documentElement.style.colorScheme=app.colorScheme}
theme();app?.onEvent('themeChanged',theme);app?.ready();app?.expand();
const dateAt = offset => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(Date.now()+offset*86400000);
slots.forEach((s,i)=>get('pair').add(new Option((i+1)+' пара · '+s,i+1)));
let offset=0, unknown=0, controller, buildingsReady=false;
function setNow(){
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
 const index=slots.findIndex(s=>clock<s.split('–')[1]);
 get('day').value=dateAt(index===-1?1:0);get('pair').value=String(index===-1?1:index+1);
}
function row(room){
 const li=document.createElement('li'), info=document.createElement('div'), title=document.createElement('b'), building=document.createElement('small'), capacity=document.createElement('span');
 title.textContent=room.name;building.textContent='Корпус · '+room.building;capacity.textContent=room.capacity?room.capacity+' мест':'Места —';
 info.append(title,building);
 if(get('pair').value==='any'){
   const times=document.createElement('small');
   times.textContent='Свободные пары: '+room.freePairs.join(', ');
   info.append(times);
 }
 li.append(info,capacity);return li;
}
async function search(reset=true){
 controller?.abort();controller=new AbortController();const signal=controller.signal;
 const more=get('more'), status=get('status'), day=get('day');
 if(reset){offset=0;unknown=0;get('list').replaceChildren()}
 more.hidden=true;day.min=dateAt(0);day.max=dateAt(6);
 get('today').setAttribute('aria-pressed',day.value===dateAt(0));get('tomorrow').setAttribute('aria-pressed',day.value===dateAt(1));
 if(!day.value||!day.validity.valid){status.textContent='Выбери дату на ближайшие семь дней.';return}
 status.textContent='Проверяем расписание…';
 try{
 const query=new URLSearchParams({date:day.value,pair:get('pair').value,building:get('building').value,min:get('min').value,order:get('order').value,offset});
 const response=await fetch('/api/rooms?'+query,{signal});
 if(!response.ok)throw Error();const data=await response.json();if(signal.aborted)return;
 if(!buildingsReady){for(const b of data.buildings)get('building').add(new Option(b,b));buildingsReady=true}
 get('list').append(...data.free.map(row));unknown+=data.unknown;offset+=data.checked;
 status.textContent='Проверено '+offset+' из '+data.total+'. '+(get('list').children.length?'Найдено: '+get('list').children.length+'.':'Свободные пока не найдены.')+(unknown?' Без данных: '+unknown+'.':'');
 more.textContent='Проверить ещё';more.hidden=offset>=data.total;
 }catch(error){if(signal.aborted)return;status.textContent='Не удалось загрузить расписание.';more.textContent='Повторить';more.hidden=false}
}
get('more').onclick=()=>search(false);
for(const id of ['day','pair','building','min','order'])get(id).onchange=()=>search();
get('today').onclick=()=>{get('day').value=dateAt(0);search()};
get('tomorrow').onclick=()=>{get('day').value=dateAt(1);search()};
get('now').onclick=()=>{setNow();search()};
get('day').value=dateAt(0);search();
</script></body></html>
`;
export default {async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(request.method==='GET'&&path==='/app') return new Response(appHTML,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  if(request.method==='GET'&&path==='/api/rooms'){
    const params=new URL(request.url).searchParams;
    const date=params.get('date'),pair=params.get('pair'),min=params.get('min'),offset=params.get('offset');
    const order=params.get('order')??'asc';
    if(!['asc','desc'].includes(order)||!Array.from({length:7},(_,i)=>today(i)).includes(date)||(pair!=='any'&&!/^[1-8]$/.test(pair))||!['0','15','30','50','100'].includes(min)||! /^\d{1,5}$/.test(offset)) return new Response(null,{status:400});
    try{return Response.json(await findRooms(date,pair,params.get('building')||'*',min,offset,order))}
    catch{return new Response(null,{status:503})}
  }
  if(request.method==='GET'&&path==='/') return new Response('ОСО · Поиск аудиторий. Откройте Telegram и отправьте /rooms.',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
  if(request.method!=='POST'||path!=='/telegram') return new Response(null,{status:404});
  if(!env.BOT_TOKEN||!env.WEBHOOK_SECRET||request.headers.get('X-Telegram-Bot-Api-Secret-Token')!==env.WEBHOOK_SECRET) return new Response(null,{status:403});
  const update=await request.json();
  ctx.waitUntil(handle(update,env.BOT_TOKEN,new URL(request.url).origin).catch(()=>console.error('Не удалось ответить в Telegram')));
  return new Response('OK');
}};
