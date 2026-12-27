'use strict';
const $=id=>document.getElementById(id);
const stemBase='assets/audio/';
const stemFiles=[
 ['Kick','DRUMS','kick.mp3'],
 ['Breakbeat','DRUMS','breakbeat.mp3'],
 ['Hi-hats','DRUMS','hats.mp3'],
 ['Synth bass','LOW END','bass.mp3'],
 ['Melody pad','HARMONY','pad.mp3'],
 ['Minilogue synth','SYNTHS','minilogue.mp3']
];
const specs=stemFiles.map(x=>[x[0],x[1]]);

const defaults=[78,68,52,68,46,52], sends=[0,4,2,0,16,12];
const S=specs.map((n,i)=>({name:n[0],vol:defaults[i],trim:0,pan:[0,0,0,0,-12,12][i],freq:180,gain:0,q:1.2,lowGain:0,highGain:0,threshold:-24,ratio:2.5,attack:12,release:160,send:sends[i],mute:false,solo:false,auto:false}));
let ac=null,buffs=[],nodes=[],sources=[],playing=false,raf=0,started=0,duration=8*4*60/112,bypass=false,xp=0,done={},sc=false,depth=4,rel=180;
try{const progress=JSON.parse(localStorage.getItem('studio-zero-progress')||'null');if(progress&&Number.isFinite(progress.xp)){xp=Math.max(0,progress.xp);done=progress.done&&typeof progress.done==='object'?progress.done:{}}}catch{}
function rank(){return xp>=900?'ELITE':xp>=650?'MASTER':xp>=450?'LEAD':xp>=300?'SENIOR':xp>=180?'MIX':xp>=90?'JUNIOR':xp>=30?'ASSISTANT':'TRAINEE'}
function hud(){ $('xp').textContent=String(xp).padStart(3,'0');$('rank').textContent=rank();try{localStorage.setItem('studio-zero-progress',JSON.stringify({xp,done}))}catch{} }
async function makeAudio(){
 const loaded=await Promise.all(stemFiles.map(async (item,index)=>{
  const url=stemBase+item[2];
  $('status').textContent='LOADING STEM '+(index+1)+' / '+stemFiles.length+' · '+item[0].toUpperCase();
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw new Error('Could not load '+item[0]+' stem (HTTP '+response.status+').');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength<4096)throw new Error(item[0]+' stem is unexpectedly small ('+bytes.byteLength+' bytes).');
  let buffer;
  try{buffer=await ac.decodeAudioData(bytes.slice(0))}catch(e){throw new Error(item[0]+' decode failed: '+e.message)}
  let sum=0,count=0,peak=0;
  for(let ch=0;ch<buffer.numberOfChannels;ch++){const data=buffer.getChannelData(ch),stride=Math.max(1,Math.floor(data.length/120000));for(let n=0;n<data.length;n+=stride){const v=data[n];sum+=v*v;peak=Math.max(peak,Math.abs(v));count++}}
  const rms=count?Math.sqrt(sum/count):0;
  if(!Number.isFinite(rms)||rms<0.00001||peak<0.0001)throw new Error(item[0]+' decoded but appears silent (RMS '+rms.toFixed(6)+', peak '+peak.toFixed(6)+').');
  return {buffer,report:{name:item[0],bytes:bytes.byteLength,duration:buffer.duration.toFixed(2),channels:buffer.numberOfChannels,sampleRate:buffer.sampleRate,rms:rms.toFixed(5),peak:peak.toFixed(4)}};
 }));
 const maxLength=Math.max(...loaded.map(x=>x.buffer.duration));
 duration=maxLength;
 window._sz.audioReport=loaded.map(x=>x.report);
 return loaded.map(x=>x.buffer);
}
function card(s,i){
const control=(k,l,min,max,step,suf)=>'<div class="ctrl '+(['pan','lowGain','gain','highGain'].includes(k)?'dial-ctrl':'')+'"><label>'+l+' <output>'+s[k]+suf+'</output></label>'+(['pan','lowGain','gain','highGain'].includes(k)?'<div class="dial"><i></i><input class="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+s[k]+'"></div>':'<input class="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+s[k]+'">')+'</div>';
return '<article class="track" data-track="'+i+'"><div class="track-top"><div class="track-name"><span class="channel-number">0'+(i+1)+'</span>'+s.name+'<em>'+specs[i][1]+'</em></div><div class="track-buttons"><button class="tinybtn mute">M</button><button class="tinybtn solo">S</button></div></div><div class="peak-label">PEAK <output class="peak-value">−∞ dBFS</output></div><div class="peak-meter"><i></i></div><div class="track-controls">'+control('vol','LEVEL',0,100,1,'%')+'<div class="dial-row">'+control('pan','PAN',-100,100,1,'')+'</div><div class="eq-label">3-BAND EQUALISER</div><div class="dial-row">'+control('lowGain','LOW',-12,12,.5,' dB')+control('gain','MID',-12,12,.5,' dB')+control('highGain','HIGH',-12,12,.5,' dB')+'</div><details class="advanced"><summary>ADVANCED CHANNEL</summary><div class="advanced-grid">'+control('trim','INPUT',-24,12,.5,' dB')+control('freq','MID FREQ',40,12000,1,' Hz')+control('q','MID Q',.3,8,.1,'')+control('threshold','COMP THRESH',-50,0,1,' dB')+control('ratio','COMP RATIO',1,10,.5,':1')+control('attack','ATTACK',1,100,1,' ms')+control('release','RELEASE',20,600,1,' ms')+control('send','ROOM SEND',0,40,1,'%')+'</div><div class="eq-wrap"><span>MID EQ CURVE · OPEN ADVANCED TO EDIT</span><canvas class="eq-plot" width="360" height="110"></canvas></div><label class="automation"><input type="checkbox" class="auto"> ENABLE 8-BAR FADE</label><div class="gr-meter"><i></i></div><small class="gr-value">0.0 dB GR</small></details></div></article>';
}
function audible(i){let any=S.some(s=>s.solo);return !S[i].mute&&(!any||S[i].solo)}
function draw(c,s){let x=c.getContext('2d'),w=c.width,h=c.height;x.fillStyle='#101831';x.fillRect(0,0,w,h);x.strokeStyle='#34466d';for(let j=1;j<6;j++){x.beginPath();x.moveTo(j*w/6,0);x.lineTo(j*w/6,h);x.stroke()}x.strokeStyle='#8ee6a5';x.beginPath();for(let a=0;a<w;a++){let f=40*Math.pow(300, a/w),y=h/2-s.gain*Math.exp(-Math.pow(Math.log(f/s.freq),2)/.42)*(h/28);a?x.lineTo(a,y):x.moveTo(a,y)}x.stroke();x.fillStyle='#f8df72';x.beginPath();x.arc(Math.log(s.freq/40)/Math.log(300)*w,h/2-s.gain*h/28,5,0,7);x.fill()}
function render(){ $('tracks').innerHTML=S.map(card).join('');document.querySelectorAll('.track').forEach(el=>{let i=+el.dataset.track,s=S[i];el.querySelectorAll('.dial').forEach(d=>{const input=d.querySelector('input');d.style.setProperty('--angle',(-135+(+input.value-(+input.min))/(+input.max- +input.min)*270)+'deg');const set=e=>{let r=d.getBoundingClientRect(),a=Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2))*180/Math.PI+90;a=Math.max(-135,Math.min(135,a));input.value=(+input.min+(a+135)/270*(+input.max- +input.min)).toFixed(1);input.dispatchEvent(new Event('input',{bubbles:true}))};d.onpointerdown=e=>{e.preventDefault();d.setPointerCapture(e.pointerId);set(e)};d.onpointermove=e=>{if(d.hasPointerCapture(e.pointerId))set(e)}});for(let k of ['trim','vol','pan','freq','gain','q','lowGain','highGain','threshold','ratio','attack','release','send'])el.querySelector('.'+k).oninput=e=>{s[k]=+e.target.value;let suffix={vol:'%',send:'%',freq:' Hz',gain:' dB',lowGain:' dB',highGain:' dB',threshold:' dB',ratio:':1',attack:' ms',release:' ms'}[k]||'';e.target.closest('.ctrl').querySelector('output').textContent=s[k]+suffix;if(e.target.closest('.dial'))e.target.closest('.dial').style.setProperty('--angle',(-135+(+e.target.value-(+e.target.min))/(+e.target.max-(+e.target.min))*270)+'deg');draw(el.querySelector('canvas'),s);apply()};let c=el.querySelector('canvas'),drag=false;draw(c,s);let move=e=>{let r=c.getBoundingClientRect();s.freq=Math.round(40*Math.pow(300,Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))));s.gain=Math.round((.5-(e.clientY-r.top)/r.height)*24*2)/2;el.querySelector('.freq').value=s.freq;el.querySelector('.gain').value=s.gain;el.querySelector('.freq').parentNode.querySelector('output').textContent=s.freq+' Hz';el.querySelector('.gain').parentNode.querySelector('output').textContent=s.gain+' dB';draw(c,s);apply()};c.onpointerdown=e=>{drag=true;c.setPointerCapture(e.pointerId);move(e)};c.onpointermove=e=>{if(drag)move(e)};c.onpointerup=()=>drag=false;el.querySelector('.auto').onchange=e=>s.auto=e.target.checked;el.querySelector('.mute').onclick=e=>{s.mute=!s.mute;e.target.classList.toggle('active',s.mute);apply()};el.querySelector('.solo').onclick=e=>{s.solo=!s.solo;e.target.classList.toggle('active',s.solo);apply()}})}
render();
function setup(){if(ac&&nodes.length===S.length&&window._sz&&window._sz.master)return;const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)throw new Error('This browser does not support Web Audio.');if(!ac)ac=new AudioCtx();let master=ac.createGain(),an=ac.createAnalyser(),conv=ac.createConvolver(),wet=ac.createGain(),ir=ac.createBuffer(2,ac.sampleRate,ac.sampleRate);for(let c=0;c<2;c++){let d=ir.getChannelData(c);for(let n=0;n<d.length;n++)d[n]=(Math.random()*2-1)*Math.pow(1-n/d.length,3)}conv.buffer=ir;wet.gain.value=.08;conv.connect(wet);wet.connect(master);an.fftSize=256;master.gain.value=+$('master').value/100;master.connect(ac.destination);master.connect(an);window._sz={master,wet,an,peakDb:Array(6).fill(-Infinity),metered:false};nodes=S.map(()=>{let input=ac.createGain(),lo=ac.createBiquadFilter(),eq=ac.createBiquadFilter(),hi=ac.createBiquadFilter(),comp=ac.createDynamicsCompressor(),scGain=ac.createGain(),pan=ac.createStereoPanner(),gain=ac.createGain(),meter=ac.createAnalyser(),send=ac.createGain();lo.type='lowshelf';lo.frequency.value=120;eq.type='peaking';hi.type='highshelf';hi.frequency.value=7000;input.connect(lo);lo.connect(eq);eq.connect(hi);hi.connect(comp);comp.connect(scGain);scGain.connect(meter);meter.fftSize=256;meter.connect(pan);pan.connect(gain);gain.connect(master);pan.connect(send);send.connect(conv);return{input,lo,eq,hi,comp,scGain,pan,gain,meter,send}});apply();$('status').textContent='READY · LITHIUM STEM SESSION · 112 BPM · D MINOR'}
function apply(){if(!ac)return;S.forEach((s,i)=>{let n=nodes[i],t=ac.currentTime;n.input.gain.setTargetAtTime(Math.pow(10,s.trim/20),t,.02);n.gain.gain.setTargetAtTime(audible(i)?s.vol/100:0,t,.02);n.pan.pan.setTargetAtTime(s.pan/100,t,.02);n.eq.frequency.setTargetAtTime(s.freq,t,.02);n.eq.gain.setTargetAtTime((bypass||(i===4&&eqLabBypass))?0:s.gain,t,.02);n.eq.Q.setTargetAtTime(s.q,t,.02);n.lo.gain.setTargetAtTime(bypass?0:s.lowGain,t,.02);n.hi.gain.setTargetAtTime(bypass?0:s.highGain,t,.02);n.comp.threshold.setTargetAtTime(bypass?0:s.threshold,t,.02);n.comp.ratio.setTargetAtTime(bypass?1:s.ratio,t,.02);n.comp.attack.setTargetAtTime(s.attack/1000,t,.02);n.comp.release.setTargetAtTime(s.release/1000,t,.02);n.send.gain.setTargetAtTime(s.send/100,t,.02);if(i===3&&!sc)n.scGain.gain.setTargetAtTime(1,t,.02)})}

