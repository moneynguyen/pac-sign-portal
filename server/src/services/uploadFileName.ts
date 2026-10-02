/** Multipart filename parameters default to Latin-1 in Busboy/Multer.
 * Browsers send UTF-8 bytes. Decode only a lossless, valid UTF-8 sequence;
 * retain names already decoded by filename* and legacy Latin-1 clients.
 */
export function decodeUploadFileName(name: string): string {
  if (Array.from(name).some((character) => character.codePointAt(0)! > 255)) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(name, 'latin1'));
  } catch {
    return name;
  }
}
