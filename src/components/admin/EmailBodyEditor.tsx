import { useId } from 'react';

interface Props {
  format: 'text' | 'html'; text: string; html: string; disabled: boolean;
  onFormatChange(format: 'text' | 'html'): void;
  onTextChange(text: string): void;
  onHtmlChange(html: string): void;
}

export function EmailBodyEditor({ format, text, html, disabled, onFormatChange, onTextChange, onHtmlChange }: Props) {
  const id = useId();
  return <div className="email-body-editor">
    <div className="email-editor-tabs" role="tablist" aria-label="Dạng nội dung email">
      {(['text', 'html'] as const).map(value => <button key={value} type="button" className="btn btn-secondary"
        role="tab" id={`${id}-${value}`} aria-controls={`${id}-panel`} aria-selected={format === value} tabIndex={format === value ? 0 : -1}
        disabled={disabled} onClick={() => onFormatChange(value)} onKeyDown={event => {
          if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
            event.preventDefault();
            const next = event.key === 'Home' ? 'text' : event.key === 'End' ? 'html' : value === 'text' ? 'html' : 'text';
            onFormatChange(next); document.getElementById(`${id}-${next}`)?.focus();
          }
        }}>{value === 'text' ? 'Văn bản thuần' : 'HTML'}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${format}`} style={{ marginTop: 12 }}>
      <label className="filter-field">{format === 'text' ? 'Nội dung văn bản thuần' : 'Nội dung HTML'}
        <textarea className="form-control" rows={9} disabled={disabled} value={format === 'text' ? text : html}
          onChange={event => format === 'text' ? onTextChange(event.target.value) : onHtmlChange(event.target.value)}
          style={{ fontFamily: format === 'html' ? 'monospace' : 'inherit' }} />
      </label>
    </div>
    <p className="filter-hint" style={{ marginTop: 10, marginBottom: 0 }}>
      {format === 'text' ? 'Lưu tab này: gửi email văn bản thuần và tạo lại bản HTML đơn giản.' : 'Lưu tab này: gửi email HTML và tạo lại văn bản thuần dự phòng.'}
      {' '}Chuyển tab không tự lưu hay chuyển đổi; nội dung hai bản được đồng bộ sau khi lưu thành công.
    </p>
  </div>;
}
