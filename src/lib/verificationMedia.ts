// NOOKLY_NEARBY_MEDIA_V3
export async function validateVerificationMedia(photos:(File|null)[],videos:(File|null)[],saved:{image1?:string;image2?:string;image3?:string;video1?:string;video2?:string;video3?:string},isNew:boolean){
 if(!isNew&&!photos.some(Boolean)&&!videos.some(Boolean))return;
 const imageCount=photos.filter((f,i)=>f||[saved.image1,saved.image2,saved.image3][i]).length;
 const videoCount=videos.filter((f,i)=>f||[saved.video1,saved.video2,saved.video3][i]).length;
 if(imageCount<1)throw new Error('Upload at least one property photo.');
 if(videoCount<2||((isNew||photos.some(Boolean))&&videos.filter(Boolean).length<2))throw new Error('Add at least two genuine verification videos showing the property in the photos.');
 for(const f of videos){if(!f)continue;if(!['video/mp4','video/webm'].includes(f.type))throw new Error('Choose MP4 or WebM verification footage. Larger videos will be compressed before upload.');await new Promise<void>((resolve,reject)=>{const video=document.createElement('video');const url=URL.createObjectURL(f);let done=false;const finish=(error?:string)=>{if(done)return;done=true;window.clearTimeout(timer);video.removeAttribute('src');video.load();URL.revokeObjectURL(url);error?reject(new Error(error)):resolve();};const timer=window.setTimeout(()=>finish('Could not confirm video duration. Try another video.'),12000);video.preload='metadata';video.onloadedmetadata=()=>finish(Number.isFinite(video.duration)&&video.duration>0&&video.duration<=90?undefined:'Every verification video must be 90 seconds or shorter.');video.onerror=()=>finish('Cannot read this video. Try another MP4 or WebM file.');video.src=url;});}
}
