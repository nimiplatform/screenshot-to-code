const MAX_DURATION = 30;
const MAX_BYTES = 20 * 1024 * 1024;

/** Preserve the uploaded clip, including its audio track when present. The Nimi
 * video artifact contract accepts MP4, so actually transcode other containers. */
export async function prepareVideoUpload(file:File, signal:AbortSignal, preview:HTMLElement):Promise<Blob> {
  signal.throwIfAborted();
  const video=document.createElement('video'); video.preload='auto'; video.playsInline=true; video.muted=true;
  video.className='max-h-64 max-w-full rounded-md';video.setAttribute('aria-label','Preparing uploaded video');preview.append(video);
  const source=URL.createObjectURL(file);
  let stream:MediaStream|undefined, recorder:MediaRecorder|undefined;
  try {
    const metadata=Promise.withResolvers<void>();
    const fail=()=>metadata.reject(new Error('This browser could not decode the video. Convert it to MP4 before uploading.'));
    video.onloadedmetadata=()=>metadata.resolve();video.onerror=fail;
    const abort=()=>metadata.reject(signal.reason);signal.addEventListener('abort',abort,{once:true});
    video.src=source;
    try {await metadata.promise;} finally {signal.removeEventListener('abort',abort);video.onloadedmetadata=null;video.onerror=null;}
    if(video.duration<=0 || !Number.isFinite(video.duration) || video.duration>MAX_DURATION) throw new Error('Choose a clip with a known duration of 30 seconds or less.');
    if(file.type==='video/mp4' || (!file.type && file.name.toLowerCase().endsWith('.mp4'))) return file.slice(0,file.size,'video/mp4');
    const capture=(video as HTMLVideoElement & {captureStream?:()=>MediaStream}).captureStream;
    if(!capture || !MediaRecorder.isTypeSupported('video/mp4')) throw new Error('This browser cannot convert the clip. Upload an MP4 instead.');
    signal.throwIfAborted();
    stream=capture.call(video);
    if(!stream.getVideoTracks().length) throw new Error('The video did not provide a decodable frame stream.');
    recorder=new MediaRecorder(stream,{mimeType:'video/mp4'});
    const finished=Promise.withResolvers<Blob>();const chunks:Blob[]=[];let size=0;
    recorder.ondataavailable=e=>{chunks.push(e.data);size+=e.data.size;if(size>MAX_BYTES)finished.reject(new Error('Converted video exceeds 20 MiB.'));};
    recorder.onerror=()=>finished.reject(new Error('Could not encode this clip as MP4.'));
    recorder.onstop=()=>finished.resolve(new Blob(chunks,{type:'video/mp4'}));
    video.onerror=()=>finished.reject(new Error('Could not play the complete clip.'));
    video.onended=()=>{if(recorder?.state==='recording')recorder.stop();};
    const interrupted=()=>finished.reject(signal.reason);
    signal.addEventListener('abort',interrupted,{once:true});
    const timeout=setTimeout(()=>finished.reject(new Error('The video stopped playing during conversion.')), (video.duration+10)*1000);
    try {recorder.start(500);void video.play().catch(finished.reject);const mp4=await finished.promise;if(!mp4.size || mp4.size>MAX_BYTES)throw new Error('Invalid converted video size.');return mp4;}
    finally {clearTimeout(timeout);signal.removeEventListener('abort',interrupted);}
  } finally {
    if(recorder?.state==='recording')recorder.stop();stream?.getTracks().forEach(t=>t.stop());video.onended=null;video.onerror=null;video.pause();video.removeAttribute('src');video.load();video.remove();URL.revokeObjectURL(source);
  }
}
