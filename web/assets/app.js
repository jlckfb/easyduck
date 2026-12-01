const $=id=>document.getElementById(id);
const {t,error:translateError}=controlLocale;
// Theme state is shared with connection setup; it never sends control requests.
function setTheme(theme){
 const selected=theme==='day'?'day':'night';
 document.documentElement.dataset.theme=selected;
 renderTheme();
 try{localStorage.setItem('easyduck-theme',selected);}catch(_){}
}
function renderTheme(){
 const day=document.documentElement.dataset.theme==='day';
 $('theme-button').textContent=day?t('☾ 暗色'):t('☼ 亮色');
 $('theme-button').setAttribute('aria-pressed',String(day));
}
controlLocale.init($('control-language'),()=>{
 renderTheme();
 renderCall();
 renderNotice();
});
const appearanceParams = new URLSearchParams(location.search);
const requestedTheme = appearanceParams.get('theme');
if(['day','night'].includes(requestedTheme))setTheme(requestedTheme);
else try{setTheme(localStorage.getItem('easyduck-theme'));}catch(_){setTheme('night');}
document.addEventListener('easyduck-appearance',()=>{
 if(appearanceParams.get('nativeUi')!=='1')return;
 const appearance=new URLSearchParams({lang:controlLocale.language,theme:document.documentElement.dataset.theme});
 location.href='easyduck-ui://appearance?'+appearance;
});
$('theme-button').onclick=()=>{
 setTheme(document.documentElement.dataset.theme==='day'?'night':'day');
 document.dispatchEvent(new Event('easyduck-appearance'));
};
let statusBusy=false, commandRequest=null, commandPending=false, commandSequence=0;
const controlId=globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`;
let controlGeneration=null, webAllowed=false;
function resetInput(){keys.clear();cancelCall();for(const i of [0,3])$('head'+i).value=0;zero();}
$('use-web').onclick=async()=>{try{resetInput();await postCommand({twist:[0,0,0],head:[0,0,0,0],mouth:0});await post('control',{preference:'web'});}catch(e){showError(e);}};
$('use-pad').onclick=async()=>{try{resetInput();await post('control',{preference:'auto'});}catch(e){showError(e);}};
function releasePage(){return fetch('/api/release',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-Control-Id':controlId},body:'{}'}).catch(()=>{});}
async function post(path, body, {signal, sequence}={}){const headers={'Content-Type':'application/json','X-Control-Id':controlId};if(sequence!=null)headers['X-Control-Sequence']=String(sequence);const r=await fetch('/api/'+path,{method:'POST',headers,body:JSON.stringify(body),signal});const x=await r.json();if(!r.ok)throw new Error(x.detail||'请求未完成，请重试');return x;}
let noticeUntil=0,skillBusy=false,currentNotice=null;
function renderNotice(){
 if(Date.now()>noticeUntil||!currentNotice)return;
 const {message,error,values}=currentNotice;
 $('message').textContent=error?translateError(message):t(message,values?.action?{action:t(values.action)}:values);
 $('message').classList.toggle('error',error);
 $('message').title=error?message:'';
}
function notice(message,error=false,values){noticeUntil=Date.now()+4000;currentNotice={message,error,values};renderNotice();}
function showError(e){notice(e.message,true);}
async function setMode(mode){if(mode!=='off'&&!webAllowed)return;try{await post('mode',{mode});notice(mode==='off'?'已发送断力请求':mode==='hold'?'已发送默认站姿请求':'已发送开启行走请求');}catch(e){showError(e);}}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
document.querySelectorAll('[data-skill]').forEach(button=>button.onclick=async()=>{
 if(!webAllowed||skillBusy||button.disabled)return;
 skillBusy=true;
 const label=button.dataset.skill==='sit_toggle'?'坐下 / 起立':'捡物';button.disabled=true;
 try{zero();await post('skill',{skill:button.dataset.skill});notice('已发送{action}请求',false,{action:label});}catch(e){showError(e);}finally{skillBusy=false;}
});
$('head-zero').onclick=()=>{resetSticks[1]();for(const i of [0,3])$('head'+i).value=0;sendCommand();};
for(const input of document.querySelectorAll('#head-controls input'))input.oninput=()=>sendCommand();
$('speed').oninput=()=>{$('speed-value').textContent=$('speed').value+'%';updateMotion();sendCommand();};
$('stop').onclick=()=>{zero();setMode('off')};
const keys=new Set(), sticks={left:{x:0,y:0},right:{x:0,y:0}}, resetSticks=[];
let motion=[0,0,0];
const deadzone=v=>Math.abs(v)<.1?0:v;
function updateMotion(){
  const key=(a,b)=>keys.has(a)-keys.has(b);
  motion=[keys.has('w')||keys.has('s')?key('w','s')*.2:deadzone(sticks.left.y)*.4,
    0, keys.has('a')||keys.has('d')?key('a','d')*.5:deadzone(-sticks.left.x)];
  motion=motion.map(value=>value*Number($('speed').value)/100);
}
async function postCommand(body, request=new AbortController()){
  const timer=setTimeout(()=>request.abort(),500);
  try{return await post('command',body,{signal:request.signal,sequence:++commandSequence});}
  finally{clearTimeout(timer);}
}
async function sendCommand(priority=false){
  if(pageClosing)return;
  if(commandRequest&&!priority){commandPending=true;return;}
  const previous=commandRequest;
  const request=new AbortController();
  commandRequest=request;commandPending=false;
  previous?.abort();
  // The gateway squares vocal. Give the sound an audible start while the mouth ramps.
  const vocal=callHeld?Math.sqrt(callStartVolume+(1-callStartVolume)*callLevel):0;
  try{await postCommand({twist:[...motion],head:[+$('head0').value,-deadzone(sticks.right.y),-deadzone(sticks.right.x),+$('head3').value],mouth:callLevel*30,vocal},request);}
  catch(e){if(commandRequest===request&&e.name!=='AbortError')showError(e);}
  finally{
    if(commandRequest===request){
      commandRequest=null;
      if(commandPending)sendCommand();
    }
  }
}
function joystick(id,side){
  const zone=$(id),knob=zone.firstElementChild;
  let pointer=null;
  function reset(){
    const old=pointer;pointer=null;
    sticks[side]={x:0,y:0};knob.style.transform='translate(0px,0px)';
    if(old!==null&&zone.hasPointerCapture(old))zone.releasePointerCapture(old);
  }
  resetSticks.push(reset);
  function move(e){
    if(!webAllowed)return;
    const b=zone.getBoundingClientRect(),radius=(zone.clientWidth-knob.offsetWidth)/2;
    let dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
    const distance=Math.hypot(dx,dy);
    if(distance>radius){dx*=radius/distance;dy*=radius/distance;}
    knob.style.transform=`translate(${dx}px,${dy}px)`;
    sticks[side]={x:dx/radius,y:-dy/radius};updateMotion();
  }
  zone.onpointerdown=e=>{if(!webAllowed||pointer!==null||e.button!==0)return;e.preventDefault();pointer=e.pointerId;zone.setPointerCapture(pointer);move(e);sendCommand();};
  zone.onpointermove=e=>{if(e.pointerId===pointer)move(e);};
  const release=e=>{if(e.pointerId!==pointer)return;reset();updateMotion();sendCommand(true);};
  zone.onpointerup=zone.onpointercancel=zone.onlostpointercapture=release;
}
joystick('joy-left','left');joystick('joy-right','right');
function zero(){cancelCall();keys.clear();resetSticks.forEach(reset=>reset());updateMotion();sendCommand(true);}
const callStartVolume=.8;
let callPointer=null,callHeld=false,callLevel=0,callTick=performance.now();
function renderCall(){
 $('call').setAttribute('aria-pressed',String(callHeld));
 $('call').style.setProperty('--call-level',`${Math.round(callLevel*100)}%`);
 $('call-level').textContent=callLevel>0?`${callHeld?t('鸣叫'):t('回落中')} ${Math.round(callLevel*100)}%`:t('按得越久，叫声越响');
}
function startCall(){
 callHeld=true;callTick=performance.now();
 renderCall();sendCommand(true);
}
function releaseCall(){
 const id=callPointer;callPointer=null;callHeld=false;callLevel=0;
 if(id!==null&&$('call').hasPointerCapture(id))$('call').releasePointerCapture(id);
 renderCall();sendCommand(true);
}
function cancelCall(){callHeld=false;callLevel=0;const id=callPointer;callPointer=null;
 if(id!==null&&$('call').hasPointerCapture(id))$('call').releasePointerCapture(id);renderCall();}
$('call').onpointerdown=e=>{if(!webAllowed||callPointer!==null||e.button!==0)return;e.preventDefault();callPointer=e.pointerId;$('call').setPointerCapture(e.pointerId);startCall();};
$('call').onpointerup=$('call').onpointercancel=$('call').onlostpointercapture=e=>{if(e.pointerId===callPointer)releaseCall();};
$('call').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&webAllowed&&!e.repeat){e.preventDefault();startCall();}};
$('call').onkeyup=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();releaseCall();}};
$('call').onblur=()=>{if(callHeld)releaseCall();};
setInterval(()=>{const now=performance.now(),dt=Math.min((now-callTick)/1000,.1);callTick=now;
 if(!webAllowed){if(callLevel||callHeld)cancelCall();return;}
 const next=callHeld?Math.min(1,callLevel+dt/.35):Math.max(0,callLevel-dt/.45);
 if(next!==callLevel){callLevel=next;renderCall();sendCommand();}
},50);
function keyCommand(){updateMotion();sendCommand();}
window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(e.target.tagName)||e.target.isContentEditable)return;if(e.code==='Space'){e.preventDefault();$('stop').click();return;}const k=e.key.toLowerCase();if(webAllowed&&'wasd'.includes(k)&&k.length===1){e.preventDefault();keys.add(k);keyCommand();}});
window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();if(keys.delete(k)){updateMotion();sendCommand(true);}});
window.addEventListener('blur',()=>{keys.clear();zero();});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){zero();closeStatusStream();}
  else openStatusStream();
});
let controlSocket=null,pageClosing=false;
function connectControl(){
  if(pageClosing)return;
  const scheme=location.protocol==='https:'?'wss:':'ws:';
  const socket=new WebSocket(`${scheme}//${location.host}/api/connection?client=${encodeURIComponent(controlId)}`);
  controlSocket=socket;
  socket.onclose=()=>{if(!pageClosing&&controlSocket===socket)setTimeout(connectControl,500);};
}
window.addEventListener('pagehide',()=>{pageClosing=true;closeStatusStream();releasePage();controlSocket?.close();});
window.addEventListener('pageshow',()=>{if(pageClosing){pageClosing=false;connectControl();openStatusStream();}});
connectControl();
setInterval(()=>{if(!pageClosing&&!document.hidden&&!commandRequest)sendCommand();},50);
let statusStream=null, streamedStatus=null, streamedAt=-Infinity;
function openStatusStream(){
  if(pageClosing||document.hidden||statusStream||typeof EventSource!=='function')return;
  const source=new EventSource(`/api/status-stream?client=${encodeURIComponent(controlId)}`);
  statusStream=source;
  source.onmessage=event=>{
    if(source!==statusStream)return;
    streamedStatus=JSON.parse(event.data);
    streamedAt=performance.now();
  };
}
function closeStatusStream(){
  statusStream?.close();
  statusStream=null;streamedStatus=null;streamedAt=-Infinity;
}
openStatusStream();
// Display only telemetry fields provided by robotd.
// Missing counters or per-servo torque remain unknown.
setInterval(async()=>{if(statusBusy||document.hidden)return;statusBusy=true;
const statusAbort=new AbortController(),statusTimer=setTimeout(()=>statusAbort.abort(),2500);
try{
let s=streamedStatus;
if(!s||performance.now()-streamedAt>1000){
  const r=await fetch('/api/status',{headers:{'X-Control-Id':controlId},signal:statusAbort.signal});
  if(!r.ok)throw new Error('机器人状态读取失败，请检查连接');
  s=await r.json();
}
const fresh=s.feedback_age_ms!=null&&s.feedback_age_ms<1500&&!s.connection_error;
const control=s.control||{};
if(controlGeneration!==control.generation){resetInput();controlGeneration=control.generation;}
webAllowed=fresh&&control.owner==='web'&&control.ready&&s.this_page;
$('control-owner').textContent=control.owner==='pad'?t('手柄'):control.owner==='web'?t('网页'):t('等待连接');
$('pad-connection').textContent=control.pad_connected?t('已连接'):t('未连接');
$('control-rule').textContent=(control.preference==='web'?t('已指定网页'):t('手柄优先'))+(control.ready?'':t(' · 等待控制归零'));
for(const b of document.querySelectorAll('[data-mode]'))if(b.dataset.mode!=='shadow')b.disabled=!webAllowed;
for(const input of document.querySelectorAll('#head-controls input'))input.disabled=!webAllowed;
const fmt=(n,d=1)=>typeof n==='number'?n.toFixed(d):'—';
const modeLabel={off:t('最近请求：断力'),hold:t('最近请求：默认站姿'),policy:t('最近请求：行走'),robotd:t('正在查看主控状态')};
$('rx').textContent=fmt(s.feedback_hz)+' Hz';$('rl').textContent=fmt(s.loop_hz)+' Hz';
$('imu').textContent=s.imu_ok==null?t('未知'):s.imu_ok?t('就绪'):t('未就绪');
$('mode').textContent=modeLabel[s.mode]||s.mode;
$('online-dot').classList.toggle('online',fresh);$('connection-label').textContent=fresh?t('机器人在线'):t('状态未就绪');
const phase=s.state?.policy;
// A running posture/pick/recovery is still an enabled policy. Older daemons
// lack the gate field; only infer enabled from phases that actually run a model.
const policyEnabled=typeof s.enabled==='boolean'?s.enabled:['xgo_walk','xgo_sit','xgo_rise','xgo_pick','xgo_getup','xgo_default_pose'].includes(phase);
const driveButton=document.querySelector('[data-mode=policy]');driveButton.querySelector('b').textContent=policyEnabled?t('行走已开启'):t('开启行走');driveButton.disabled=!webAllowed||policyEnabled;
const phases={xgo_off:t('策略已关闭'),xgo_hold:t('保持姿态'),held:t('保持姿态'),stand:t('站姿'),xgo_walk:t('行走模式'),xgo_getup:t('倒地恢复中'),xgo_default_pose:t('准备起身'),xgo_sit:t('坐姿'),xgo_rise:t('起立／站姿保持'),xgo_pick:t('捡物中'),xgo_roulade:t('滚翻中'),xgo_jump:t('跳跃中'),limp:t('已断力')};
$('robot-phase').textContent=phases[phase]||(phase?t('其他状态'):t('等待读取状态'));
const voltage=s.health?.battery?.volts;
const percent=s.health?.battery?.percent;
$('battery').textContent=typeof percent==='number'?Math.round(percent)+'%':typeof voltage==='number'?voltage.toFixed(2)+' V':'—';$('battery').title=typeof voltage==='number'?voltage.toFixed(2)+' V':'';
$('control-guide').textContent=webAllowed?t('网页已接管，可以操作'):control.owner==='pad'?t('手柄正在控制'):t('点击「用网页控制」开始');
$('use-web').disabled=webAllowed;$('use-pad').disabled=control.preference==='auto';
for(const zone of document.querySelectorAll('.joy'))zone.setAttribute('aria-disabled',String(!webAllowed));
$('call').disabled=!webAllowed;$('speed').disabled=!webAllowed;$('head-zero').disabled=!webAllowed;
if(Date.now()>noticeUntil){$('message').textContent=(s.last_error?translateError(s.last_error):'')||(webAllowed?t('摇杆松手停止移动；动作按钮按一次执行一次。'):t('网页未接管，摇杆与动作按钮暂不可用。'));$('message').title=s.last_error||'';$('message').classList.toggle('error',!!s.last_error);}
for(const button of document.querySelectorAll('[data-skill]')){button.hidden=!s.models?.[button.dataset.model];button.disabled=skillBusy||!webAllowed||!policyEnabled||phase!=='xgo_walk'&&!(button.dataset.skill==='sit_toggle'&&['xgo_sit','xgo_rise'].includes(phase))&&!(button.dataset.skill==='ground_pick'&&phase==='xgo_rise');}


const state=s.state||{},recovery=s.recovery||{};
$('recovery-phase').textContent=state.policy||'—';$('active-model').textContent=s.active_model||'—';
$('tilt-angle').textContent=recovery.angle_deg==null?'—':fmt(recovery.angle_deg)+'°';
$('recovery-timer').textContent=state.policy==='xgo_default_pose'?t('原版默认姿态保持 1 秒'):state.policy==='xgo_getup'?t('原版倒地恢复'):state.policy==='xgo_pick'?t('原版 4 秒捡物周期'):'—';
for(const [id,values]of [['gyro-values',s.gyro],['gravity-values',s.gravity]])$(id).textContent=values?values.map(x=>x.toFixed(3)).join(' / '):'—';
$('command-health').textContent=t('请求 {requested} · 应用 {applied} · 限制 {limits}',{
 requested:(state.move?.requested||[]).map(x=>fmt(x,3)).join(' / '),
 applied:(state.move?.applied||[]).map(x=>fmt(x,3)).join(' / '),
 limits:(state.move?.limited_by||[]).join(', ')||t('无')
});
if(s.angles)$('joints').innerHTML=s.motors.map((id,i)=>`<tr><td>${id}</td><td>${fmt(s.angles[i])}</td><td>${fmt(s.targets[i])}</td></tr>`).join('');
$('runtime-log').textContent=s.recent_log||t('暂无日志');
const cal=s.calibration||{},calTime=t=>t==null?'—':new Date(t*1000).toLocaleString(controlLocale.language,{hour12:false});
const calLabel={applied:t('已生效（推断）'),pending_restart:t('已保存，待重启robotd生效'),unsupported:t('当前robotd不读网页标定'),unknown:t('未知')}[cal.state]||t('未知');
$('calibration-status').textContent=t('标定状态：{status} · 文件 {file} · 保存于 {saved}（修改 {modified}） · robotd {daemon} 启动于 {started}{error}。robotd不记录已加载哪份标定，“已生效”按文件修改时间早于robotd启动时间推断。',{
 status:calLabel,file:cal.file_sha256||'—',saved:cal.saved_at||'—',modified:calTime(cal.file_mtime),
 daemon:(cal.robotd_sha256||'—').slice(0,8),started:calTime(cal.robotd_started),
 error:cal.error?' · '+translateError(cal.error):''
});
$('calibration-status').className=cal.state==='applied'?'hint':'warn';
}catch(e){webAllowed=false;resetInput();$('online-dot').classList.remove('online');$('connection-label').textContent=t('连接中断');$('control-guide').textContent=t('等待机器人重新连接');for(const b of document.querySelectorAll('[data-mode],[data-skill],#call'))b.disabled=true;showError(e.name==='AbortError'?new Error('机器人状态读取超时，请检查连接'):e);}finally{clearTimeout(statusTimer);statusBusy=false;}},250);

function navigationURL(target){
 const url=new URL('/navigate',location.href);url.port=document.querySelector('meta[name="setup-port"]').content;url.searchParams.set('target',target);url.searchParams.set('source','control');url.searchParams.set('lang',controlLocale.language);return url.href;
}
for(const [id,target] of [['nav-settings','setup'],['nav-calibration','calibration']]){
 const link=$(id);link.href=navigationURL(target);
 link.onclick=async event=>{event.preventDefault();if(pageClosing)return;let destination;try{destination=await window.easyduckNavigation(link.href);}catch(error){showError(error);return;}pageClosing=true;cancelCall();keys.clear();resetSticks.forEach(reset=>reset());updateMotion();await releasePage();controlSocket?.close();location.assign(destination);};
}
