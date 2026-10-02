import React, { useState, useRef, useEffect } from 'react';
import type { SignaturePlacement, UserProfile, CertificateSummary } from '../../types/portal';
import { ASPECT_RATIO, MIN_PLACEMENT_WIDTH, clampPlacement } from '../../features/sign/placement';

import { SignatureStamp } from './SignatureStamp';

interface SignatureOverlayProps {
  template: 'O1' | 'O2' | 'O3';
  placement: SignaturePlacement;
  scale: number; // PDF canvas scale
  pageDims: { width: number; height: number }; // PDF points
  user: UserProfile;
  cert: CertificateSummary | null;
  onChange: (newPlacement: SignaturePlacement) => void;
}

export const SignatureOverlay: React.FC<SignatureOverlayProps> = ({
  placement,
  scale,
  pageDims,
  user,
  onChange,
  template,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; origPlacement: SignaturePlacement }>({
    x: 0,
    y: 0,
    origPlacement: placement,
  });

  const leftPx = placement.x * scale;
  const topPx = placement.y * scale;
  const widthPx = placement.width * scale;
  const heightPx = placement.height * scale; // 4:3 ratio

  const handleMouseDownDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origPlacement: { ...placement },
    };
  };

  const handleMouseDownResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsResizing(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origPlacement: { ...placement },
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: PointerEvent) => {
      if (isDragging) {
        const deltaX = (e.clientX - dragStartRef.current.x) / scale;
        const deltaY = (e.clientY - dragStartRef.current.y) / scale;

        const updated: SignaturePlacement = {
          ...dragStartRef.current.origPlacement,
          x: dragStartRef.current.origPlacement.x + deltaX,
          y: dragStartRef.current.origPlacement.y + deltaY,
        };

        onChange(clampPlacement(updated, pageDims));
      } else if (isResizing) {
        const deltaX = (e.clientX - dragStartRef.current.x) / scale;
        const newWidth = Math.max(MIN_PLACEMENT_WIDTH, dragStartRef.current.origPlacement.width + deltaX);
        const newHeight = newWidth / ASPECT_RATIO; // Strictly 4:3

        const updated: SignaturePlacement = {
          ...dragStartRef.current.origPlacement,
          width: newWidth,
          height: newHeight,
        };

        onChange(clampPlacement(updated, pageDims));
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      window.addEventListener('pointermove', handleMouseMove);
      window.addEventListener('pointerup', handleMouseUp);
      window.addEventListener('pointercancel', handleMouseUp);
    }

    return () => {
      window.removeEventListener('pointermove', handleMouseMove);
      window.removeEventListener('pointerup', handleMouseUp);
      window.removeEventListener('pointercancel', handleMouseUp);
    };
  }, [isDragging, isResizing, scale, pageDims, onChange]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    let updated = { ...placement };

    if (e.key === 'ArrowLeft') {
      updated.x -= step;
    } else if (e.key === 'ArrowRight') {
      updated.x += step;
    } else if (e.key === 'ArrowUp') {
      updated.y -= step;
    } else if (e.key === 'ArrowDown') {
      updated.y += step;
    } else if (e.key === '+' || e.key === '=') {
      updated.width += step;
      updated.height = updated.width / ASPECT_RATIO;
    } else if (e.key === '-') {
      updated.width = Math.max(MIN_PLACEMENT_WIDTH, updated.width - step);
      updated.height = updated.width / ASPECT_RATIO;
    } else return;
    e.preventDefault();

    onChange(clampPlacement(updated, pageDims));
  };



  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className="signature-placement"
      aria-label="Vùng chữ ký: phím mũi tên để di chuyển, cộng/trừ để đổi kích thước"
      onKeyDown={handleKeyDown}
      style={{
        position: 'absolute',
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        outline: '1px dashed #17674F',
        borderRadius: '6px',
        backgroundColor: 'transparent',
        boxShadow: isDragging || isResizing ? '0 8px 20px rgba(23, 103, 79, 0.4)' : '0 2px 8px rgba(0,0,0,0.15)',
        cursor: isDragging ? 'grabbing' : 'grab',
        userSelect: 'none',
        zIndex: 50,

        display: 'flex',
        padding: 0,
        boxSizing: 'border-box',
        overflow: 'visible',
        touchAction: 'none',

      }}
      onPointerDown={handleMouseDownDrag}
      onClick={event => event.stopPropagation()}
    >
      <SignatureStamp imageUrl={user.avatarUrl} displayName={user.displayName} template={template} />

      <div
        onPointerDown={handleMouseDownResize}
        title="Kéo góc để thay đổi kích thước (khóa tỷ lệ 4:3)"
        style={{
          position: 'absolute',
          right: '-6px',
          bottom: '-6px',
          width: '22px',
          height: '22px',
          backgroundColor: '#17674F',
          border: '2px solid #FFFFFF',
          borderRadius: '50%',
          cursor: 'nwse-resize',
          zIndex: 60,
          boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
        }}
      />
    </div>
  );
};
