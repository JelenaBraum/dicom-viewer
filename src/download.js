export function downloadBlob(blob, name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function canvasPng(canvas) {
  return new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>{
      if (!blob) return reject(new Error('PNG se nepodařilo vytvořit.'));
      resolve(blob);
    },'image/png');
  });
}

export async function saveCanvasPng(canvas,name) {
  downloadBlob(await canvasPng(canvas),name);
}
