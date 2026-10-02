// Run in the isolated upload fixture at a desktop viewport (1366 x 768).
(() => {
  const upload = document.querySelector('.pdf-upload-zone');
  const primary = upload?.querySelector('button');
  const sample = document.querySelector('.sample-pdf-button');
  const footer = document.querySelector('.portal-footer');
  if (!upload || !primary || !sample || !footer) throw new Error('Upload screen is not ready.');
  const bounds = [upload, primary, sample, footer].map(element => element.getBoundingClientRect());
  if (document.documentElement.scrollHeight > innerHeight + 1) throw new Error(`Upload requires scrolling: ${document.documentElement.scrollHeight} > ${innerHeight}`);
  if (document.documentElement.scrollWidth > innerWidth) throw new Error('Horizontal overflow.');
  if (bounds.some(rect => rect.top < 0 || rect.bottom > innerHeight + 1)) throw new Error('Upload controls or footer are outside the viewport.');
  if (primary.getBoundingClientRect().height < 44) throw new Error('Primary button is too small.');
  if (['hidden', 'clip'].includes(getComputedStyle(document.body).overflowY)) throw new Error('Page content must not be hidden to fake fitting.');
  return { viewport: [innerWidth, innerHeight], document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], primaryVisible: true, footerVisible: true };
})();
