// Keep the existing institute API's 100,000-character raster data URI limit.
const raster = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const PREVIEW_STORAGE = 'exampro:portal-preview:v1';
export function validLogo(value: unknown, max = 100000): value is string {
  return typeof value === 'string' && value.length <= max && raster.test(value);
}
export async function prepareInstituteLogo(file: File): Promise<string> {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Use PNG, JPG or WebP.');
  if (!file.size || file.size > 500 * 1024) throw new Error('Choose a logo up to 500 KB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 16000000) {
      throw new Error('Choose an image under 16 megapixels.');
    }
    // Re-encode decoded pixels rather than storing arbitrary uploaded bytes.
    for (const size of [384,256,192,128]) {
      const scale = Math.min(1,size / Math.max(image.naturalWidth,image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Image processing is unavailable in this browser.');
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const png = canvas.toDataURL('image/png');
      if (validLogo(png)) return png;
      const webp = canvas.toDataURL('image/webp',0.85);
      if (validLogo(webp)) return webp;
    }
    throw new Error('Unable to fit the logo. Choose a simpler image.');
  } finally { URL.revokeObjectURL(url); }
}
export function localPreviewLogo(raw: string | null, shared: string | null): string {
  if (!raw || !shared || shared.length > 800) return '';
  try {
    const stored = JSON.parse(raw), brand = JSON.parse(shared);
    if (!stored || !brand || !['name','tagline','color','batches'].every(k => typeof stored[k] === 'string' && stored[k] === brand[k])) return '';
    return validLogo(stored.logo,749999) ? stored.logo : '';
  } catch { return ''; }
}
