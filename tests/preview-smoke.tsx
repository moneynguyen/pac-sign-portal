// Isolated synthetic fixture: no login, database, PFX, or email delivery.
import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PDFDocument, degrees } from 'pdf-lib';
import { PdfViewer } from '../src/components/sign/PdfViewer';
import { SigningReview } from '../src/components/sign/SigningReview';
import '../src/index.css';
const document = await PDFDocument.create();
document.addPage([612, 792]).drawText('Synthetic document - preview regression', { x: 100, y: 650 });
document.addPage([612, 792]).setRotation(degrees(90));
const bytes = await document.save();
const avatarUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80"><path d="M10 60 Q60 0 100 40 T220 20" fill="none" stroke="#17674f" stroke-width="4"/></svg>');
const user = { displayName: 'Nguyễn Minh Ánh', username: 'fixture', avatarUrl } as never;
const cert = { subject: 'Synthetic fixture', serial: 'test', validTo: '2027-01-01', readyForSigning: true } as never;
function PreviewSmoke() {
  const [placement, setPlacement] = useState({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108, pageRotation: 0 });
  const [template, setTemplate] = useState<'O1' | 'O2' | 'O3'>('O2');
  const [review, setReview] = useState(false);
  return <main style={{ height: 800 }}>
    <button onClick={() => setReview(!review)}>Đổi bước xem trước</button>
    <select aria-label="Mẫu kiểm thử" value={template} onChange={e => setTemplate(e.target.value as typeof template)}><option>O1</option><option>O2</option><option>O3</option></select>
    {review ? <SigningReview fileName="fixture.pdf" pdfFileBytes={bytes} placement={placement} user={user} cert={cert} template={template} onBack={() => setReview(false)} onConfirmSign={() => {}} isSigning={false} />
      : <PdfViewer pdfFileBytes={bytes} fileName="fixture.pdf" placement={placement} user={user} cert={cert} template={template} onPlacementChange={setPlacement} />}
  </main>;
}
createRoot(window.document.getElementById('root')!).render(<StrictMode><PreviewSmoke /></StrictMode>);
