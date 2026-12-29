export const photoAccept = '.jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/pjpeg,image/jfif,image/png,image/webp';
const maxBytes = 5 * 1024 * 1024;
export function isSupportedPhoto(file: Pick<File,'type'|'name'|'size'>): boolean {
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxBytes) return false;
  const mime = (file.type || '').toLowerCase();
  if (['image/jpeg','image/pjpeg','image/jfif','image/png','image/webp'].includes(mime)) return true;
  return (!mime || mime === 'application/octet-stream') && /\.(?:jpe?g|jfif|png|webp)$/i.test(file.name || '');
}
async function preparePhoto(file: File, maxDimension: number, filename: string): Promise<File> {
  if (!isSupportedPhoto(file)) throw new Error('Choose a JPG, JFIF, PNG or WebP photo up to 5 MB.');
  // Correct the MIME hint for JPEG-family files before decoding; never trust extension alone.
  const mime = (file.type || '').toLowerCase();
  const source = ['image/jpeg','image/pjpeg','image/jfif'].includes(mime) || ((!mime || mime === 'application/octet-stream') && /\.(?:jpe?g|jfif)$/i.test(file.name)) ? new Blob([file],{type:'image/jpeg'}) : file;
  const url=URL.createObjectURL(source);
  try {
    const image=new Image(); image.src=url; await image.decode();
    const width=image.naturalWidth,height=image.naturalHeight;
    if(!width||!height)throw new Error('Invalid photo dimensions.');
    const scale=Math.min(1,maxDimension/Math.max(width,height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width*scale)); canvas.height=Math.max(1,Math.round(height*scale));
    const ctx=canvas.getContext('2d'); if(!ctx)throw new Error('Photo processing unavailable.');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [0.9,0.8,0.65]) {
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Photo conversion failed.')),'image/jpeg',quality));
      if(blob.type==='image/jpeg'&&blob.size>0&&blob.size<=maxBytes)return new File([blob],filename,{type:'image/jpeg'});
    }
    throw new Error('Converted photo is too large.');
  } finally { URL.revokeObjectURL(url); }
}
export function prepareAvatar(file: File): Promise<File> {return preparePhoto(file,1024,'profile.jpg');}
export function preparePropertyPhoto(file: File): Promise<File> {return preparePhoto(file,2048,'property.jpg');}
