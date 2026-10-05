import { PDFDocument } from 'pdf-lib';

export async function validateSignatureAvatar(value: unknown): Promise<string> {
  if (typeof value !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('Mẫu chữ ký phải là ảnh PNG đã crop tỷ lệ 4:3.');
  const bytes = Buffer.from(value.substring('data:image/png;base64,'.length), 'base64');
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw new Error('Ảnh chữ ký tối đa 2 MB.');
  if (bytes.length < 33 || !bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) || bytes.readUInt32BE(8)!==13 || bytes.toString('ascii',12,16)!=='IHDR') throw new Error('Ảnh PNG không hợp lệ.');
  const width=bytes.readUInt32BE(16), height=bytes.readUInt32BE(20);
  if (!width || !height || width>4096 || height>4096 || width*height>2_000_000) throw new Error('Kích thước ảnh vượt giới hạn.');
  if (width*3!==height*4) throw new Error('Ảnh chữ ký phải có tỷ lệ 4:3.');
  const image = await (await PDFDocument.create()).embedPng(bytes);
  if (image.width * 3 !== image.height * 4) throw new Error('Ảnh chữ ký phải có tỷ lệ 4:3.');
  return value;
}
