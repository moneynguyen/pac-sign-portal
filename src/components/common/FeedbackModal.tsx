import { Modal } from './Modal';
import { Alert } from './Alert';

export function FeedbackModal({ message, type = 'error', onClose, title }: {
  message: string | null;
  type?: 'error' | 'success' | 'warning' | 'info';
  onClose: () => void;
  title?: string;
}) {
  return <Modal isOpen={Boolean(message)} onClose={onClose} title={title || (type === 'error' ? 'Thao tác thất bại' : type === 'success' ? 'Thao tác thành công' : 'Thông báo')}>
    <div role={type === 'error' ? 'alert' : 'status'} aria-live={type === 'error' ? 'assertive' : 'polite'}>
      <Alert type={type} message={message || ''} />
    </div>
    <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 12 }}>Nhấn nút X để đóng thông báo.</p>
  </Modal>;
}
