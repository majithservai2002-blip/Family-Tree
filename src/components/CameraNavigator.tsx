import React, { useRef, useState } from 'react';
import {
  Compass,
  Expand,
  Eye,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { CameraHudState } from '../scene/HeirloomScene';
import type { LanguageCode, ViewMode } from '../types/lineage';

interface CameraNavigatorProps {
  lang: LanguageCode;
  cameraState: CameraHudState;
  hasFocus: boolean;
  viewMode: ViewMode;
  onZoomBy: (factor: number) => void;
  onZoomNormalized: (norm: number) => void;
  onJoystickChange: (nx: number, ny: number) => void;
  onResetAndCenter: () => void;
  onClearFocus: () => void;
  onUnfurlAll: () => void;
  onFocusWindow: () => void;
}

const JOYSTICK_RADIUS = 19;

export const CameraNavigator: React.FC<CameraNavigatorProps> = ({
  lang,
  cameraState,
  hasFocus,
  viewMode,
  onZoomBy,
  onZoomNormalized,
  onJoystickChange,
  onResetAndCenter,
  onClearFocus,
  onUnfurlAll,
  onFocusWindow,
}) => {
  const t = getTranslations(lang);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const zoomTrackRef = useRef<HTMLDivElement | null>(null);

  const [puckOffset, setPuckOffset] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [wheelDragging, setWheelDragging] = useState(false);
  const joyActiveRef = useRef(false);
  const wheelDraggingRef = useRef(false);

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(JOYSTICK_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const px = Math.cos(angle) * clampedDist;
    const py = Math.sin(angle) * clampedDist;

    setPuckOffset({ x: px, y: py });
    onJoystickChange(px / JOYSTICK_RADIUS, -py / JOYSTICK_RADIUS);
  };

  const resetJoystick = () => {
    joyActiveRef.current = false;
    setJoyActive(false);
    setPuckOffset({ x: 0, y: 0 });
    onJoystickChange(0, 0);
  };

  const updateZoomFromPointer = (clientX: number) => {
    const track = zoomTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = (clientX - rect.left) / Math.max(1, rect.width);
    onZoomNormalized(Math.max(0, Math.min(1, ratio)));
  };

  const zoomPct = Math.round(cameraState.zoomNormalized * 100);
  const modeLabel =
    cameraState.mode === 'overview'
      ? t.cameraModeOverview(cameraState.tiltDegrees, cameraState.azimuthDegrees)
      : t.cameraModeBranch;

  return (
    <div className="hud-bottom-left">
      <div className="navigator-cluster">
        {/* Interactive 2D Pan Joystick */}
        <div
          ref={joystickRef}
          data-testid="pan-joystick"
          className={`pan-joystick ${joyActive ? 'is-active' : ''}`}
          title={t.joystickLabel}
          role="application"
          aria-label={t.joystickLabel}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            joyActiveRef.current = true;
            setJoyActive(true);
            updateJoystickFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!joyActiveRef.current) return;
            updateJoystickFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            resetJoystick();
          }}
          onPointerCancel={resetJoystick}
        >
          <span className="pan-joystick__crosshair pan-joystick__crosshair--h" />
          <span className="pan-joystick__crosshair pan-joystick__crosshair--v" />
          <span
            className="pan-joystick__puck"
            style={{
              transform: `translate(calc(-50% + ${puckOffset.x.toFixed(1)}px), calc(-50% + ${puckOffset.y.toFixed(1)}px))`,
            }}
          />
        </div>

        <div className="navigator-controls-stack">
          {/* Interactive Zoom Wheel & Reset/Center Toolbar */}
          <div className="camera-toolbar">
            <button
              type="button"
              data-testid="zoom-out-btn"
              className="icon-btn"
              title={t.zoomOut}
              aria-label={t.zoomOut}
              onClick={() => onZoomBy(1.26)}
            >
              <ZoomOut size={15} strokeWidth={1.5} />
            </button>

            <div
              ref={zoomTrackRef}
              data-testid="zoom-wheel"
              className={`zoom-wheel-drum ${wheelDragging ? 'is-active' : ''}`}
              role="slider"
              tabIndex={0}
              aria-label={t.zoomWheelLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={zoomPct}
              title={t.zoomWheelLabel}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                wheelDraggingRef.current = true;
                setWheelDragging(true);
                updateZoomFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!wheelDraggingRef.current) return;
                updateZoomFromPointer(e.clientX);
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                wheelDraggingRef.current = false;
                setWheelDragging(false);
              }}
              onPointerCancel={() => {
                wheelDraggingRef.current = false;
                setWheelDragging(false);
              }}
              onWheel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onZoomNormalized(cameraState.zoomNormalized - Math.sign(e.deltaY) * 0.055);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  onZoomNormalized(cameraState.zoomNormalized + 0.06);
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  onZoomNormalized(cameraState.zoomNormalized - 0.06);
                }
              }}
            >
              <div
                className="zoom-wheel-drum__knurl"
                style={{ backgroundPositionX: `${Math.round(cameraState.zoomNormalized * 64)}px` }}
              />
              <span
                className="zoom-wheel-drum__thumb"
                style={{ left: `${zoomPct}%` }}
              />
            </div>

            <button
              type="button"
              data-testid="zoom-in-btn"
              className="icon-btn"
              title={t.zoomIn}
              aria-label={t.zoomIn}
              onClick={() => onZoomBy(0.78)}
            >
              <ZoomIn size={15} strokeWidth={1.5} />
            </button>

            <span className="zoom-readout mono-num">{zoomPct}%</span>

            <span className="toolbar-divider" />

            <button
              type="button"
              data-testid="reset-center-btn"
              className="toolbar-text-btn toolbar-text-btn--brass"
              onClick={onResetAndCenter}
              title={t.resetCenter}
            >
              <RotateCcw size={13} strokeWidth={1.6} />
              <span>{t.resetCenter}</span>
            </button>
          </div>

          {/* Secondary Mode Badge & Tree Reveal Actions */}
          <div className="camera-subbar">
            <span data-testid="camera-mode-badge" className="camera-mode-pill mono-num">
              <Compass size={11} strokeWidth={1.6} className="brass-icon" />
              {modeLabel}
            </span>

            {hasFocus && (
              <button
                type="button"
                className="toolbar-text-btn toolbar-text-btn--chip"
                onClick={onClearFocus}
              >
                <Eye size={12} strokeWidth={1.5} />
                {t.clearFocus}
              </button>
            )}

            {viewMode === 'progressive' && (
              <>
                <button
                  type="button"
                  className="toolbar-text-btn toolbar-text-btn--chip"
                  onClick={onUnfurlAll}
                >
                  <Expand size={12} strokeWidth={1.5} />
                  {t.unfurlAll}
                </button>
                <button
                  type="button"
                  className="toolbar-text-btn toolbar-text-btn--chip"
                  onClick={onFocusWindow}
                >
                  <Minimize2 size={12} strokeWidth={1.5} />
                  {t.focusWindow}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="hud-hint">{t.cameraHint}</p>
    </div>
  );
};
