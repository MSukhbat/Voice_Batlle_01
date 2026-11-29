class VoiceFrames extends AudioWorkletProcessor {
  constructor(){super();this.chunk=new Float32Array(1024);this.pos=0}
  process(inputs){const input=inputs[0]?.[0];if(input){for(let i=0;i<input.length;i++){this.chunk[this.pos++]=input[i];if(this.pos===this.chunk.length){this.port.postMessage(this.chunk,[this.chunk.buffer]);this.chunk=new Float32Array(1024);this.pos=0}}}return true}
}
registerProcessor('voice-frames',VoiceFrames);
