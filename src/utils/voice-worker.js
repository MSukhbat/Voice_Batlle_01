import {extractPCM,matchCommand} from './localVoice.js';
let profile={},rate=48000,buffer=[],count=0,noise=.008,voiced=false,quiet=0,started=0,lastCommand='',lastTime=0;
const maxDuration=1.45;
function evaluate(){if(count<rate*.18)return;const pcm=new Float32Array(count);let pos=0;for(const part of buffer){pcm.set(part,pos);pos+=part.length}const features=extractPCM(pcm,rate);if(features){const result=matchCommand(features,profile);if(result.word){const now=performance.now();if(result.word!==lastCommand||now-lastTime>800){lastCommand=result.word;lastTime=now;postMessage({type:'command',word:result.word,score:result.score,processingMs:0})}}} }
function reset(){buffer=[];count=0;voiced=false;quiet=0;started=0}
onmessage=({data})=>{if(data.type==='init'){profile=data.profile;rate=data.rate;reset();return}if(data.type!=='audio')return;const chunk=new Float32Array(data.samples);let power=0;for(const v of chunk)power+=v*v;const rms=Math.sqrt(power/chunk.length);noise=.995*noise+.005*Math.min(rms,.018);const speech=rms>Math.max(.014,noise*2.2);if(speech&&!voiced){voiced=true;started=performance.now()}if(!voiced)return;buffer.push(chunk);count+=chunk.length;quiet=speech?0:quiet+chunk.length/rate;const duration=count/rate;
// Run a partial-window comparison before the speaker finishes; avoid a busy worker.
if(duration>.48&&duration<maxDuration&&duration-Math.floor((duration-.48)/.18)*.18<.52){/* checkpoint handled by sample count below */}
if(duration>.48 && Math.floor((duration-chunk.length/rate)/.18)!==Math.floor(duration/.18))evaluate();
if(quiet>.22||duration>maxDuration){evaluate();reset()}
};
