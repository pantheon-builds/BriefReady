// Local-only WhatsApp export reader. Never upload the ZIP or attachments.
const MAX_ZIP = 15 * 1024 * 1024;
const MAX_TEXT_BYTES = 800_000;
export async function readChatFile(file: Pick<File,'name'|'size'|'arrayBuffer'>): Promise<string> {
  if (file.size > MAX_ZIP) throw new Error('File exceeds 15 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_ZIP) throw new Error('File exceeds 15 MB.');
  if (/\.txt$/i.test(file.name)) return decodeText(bytes);
  if (!/\.zip$/i.test(file.name)) throw new Error('Choose a WhatsApp .txt or .zip export.');
  return decodeText(await extractZipChat(bytes));
}
function decodeText(bytes: Uint8Array) {
  if (bytes.length > MAX_TEXT_BYTES) throw new Error('Chat text exceeds 800 KB. Export a smaller conversation.');
  let text: string;
  try {text = new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}
  catch {throw new Error('Chat must be a UTF-8 WhatsApp text export.');}
  if (!text.trim() || text.includes('\0')) throw new Error('No readable chat text found.');
  return text;
}
export async function extractZipChat(bytes:Uint8Array):Promise<Uint8Array> {
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=(i:number)=>dv.getUint16(i,true),u32=(i:number)=>dv.getUint32(i,true);
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) if(u32(i)===0x06054b50 && i+22+u16(i+20)===bytes.length){end=i;break;}
  if(end<0 || u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10)) throw new Error('Invalid or multi-volume ZIP.');
  const count=u16(end+10),size=u32(end+12),start=u32(end+16);
  if(count>1000||start+size!==end) throw new Error('Unsupported ZIP directory.');
  let p=start;const entries:{name:string;flags:number;method:number;compressed:number;plain:number;offset:number;crc:number}[]=[];
  for(let i=0;i<count;i++){
    if(p+46>end||u32(p)!==0x02014b50) throw new Error('Invalid ZIP directory.');
    const nameLen=u16(p+28),extra=u16(p+30),comment=u16(p+32),next=p+46+nameLen+extra+comment;
    if(next>end) throw new Error('Invalid ZIP entry.');
    const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen));
    if(name.split(/[\\/]/).includes('..') || /^[\\/]|^[A-Za-z]:/.test(name)) throw new Error('Unsafe ZIP path.');
    if(/\.txt$/i.test(name)&&!name.startsWith('__MACOSX/')&&!name.split('/').pop()?.startsWith('._')) entries.push({name,flags:u16(p+8),method:u16(p+10),crc:u32(p+16),compressed:u32(p+20),plain:u32(p+24),offset:u32(p+42)});
    p=next;
  }
  if(p!==end) throw new Error('Invalid ZIP directory size.');
  const chats=entries.filter(e=>/(^|[\/\\])_chat\.txt$/i.test(e.name));
  const selected=chats.length===1?chats:entries;
  if(selected.length!==1) throw new Error('ZIP must contain exactly one chat text file (or one _chat.txt).');
  const e=selected[0],o=e.offset;
  if(e.flags&1 || ![0,8].includes(e.method)||e.plain>MAX_TEXT_BYTES||o+30>start||u32(o)!==0x04034b50||u16(o+8)!==e.method) throw new Error('Encrypted, oversized or unsupported ZIP entry.');
  const data=o+30+u16(o+26)+u16(o+28);
  if(data+e.compressed>start) throw new Error('Invalid ZIP data.');
  const payload=bytes.slice(data,data+e.compressed);
  let out:Uint8Array;
  if(e.method===0) out=payload;
  else {
    const reader=new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks:Uint8Array[]=[];let total=0;
    try {while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_TEXT_BYTES||total>e.plain){await reader.cancel();throw new Error('Expanded chat exceeds its allowed size.');}chunks.push(value);}} finally {reader.releaseLock();}
    out=new Uint8Array(total);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}
  }
  if(out.length!==e.plain||crc32(out)!==e.crc) throw new Error('ZIP chat checksum or size mismatch.');
  return out;
}
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
