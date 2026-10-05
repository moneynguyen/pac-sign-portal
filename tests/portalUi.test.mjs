import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true } });
try {
  const {ForbiddenPage}=await vite.ssrLoadModule('/src/pages/ForbiddenPage.tsx');
  const forbidden=renderToStaticMarkup(React.createElement(ForbiddenPage,{currentUser:{id:'new',roles:[],signingEnabled:false},onGoHome(){}}));
  assert.ok(forbidden.includes('xin cấp quyền ký') && !forbidden.includes('Quay lại trang chính'),'Unprovisioned users see a signing request instead of the dead-end home button');
  const permitted=renderToStaticMarkup(React.createElement(ForbiddenPage,{currentUser:{id:'signer',roles:['Signer'],signingEnabled:true},onGoHome(){}}));
  assert.ok(permitted.includes('Quay lại trang chính') && !permitted.includes('xin cấp quyền ký'),'Signing-enabled users cannot request admin privileges');
  const { Header } = await vite.ssrLoadModule('/src/components/common/Header.tsx');
  const adminUsers = await vite.ssrLoadModule('/src/pages/AdminUsersPage.tsx');
  const notifications = await vite.ssrLoadModule('/src/components/admin/EmailBodyEditor.tsx');
  assert.equal(typeof notifications.EmailBodyEditor, 'function', 'Email editing offers tabs');
  const emailTabs = renderToStaticMarkup(React.createElement(notifications.EmailBodyEditor, { format: 'text', text: 'Draft', html: '<b>HTML</b>', onFormatChange() {}, onTextChange() {}, onHtmlChange() {}, disabled: false }));
  assert.ok(emailTabs.includes('role="tablist"') && emailTabs.includes('role="tabpanel"'), 'Tabs expose accessible state');
  assert.ok(emailTabs.includes('Draft') && !emailTabs.includes('&lt;b&gt;HTML'), 'Only selected body is editable');
  const { filterUsersBySource, sortAdminUsers } = await vite.ssrLoadModule('/src/features/admin/userSourceFilter.ts');
  assert.equal(typeof sortAdminUsers, 'function', 'User table offers sorting');
  const sortable = [{ id:'b', displayName:'Bình', department:'Sales', username:'b' }, { id:'a', displayName:'An', department:'IT', username:'a' }];
  assert.deepEqual(sortAdminUsers(sortable, 'displayName', 'asc').map(u=>u.id), ['a','b']);
  assert.deepEqual(sortAdminUsers(sortable, 'department', 'desc').map(u=>u.id), ['b','a']);
  assert.deepEqual(sortable.map(u=>u.id), ['b','a'], 'Sorting must not mutate source array');
  const sources = [{ id: 'local', authSource: 'local' }, { id: 'ad', authSource: 'ldap' }, { id: 'legacy' }];
  assert.deepEqual(filterUsersBySource(sources, 'ALL').map(u => u.id), ['local', 'ad', 'legacy']);
  assert.deepEqual(filterUsersBySource(sources, 'local').map(u => u.id), ['local', 'legacy']);
  assert.deepEqual(filterUsersBySource(sources, 'ldap').map(u => u.id), ['ad']);
  const management = renderToStaticMarkup(React.createElement(adminUsers.AdminUsersPage, { currentUser: { id: 'admin', roles: ['Admin'] } }));
  assert.ok(management.includes('Nguồn tài khoản') && management.includes('AD / Domain'), 'Source filter has visible labels');
  const user = { id: 'fixture', username: 'fixture', displayName: 'Người kiểm thử', roles: ['Signer'], signingEnabled: true };
  const renderHeader = (profile, route) => renderToStaticMarkup(React.createElement(Header, {
    currentUser: profile, activeRoute: route, onNavigate() {}, onLogout() {},
  }));
  const signer = renderHeader(user, '/sign');
  assert.match(signer, /alt="Phú Hưng Assurance"/, 'Users must see the supplied brand with a text alternative');
  assert.match(signer, /aria-current="page"/, 'Current navigation destination must be exposed to assistive technology');
  assert.ok(!signer.includes('LDAP / AD'), 'Signer-only navigation must not expose admin tools');
  const admin = renderHeader({ ...user, roles: ['Admin'], signingEnabled: false }, '/admin/users');
  assert.ok(admin.includes('LDAP / AD') && admin.includes('Thông báo'), 'All existing admin destinations stay available');
  assert.ok(!admin.includes('Chưa cấp quyền ký'), 'Admin-only accounts must not be told they lack signing permission');
  const guest = renderHeader(null, '/login');
  assert.ok(!guest.includes('LDAP / AD'), 'Guest navigation must not expose admin tools');
  const { PdfViewer } = await vite.ssrLoadModule('/src/components/sign/PdfViewer.tsx');
  const editor = renderToStaticMarkup(React.createElement(PdfViewer, {
    user, cert: null, pdfFileBytes: new Uint8Array(), fileName: 'fixture.pdf',
    placement: { pageIndex: 0, x: 100, y: 100, width: 144, height: 108, pageRotation: 0 },
    template: 'O2', onPlacementChange() {}, onTemplateChange() {},
  }));
  assert.ok(editor.includes('aria-label="Chọn mẫu chữ ký"'), 'Mobile users must have visible template choices');
  for (const template of ['O1', 'O2', 'O3']) assert.ok(editor.includes(`Xem trước chữ ký ${template}`), 'Template choices must show the real appearance');
  assert.ok(editor.includes('type="range"'), 'Touch users must resize without precision dragging');
  for (const direction of ['trái', 'phải', 'lên', 'xuống']) assert.ok(editor.includes(`Di chuyển ${direction}`), 'Direction buttons must replace drag-only movement');
  const { SigningReview } = await vite.ssrLoadModule('/src/components/sign/SigningReview.tsx');
  const review = renderToStaticMarkup(React.createElement(SigningReview, {
    user, cert: { serial: 'fixture', subject: 'fixture' }, pdfFileBytes: new Uint8Array(), fileName: 'fixture.pdf',
    placement: { pageIndex: 0, x: 100, y: 100, width: 144, height: 108, pageRotation: 0 },
    template: 'O2', onBack() {}, onConfirmSign() {}, isSigning: false,
  }));
  assert.match(review, /type="checkbox"/, 'Signing consent must be keyboard-accessible, not a mouse-only container');
  console.log('PASS: branded role-aware navigation and accessible current destination');
} finally { await vite.close(); }
