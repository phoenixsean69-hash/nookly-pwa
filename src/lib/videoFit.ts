// NOOKLY_VIDEO_FIT_V3 — real footage, no server upload before compression.
export const MAX_VIDEO_BYTES=25*1024*1024;
export function videoBudget(duration:number,targetMiB:number){
  if(!Number.isFinite(duration)||duration<=0||duration>90)throw new Error('Verification video must be 90 seconds or shorter.');
  return Math.max(100_000,Math.min(3_000_000,Math.floor(targetMiB*1024*1024*8/duration-100_000)));
}
type CapturableVideo=HTMLVideoElement&{captureStream?:()=>MediaStream;mozCaptureStream?:()=>MediaStream};
async function transcode(file:File,targetMiB:number,maxSide:number,report:(p:number)=>void):Promise<File>{
  if(typeof MediaRecorder==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function')throw new Error('This browser cannot compress videos. Use a recent Chrome or Edge browser, or upload a smaller MP4.');
  const mime=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime)throw new Error('No supported video encoder in this browser. Use Chrome or Edge.');
  const url=URL.createObjectURL(file),video=document.createElement('video') as CapturableVideo;
  let source:MediaStream|undefined,output:MediaStream|undefined,recorder:MediaRecorder|undefined,frame=0,watchdog=0;
  video.muted=true;video.playsInline=true;video.preload='auto';video.style.cssText='position:fixed;left:-10000px;top:0;width:2px;height:2px;pointer-events:none;';document.body.appendChild(video);
  try{
    await new Promise<void>((resolve,reject)=>{const timeout=window.setTimeout(()=>finish(new Error('Video could not be decoded.')),12000);const finish=(err?:Error)=>{clearTimeout(timeout);video.onloadeddata=null;video.onerror=null;err?reject(err):resolve();};video.onloadeddata=()=>finish();video.onerror=()=>finish(new Error('Cannot decode the selected video.'));video.src=url;});
    const duration=video.duration,bitrate=videoBudget(duration,targetMiB);
    if(!video.videoWidth||!video.videoHeight)throw new Error('No video track found.');
    const capture=video.captureStream||video.mozCaptureStream;if(!capture)throw new Error('Video capture is not supported. Use current Chrome or Edge.');
    const scale=Math.min(1,maxSide/Math.max(video.videoWidth,video.videoHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(2,Math.floor(video.videoWidth*scale/2)*2);canvas.height=Math.max(2,Math.floor(video.videoHeight*scale/2)*2);
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Video canvas could not be initialized.');
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    source=capture.call(video);output=canvas.captureStream(24);
    for(const track of source.getAudioTracks())output.addTrack(track);
    const chunks:Blob[]=[];
    const active=new MediaRecorder(output,{mimeType:mime,videoBitsPerSecond:bitrate,audioBitsPerSecond:64_000});recorder=active;
    const result=await new Promise<Blob>((resolve,reject)=>{
      let done=false;const fail=(e:Error)=>{if(done)return;done=true;reject(e);};
      active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      active.onerror=()=>fail(new Error('Video encoder failed. Try a smaller MP4.'));
      active.onstop=()=>{if(done)return;done=true;const blob=new Blob(chunks,{type:active.mimeType.split(';')[0]||mime.split(';')[0]});blob.size?resolve(blob):reject(new Error('Video encoder produced an empty file.'));};
      video.onerror=()=>fail(new Error('Video playback failed during compression.'));
      video.onended=()=>{if(active.state!=='inactive')active.stop();};
      const draw=()=>{if(done)return;try{ctx.drawImage(video,0,0,canvas.width,canvas.height);report(Math.min(99,Math.floor(100*video.currentTime/duration)));}catch{fail(new Error('Video frame could not be processed.'));return;}frame=requestAnimationFrame(draw);};
      watchdog=window.setTimeout(()=>fail(new Error('Video compression timed out. Keep Nookly visible and try again.')),Math.max(30_000,duration*1600+15000));
      // Begin recording before playback so the original video is not trimmed.
      try{active.start(500);frame=requestAnimationFrame(draw);void video.play().catch(()=>fail(new Error('Video playback was blocked. Keep Nookly visible and retry.')));}catch{fail(new Error('Could not start video compression.'));}
    });
    report(100);
    const ext=result.type==='video/mp4'?'mp4':'webm';
    return new File([result],`nookly-${file.name.replace(/\.[^.]+$/,'')}.${ext}`,{type:result.type,lastModified:Date.now()});
  }finally{
    clearTimeout(watchdog);cancelAnimationFrame(frame);video.onended=null;video.onerror=null;if(recorder&&recorder.state!=='inactive'){try{recorder.stop()}catch{/* already stopped */}}
    video.pause();source?.getTracks().forEach(t=>t.stop());output?.getTracks().forEach(t=>t.stop());video.removeAttribute('src');video.load();video.remove();URL.revokeObjectURL(url);
  }
}
export async function fitVerificationVideo(file:File,onProgress:(message:string)=>void=()=>{}):Promise<File>{
  if(!['video/mp4','video/webm'].includes(file.type))throw new Error('Choose actual MP4 or WebM verification footage.');
  if(file.size<MAX_VIDEO_BYTES)return file;
  for(const [i,target,side] of [[1,21,1280],[2,14,854]] as const){
    const out=await transcode(file,target,side,p=>onProgress(`Compressing video (${i}/2): ${p}%`));
    if(out.size<MAX_VIDEO_BYTES){onProgress(`Compressed ${(file.size/1048576).toFixed(1)} MB → ${(out.size/1048576).toFixed(1)} MB`);return out;}
  }
  throw new Error('The compressed video still exceeds 25 MB. Record a shorter video or use a lower resolution. No oversized file was uploaded.');
}
