import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// Only bypass the DOM portal: the crop modal and signature stamp are real components.
const vite = await createServer({
  server: { middlewareMode: true },
  plugins: [{ name: 'test-modal-without-dom-portal', enforce: 'pre', transform(_code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/components/common/Modal.tsx')) {
      return 'export const Modal = ({ isOpen, children }) => isOpen ? children : null;';
    }
  } }],
});
try {
  const { ImageCropModal } = await vite.ssrLoadModule('/src/components/admin/ImageCropModal.tsx');
  const { SignatureStamp } = await vite.ssrLoadModule('/src/components/sign/SignatureStamp.tsx');
  const user = { id: 'fixture', displayName: 'Nguyễn Văn Test', department: 'Test department', avatarUrl: 'data:image/png;base64,fixture' };
  const html = renderToStaticMarkup(React.createElement(ImageCropModal, { isOpen: true, user, onClose() {}, async onSaveAvatar() {} }));
  assert.ok(html.includes('aria-label="Xem trước chữ ký O1"'), 'Import preview must use the real default O1 signature layout');
  assert.ok(!html.includes('28/09/2026') && !html.includes('KÝ BỞI:') && !html.includes(user.department), 'Legacy fixed date and two-column metadata must be removed');
  assert.ok(html.includes('Mẫu xem trước') && html.includes('value="O3"'), 'Admin can preview all supported signing templates');
  for (const template of ['O1', 'O2', 'O3']) {
    const stamp = renderToStaticMarkup(React.createElement(SignatureStamp, { imageUrl: user.avatarUrl, displayName: user.displayName, template }));
    assert.ok(stamp.includes(user.avatarUrl), 'Preview preserves the selected signature image');
    assert.equal(stamp.includes(user.displayName), template === 'O2');
    assert.equal(stamp.includes('Ký lúc:'), template !== 'O3');
    assert.ok(!stamp.includes('<rect'), 'Stamp must not add an opaque background or border');
  }
  console.log('PASS: import preview uses real O1/O2/O3 layouts without stale metadata');
} finally { await vite.close(); }
