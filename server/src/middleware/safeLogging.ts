export function safeRequestPath(url: string): string {
  return url.split('?', 1)[0].replace(/(\/api\/signer\/(?:download|deliver)\/)[^/]+/gi, '$1[redacted]');
}