function sidechainCurve(){const kick=buffs[0].getChannelData(0),rate=buffs[0].sampleRate,points= Math.ceil(duration*100)+1,curve=new Float32Array(points);let env=0,release=Math.exp(-1/(Math.max(.06,rel/1000)*100));for(let i=0;i<points;i++){let pos=Math.min(kick.length-1,Math.floor(i*rate/100)),peak=0;for(let j=0;j<Math.max(1,Math.floor(rate/100));j++)peak=Math.max(peak,Math.abs(kick[Math.min(kick.length-1,pos+j)]));env=Math.max(peak,env*release);let amount=sc?depth:0;curve[i]=Math.pow(10,-(amount*env/20));}return curve}
function scheduleSidechain(when){if(!ac||!nodes[3])return;let p=nodes[3].scGain.gain;p.cancelScheduledValues(when);p.setValueAtTime(1,when);if(sc)p.setValueCurveAtTime(sidechainCurve(),when,duration);else p.setValueAtTime(1,when)}
function stop(){playing=false;sources.forEach(x=>{try{x.stop()}catch{}});sources=[];cancelAnimationFrame(raf);$('play').textContent='▶ PLAY SESSION';$('master-meter').style.width='0%';$('playhead').style.width='0%'}
function tick(){if(!playing)return;let t=Math.min(duration,ac.currentTime-started);document.querySelectorAll('.track').forEach((el,i)=>{let n=nodes[i],red=Math.max(0,-n.comp.reduction),bar=el.querySelector('.gr-meter i');bar.style.width=Math.min(100,red/24*100)+'%';el.querySelector('.gr-value').textContent=red.toFixed(1)+' dB';let data=new Float32Array(n.meter.fftSize);n.meter.getFloatTimeDomainData(data);let peak=0;for(let v of data)peak=Math.max(peak,Math.abs(v));let db=peak>0?20*Math.log10(peak):-Infinity;window._sz.peakDb[i]=db;window._sz.metered=true;el.querySelector('.peak-value').textContent=Number.isFinite(db)?db.toFixed(1)+' dBFS':'−∞ dBFS';el.querySelector('.peak-meter i').style.width=Math.min(100,Math.max(0,(db+60)/60*100))+'%';el.querySelector('.peak-meter i').classList.toggle('clipping',db>=-1)});$('time-readout').textContent='00:'+String(Math.floor(t)).padStart(2,'0')+' / 00:'+String(Math.ceil(duration)).padStart(2,'0');$('playhead').style.width=t/duration*100+'%';let a=new Uint8Array(window._sz.an.frequencyBinCount);window._sz.an.getByteTimeDomainData(a);let rms=Math.sqrt(a.reduce((v,n)=>v+Math.pow((n-128)/128,2),0)/a.length);$('master-meter').style.width=Math.min(100,rms*260)+'%';window._sz.lastMasterRms=rms;window._sz.lastMasterDb=rms>0?20*Math.log10(rms):-Infinity;if(t>1.5&&rms<0.00003&&!window._sz.silentWarning){window._sz.silentWarning=true;$('status').textContent='DIAGNOSTIC WARNING · MASTER OUTPUT IS SILENT · CONTEXT '+ac.state.toUpperCase()+' · CHECK CHANNEL PEAKS';}raf=requestAnimationFrame(tick);if(t>=duration)stop()}
async function play(){setup();await ac.resume();if(ac.state!=='running')throw new Error('Audio is not running. Tap the audio check, then allow sound in your browser.');if(!buffs.length){$('status').textContent='LOADING ORIGINAL LITHIUM INSTRUMENT STEMS…';await new Promise(resolve=>requestAnimationFrame(()=>resolve()));buffs=await makeAudio()}stop();sources=buffs.map((b,i)=>{let s=ac.createBufferSource();s.buffer=b;s.connect(nodes[i].input);s.start();if(S[i].auto){nodes[i].gain.gain.setValueAtTime(0,ac.currentTime);nodes[i].gain.gain.linearRampToValueAtTime(audible(i)?S[i].vol/100:0,Math.min(5,b.duration*.3))}return s});started=ac.currentTime;playing=true;scheduleSidechain(started);$('play').textContent='Ⅱ PLAYING';$('status').textContent='AUDIO RUNNING · '+ac.state.toUpperCase()+' · '+buffs.length+' STEMS DECODED · '+(window._sz.audioReport||[]).map(x=>x.name+': '+x.rms).join(' | ');tick()}
$('play').onclick=()=>play().catch(e=>$('status').textContent='AUDIO ERROR · '+e.message);$('stop').onclick=stop;
$('master').oninput=e=>{$('master-val').textContent=e.target.value+'%';if(ac)window._sz.master.gain.value=e.target.value/100};
$('room').oninput=e=>{$('room-val').textContent=e.target.value+'%';if(ac)window._sz.wet.gain.value=e.target.value/100};
$('ab').onclick=()=>{bypass=!bypass;$('ab').textContent=bypass?'A/B · BYPASSED':'A/B · PROCESSED';$('ab').classList.toggle('active',bypass);apply()};
$('reset').onclick=()=>{stop();S.forEach((s,i)=>Object.assign(s,{vol:defaults[i],trim:0,pan:0,freq:180,gain:0,q:1.2,lowGain:0,highGain:0,threshold:-24,ratio:2.5,attack:12,release:160,send:sends[i],mute:false,solo:false,auto:false}));$('master').value=80;$('room').value=8;$('master-val').textContent='80%';$('room-val').textContent='8%';eqLabBypass=false;render();apply();syncEqLab()};
$('export-mix').onclick=async()=>{let b=$('export-mix');b.disabled=true;b.textContent='RENDERING…';try{setup();if(!buffs.length)buffs=await makeAudio();let rate=48000,off=new OfflineAudioContext(2,rate*duration,rate),out=off.createGain();out.gain.value=+$('master').value/100;out.connect(off.destination);let any=S.some(s=>s.solo);S.forEach((s,i)=>{let src=off.createBufferSource(),trim=off.createGain(),lo=off.createBiquadFilter(),eq=off.createBiquadFilter(),hi=off.createBiquadFilter(),comp=off.createDynamicsCompressor(),duck=off.createGain(),pan=off.createStereoPanner(),gain=off.createGain();src.buffer=buffs[i];trim.gain.value=Math.pow(10,s.trim/20);lo.type='lowshelf';lo.frequency.value=120;lo.gain.value=bypass?0:s.lowGain;eq.type='peaking';eq.frequency.value=s.freq;eq.Q.value=s.q;eq.gain.value=(bypass||(i===4&&eqLabBypass))?0:s.gain;hi.type='highshelf';hi.frequency.value=7000;hi.gain.value=bypass?0:s.highGain;comp.threshold.value=bypass?0:s.threshold;comp.ratio.value=bypass?1:s.ratio;comp.attack.value=s.attack/1000;comp.release.value=s.release/1000;pan.pan.value=s.pan/100;gain.gain.value=!s.mute&&(!any||s.solo)?s.vol/100:0;src.connect(trim);trim.connect(lo);lo.connect(eq);eq.connect(hi);hi.connect(comp);comp.connect(duck);if(i===3&&sc)duck.gain.setValueCurveAtTime(sidechainCurve(),0,duration);duck.connect(pan);pan.connect(gain);gain.connect(out);src.start()});let buf=await off.startRendering(),ch=2,len=buf.length,ab=new ArrayBuffer(44+len*ch*2),v=new DataView(ab),str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+len*4,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,len*4,true);let p=44;for(let i=0;i<len;i++)for(let c=0;c<2;c++){let x=Math.max(-1,Math.min(1,buf.getChannelData(c)[i]));v.setInt16(p,x<0?x*32768:x*32767,true);p+=2}let url=URL.createObjectURL(new Blob([ab],{type:'audio/wav'})),a=document.createElement('a');a.href=url;a.download='studio-zero-lithium-mix.wav';a.click();URL.revokeObjectURL(url);$('status').textContent='LITHIUM MIX EXPORTED · 48 kHz · 16-BIT STEREO WAV'}catch(e){$('status').textContent='EXPORT ERROR · '+e.message}finally{b.disabled=false;b.textContent='↓ EXPORT MIX WAV'}};
document.querySelectorAll('.check').forEach(b=>b.onclick=()=>{let id=b.dataset.mission,ok=id==='balance'?S[0].vol>=55&&S[0].vol<=90&&Math.abs(S[0].vol-S[3].vol)<=35:id==='eq'?S[3].gain<=-1&&S[3].gain>=-5:id==='space'?S[4].send>=8&&S[5].send>=6&&S[0].send<=5:id==='auto'?S.some(s=>s.auto):sc&&depth>=2&&depth<=10&&rel>=80&&rel<=350;let out=$('result-'+id),awarded=false;if(ok&&!done[id]){done[id]=true;xp+=50;awarded=true;hud()}out.textContent=ok?'✓ Mission complete · '+(awarded?'50 XP awarded':'already completed'):'↻ Adjust the mix and try again.';b.textContent=ok?'✓ COMPLETED':'CHECK AGAIN'});
function wavBlob(buffer){const channels=buffer.numberOfChannels,rate=buffer.sampleRate,len=buffer.length,ab=new ArrayBuffer(44+len*channels*2),v=new DataView(ab),str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+len*channels*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,len*channels*2,true);let p=44;for(let i=0;i<len;i++)for(let c=0;c<channels;c++){let x=Math.max(-1,Math.min(1,buffer.getChannelData(c)[i]));v.setInt16(p,x<0?x*32768:x*32767,true);p+=2}return new Blob([ab],{type:'audio/wav'})}
$('download-stems').onclick=async()=>{try{setup();if(!buffs.length)buffs=await makeAudio();specs.forEach((sp,i)=>{let a=document.createElement('a'),url=URL.createObjectURL(wavBlob(buffs[i]));a.href=url;a.download='studio-zero-'+sp[0].toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.wav';a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)});$('status').textContent='SIX LITHIUM INSTRUMENT STEMS EXPORTED · 48 kHz · 16-BIT MONO WAV'}catch(e){$('status').textContent='STEM EXPORT ERROR · '+e.message}};
render();hud();$('status').textContent='READY · LITHIUM SESSION · LOADS SIX ORIGINAL MULTITRACK STEMS ON PLAY';

/* WORLD 01 — guided listening lesson */
const lessonSteps=[
{tag:'STEP 1 OF 4 · LISTEN',title:'Listen to the complete arrangement',body:'Press play. Don’t touch a control yet. Listen for the kick transient, the bass sustain, and whether the low end feels steady or crowded. This is your reference point.',note:'A fader balance is a musical decision. There is no universal correct kick-to-bass level; the arrangement, sound selection and genre determine the relationship.',actions:[['lesson-play','▶ PLAY FULL MIX'],['lesson-next','NEXT STEP →']]},
{tag:'STEP 2 OF 4 · ISOLATE',title:'Separate the two low-end roles',body:'Audition the kick alone, then the bass alone, then both together. The kick usually provides the short rhythmic impact; the bass provides sustained pitch and weight. Listen for what each contributes before judging their balance.',note:'Solo is a diagnostic tool, not the final listening environment. Always return to the full arrangement before making a decision.',actions:[['lesson-kick','KICK ONLY'],['lesson-bass','BASS ONLY'],['lesson-both','KICK + BASS'],['lesson-next','NEXT STEP →']]},
{tag:'STEP 3 OF 4 · BALANCE',title:'Build the relationship in context',body:'Return to the full mix. Adjust the kick and bass faders in small moves. Listen at a comfortable, relatively quiet level. Aim for a clear rhythmic foundation where neither part masks the other.',note:'Do not chase a preset number. A good balance is one where the groove reads clearly and the low end supports the track without swallowing the rest of the arrangement.',actions:[['lesson-play','▶ PLAY FULL MIX'],['lesson-next','NEXT STEP →']]},
{tag:'STEP 4 OF 4 · CHALLENGE',title:'Make and evaluate your first mix decision',body:'Set a deliberate kick-to-bass balance, then check it using the mission below. The check is a training prompt, not an objective measurement of audio quality. Trust your ears and be ready to explain your choice.',note:'Professional habit: make one change at a time, compare before and after, and judge the result in the complete mix.',actions:[['lesson-check','CHECK MY BALANCE']]}
];
let lessonIndex=0,lessonBaseline=null,eqLabBypass=false,eqLabHeard=false;
function lessonSolo(indices){S.forEach((s,i)=>{s.solo=indices.includes(i);s.mute=false});document.querySelectorAll('.track').forEach(el=>{let i=+el.dataset.track;el.querySelector('.solo').classList.toggle('active',S[i].solo);el.querySelector('.mute').classList.remove('active')});apply()}
function showLesson(){const s=lessonSteps[lessonIndex],stage=$('lesson-stage');$('lesson-progress-label').textContent=s.tag;$('lesson-progress-bar').style.width=((lessonIndex+1)/4*100)+'%';document.querySelectorAll('.lesson-stepper span').forEach((el,i)=>el.classList.toggle('active',i<=lessonIndex));stage.innerHTML='<div class="eyebrow">ENGINEER TRAINING</div><h3>'+s.title+'</h3><p>'+s.body+'</p><div class="lesson-callout"><b>ENGINEER’S NOTE</b> '+s.note+'</div><div class="lesson-actions">'+s.actions.map(([id,label])=>'<button id="'+id+'" class="'+(id==='lesson-next'||id==='lesson-check'?'check':'secondary')+'">'+label+'</button>').join('')+'</div>';$('lesson-play')?.addEventListener('click',()=>{lessonSolo([]);play()});$('lesson-kick')?.addEventListener('click',()=>{lessonSolo([0]);play()});$('lesson-bass')?.addEventListener('click',()=>{lessonSolo([3]);play()});$('lesson-both')?.addEventListener('click',()=>{lessonSolo([0,3]);play()});$('lesson-next')?.addEventListener('click',()=>{stop();lessonSolo([]);lessonIndex=Math.min(3,lessonIndex+1);if(lessonIndex===2)lessonBaseline={kick:S[0].vol,bass:S[3].vol};showLesson()});$('lesson-check')?.addEventListener('click',()=>{lessonSolo([]);const changed=lessonBaseline&&(Math.abs(S[0].vol-lessonBaseline.kick)>=2||Math.abs(S[3].vol-lessonBaseline.bass)>=2);const balanced=S[0].vol>=45&&S[0].vol<=95&&S[3].vol>=35&&S[3].vol<=90&&Math.abs(S[0].vol-S[3].vol)<=45;if(changed&&balanced){if(!done.balance){done.balance=true;xp+=50;hud()}$('lesson-stage').innerHTML='<div class="eyebrow">WORLD 01 · CHALLENGE COMPLETE</div><h3>Good engineering starts with deliberate listening.</h3><p>You changed the balance and completed the guided task. The check confirms a deliberate adjustment within a sensible practice range; it cannot judge whether your mix sounds good.</p><div class="lesson-callout"><b>REFLECTION</b> Can you describe what changed when you adjusted the kick and bass, and why you preferred the final balance?</div>';$('lesson-progress-label').textContent='WORLD 01 · LESSON 01 COMPLETE';$('lesson-progress-bar').style.width='100%'}else{$('result-balance').textContent='Make a small fader adjustment to the kick or bass, listen again, then check. This is a practice prompt, not an automated sound-quality score.'}});}
showLesson();


/* WORLD 02 — practical EQ lab, linked to the pad channel's real peaking EQ */
function audioCheck(){
 try{
  // Test the phone's ordinary media playback path, independently of Web Audio.
  // This distinguishes an iOS/browser output issue from the mixing engine.
  const rate=44100,seconds=1.2,samples=Math.floor(rate*seconds);
  const buffer=new ArrayBuffer(44+samples*2),view=new DataView(buffer);
  const write=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i))};
  write(0,'RIFF');view.setUint32(4,36+samples*2,true);write(8,'WAVE');write(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  write(36,'data');view.setUint32(40,samples*2,true);
  for(let i=0;i<samples;i++){
   const fade=Math.min(1,i/(rate*.04),(samples-i)/(rate*.08));
   const sample=Math.sin(2*Math.PI*440*i/rate)*0.55*Math.max(0,fade);
   view.setInt16(44+i*2,Math.round(sample*32767),true);
  }
  const url=URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
  const player=new Audio();
  player.setAttribute('playsinline','');
  player.volume=1;
  player.src=url;
  $('status').textContent='MEDIA OUTPUT TEST · STARTING 440 Hz TONE…';
  const result=player.play();
  if(!result||!result.then){$('status').textContent='MEDIA TEST REQUESTED · '+navigator.userAgent;return}
  result.then(()=>{
   $('status').textContent='MEDIA TEST PLAYING · IF YOU HEAR THIS, PHONE OUTPUT WORKS; MIX ENGINE NEEDS SEPARATE FIX';
  }).catch(e=>{
   $('status').textContent='MEDIA PLAYBACK BLOCKED · '+e.name+': '+e.message+' · CHECK SAFARI SOUND/OUTPUT';
  });
  player.onended=()=>{URL.revokeObjectURL(url);player.remove()};
 }catch(e){$('status').textContent='MEDIA TEST FAILED · '+e.name+': '+e.message}
}
$('audio-check').onclick=audioCheck;
function syncEqLab(){const s=S[4];$('eq-lab-freq').value=s.freq;$('eq-lab-freq-val').textContent=Math.round(s.freq)+' Hz';$('eq-lab-gain').value=s.gain;$('eq-lab-gain-val').textContent=s.gain.toFixed(1)+' dB';$('eq-lab-q').value=s.q;$('eq-lab-q-val').textContent=s.q.toFixed(1);$('eq-lab-bypass').textContent=eqLabBypass?'EQ · BYPASSED':'EQ · ACTIVE';$('eq-lab-bypass').classList.toggle('active',eqLabBypass);if(ac){nodes[4].eq.gain.setTargetAtTime(eqLabBypass?0:s.gain,ac.currentTime,.02)}}
function updateEqLab(){const s=S[4];s.freq=+$('eq-lab-freq').value;s.gain=+$('eq-lab-gain').value;s.q=+$('eq-lab-q').value;$('eq-lab-freq-val').textContent=Math.round(s.freq)+' Hz';$('eq-lab-gain-val').textContent=s.gain.toFixed(1)+' dB';$('eq-lab-q-val').textContent=s.q.toFixed(1);const card=document.querySelector('.track[data-track="4"]');if(card){for(const k of ['freq','gain','q']){card.querySelector('.'+k).value=s[k];card.querySelector('.'+k).parentNode.querySelector('output').textContent=k==='freq'?Math.round(s[k])+' Hz':k==='gain'?s[k]+' dB':s[k].toFixed(1)}}draw(card.querySelector('canvas'),s);if(ac){nodes[4].eq.frequency.setTargetAtTime(s.freq,ac.currentTime,.02);nodes[4].eq.Q.setTargetAtTime(s.q,ac.currentTime,.02);nodes[4].eq.gain.setTargetAtTime(eqLabBypass?0:s.gain,ac.currentTime,.02)}}
['eq-lab-freq','eq-lab-gain','eq-lab-q'].forEach(id=>$(id).oninput=updateEqLab);
$('eq-lab-bypass').onclick=()=>{eqLabBypass=!eqLabBypass;syncEqLab()};
$('eq-lab-pad').onclick=()=>{lessonSolo([4]);play().then(()=>{eqLabHeard=true;$('eq-lab-result').textContent='STEP 1 DONE: you should hear the pad on its own. STEP 2: tap EQ BYPASSED / ACTIVE to compare. STEP 3: move GAIN slightly down and listen again.'}).catch(e=>$('eq-lab-result').textContent='Playback error: '+e.message)};
$('eq-lab-full').onclick=()=>{lessonSolo([]);play().then(()=>{eqLabHeard=true;$('eq-lab-result').textContent='Full arrangement playing. Listen to the pad inside the track. Toggle EQ bypass to compare the whole mix.'}).catch(e=>$('eq-lab-result').textContent='Playback error: '+e.message)};
$('eq-lab-check').onclick=()=>{const s=S[4],ok=eqLabHeard&&s.gain<=-1&&s.gain>=-4&&s.freq>=180&&s.freq<=400&&s.q>=.7&&s.q<=2.5;if(ok){if(!done.eqLab){done.eqLab=true;xp+=75;hud()}$('eq-lab-result').textContent='✓ EQ lab completed. You made a restrained low-mid cut and auditioned it. Now judge it in context: did the pad become clearer, or did it lose useful warmth? The check verifies the exercise, not mix quality.'}else{$('eq-lab-result').textContent='Audition the pad or full mix, then try a modest cut between −1 and −4 dB around 180–400 Hz with a broad Q between 0.7 and 2.5. Compare bypass before checking.'}};
syncEqLab();

// Sidechain controls: kick envelope drives a gain reduction curve on the bass channel.
$('sc-enable').onchange=e=>{sc=e.target.checked;if(ac&&playing)scheduleSidechain(ac.currentTime);else if(ac)nodes[3].scGain.gain.setTargetAtTime(1,ac.currentTime,.02)};
$('sc-depth').oninput=e=>{depth=+e.target.value;$('sc-depth-val').textContent=depth+' dB';if(ac&&playing)scheduleSidechain(ac.currentTime)};
$('sc-rel').oninput=e=>{rel=+e.target.value;$('sc-rel-val').textContent=rel+' ms';if(ac&&playing)scheduleSidechain(ac.currentTime)};

$('gain-play').onclick=()=>{ $('gain-result').textContent='Measuring channel peaks…';play().catch(e=>$('gain-result').textContent='Playback error: '+e.message) };
$('gain-check').onclick=()=>{const m=window._sz;if(!m||!m.metered){$('gain-result').textContent='Play the arrangement first so the meters can measure the signal.';return}const kick=m.peakDb[0],bass=m.peakDb[3],ok=kick<=-6&&kick>=-24&&bass<=-6&&bass>=-24;if(ok){if(!done.gain){done.gain=true;xp+=50;hud()}$('gain-result').textContent='✓ Headroom exercise complete. Kick '+kick.toFixed(1)+' dBFS · Bass '+bass.toFixed(1)+' dBFS. This checks the practice target only; use your ears and inspect peaks at the relevant points in your own signal chain.'}else{$('gain-result').textContent='Adjust INPUT TRIM on kick and bass, play again, then check. Practice target: both peaks between −24 and −6 dBFS. Current kick '+kick.toFixed(1)+' dBFS · bass '+bass.toFixed(1)+' dBFS.'}};


/* GAME FLOW — separate title, mission briefing and mixing desk screens */
(function(){
 const title=document.getElementById('title-screen'),brief=document.getElementById('briefing-screen'),studio=document.getElementById('studio-screen');
 const mixer=document.getElementById('mixer'),mount=document.getElementById('desk-mount');
 const tracks=document.getElementById('tracks'),master=mixer.querySelector('.master');
 if(tracks&&master)mixer.insertBefore(tracks,master);
 if(!title||!brief||!studio||!mixer||!mount)return;
 mount.appendChild(mixer);
 const main=document.querySelector('main');
 if(main){[...main.children].forEach(el=>{if(el!==mixer)el.hidden=true});}
 const header=document.querySelector('.shell>header'),hero=document.querySelector('.hero'),nav=document.querySelector('.shell>nav'),footer=document.querySelector('footer');
 if(header)header.hidden=true;if(hero)hero.hidden=true;if(nav)nav.hidden=true;if(footer)footer.hidden=true;
 function screen(which){title.hidden=which!=='title';brief.hidden=which!=='brief';studio.hidden=which!=='studio';window.scrollTo(0,0);if(which==='studio'){document.getElementById('studio-rank').textContent=document.getElementById('rank').textContent;}}
 document.getElementById('start-game').addEventListener('click',()=>screen('brief'));
 document.getElementById('enter-studio').addEventListener('click',()=>screen('studio'));
 document.getElementById('back-brief').addEventListener('click',()=>{stop();screen('brief')});
 screen('title');
})();


/* Contextual engineer help bubbles on the console */
(function(){
 const panel=document.getElementById('console-help'),toggle=document.getElementById('help-toggle'),close=document.getElementById('help-close'),copy=document.getElementById('help-copy');
 if(!panel||!toggle||!close||!copy)return;
 const guides={
 overview:['Start by listening.','Press PLAY SESSION and listen to the complete arrangement before changing anything. Notice what carries the groove, what provides the harmony, and what needs to stay clear. Make one move at a time and compare.'],
 fader:['Channel faders — balance.','A fader changes how loud that channel is in the mix. Start with the most important elements, usually kick and bass here. Pull a fader down to make a part quieter; push it up to bring it forward. Keep checking the whole mix, not just the soloed channel.'],
 eq:['EQ — change the tone.','Frequency chooses which part of the sound you affect. Gain cuts or boosts that area. Q controls how wide or narrow the change is. Try a small cut first, then bypass the EQ to hear whether it genuinely helped.'],
 dynamics:['Compression — control movement.','Threshold sets when compression starts. Ratio sets how strongly peaks are reduced. Attack controls how quickly it reacts; release controls how quickly it lets go. Listen for steadier dynamics without flattening the life out of the sound.'],
 space:['Pan and room send — place sounds.','Pan moves a channel left or right. Room send feeds it into the shared reverb. Keep kick and bass centred as a starting point; use small moves on supporting parts to create space.']
 };
 function show(key){const g=guides[key]||guides.overview;copy.innerHTML='<b>'+g[0]+'</b><p>'+g[1]+'</p>';panel.querySelectorAll('[data-help]').forEach(b=>b.classList.toggle('active',b.dataset.help===key))}
 toggle.addEventListener('click',()=>{const open=panel.hidden;panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.classList.toggle('active',open);if(open)show('overview')});
 close.addEventListener('click',()=>{panel.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.classList.remove('active')});
 panel.querySelectorAll('[data-help]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.help)));
})();


/* RESPONSIVE DEVICE MODE — update on rotation and viewport changes */
(function(){
 const root=document.documentElement;
 const studio=document.getElementById('studio-screen');
 const toolbar=document.querySelector('.studio-toolbar');
 let badge=document.getElementById('device-mode');
 if(!badge&&toolbar){
  badge=document.createElement('span');
  badge.id='device-mode';
  badge.className='device-mode';
  badge.setAttribute('aria-live','polite');
  toolbar.appendChild(badge);
 }
 function update(){
  const coarse=window.matchMedia&&window.matchMedia('(pointer:coarse)').matches;
  const touch=('ontouchstart' in window)||navigator.maxTouchPoints>0;
  const mobile=!!(coarse||touch)&&Math.min(window.screen.width,window.screen.height)<=900;
  const landscape=window.matchMedia?window.matchMedia('(orientation:landscape)').matches:window.innerWidth>window.innerHeight;
  root.classList.toggle('mobile-device',mobile);
  root.classList.toggle('mobile-landscape',mobile&&landscape);
  root.classList.toggle('mobile-portrait',mobile&&!landscape);
  if(badge)badge.textContent=mobile?(landscape?'MOBILE · LANDSCAPE':'MOBILE · PORTRAIT'):'DESKTOP MODE';
 }
 update();
 window.addEventListener('resize',update,{passive:true});
 window.addEventListener('orientationchange',()=>setTimeout(update,120),{passive:true});
 if(window.visualViewport)window.visualViewport.addEventListener('resize',update,{passive:true});
})();
