import React, { useRef, useState } from 'react';
import { Crosshair, MapPin, Ruler, Trash2, Upload } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { EstateMapPin } from '../types/domain';
import { generateId } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { Button, InsetGroup, InsetRow, SegmentedControl } from './ui';

interface EstateMapCanvasProps {
  /** If provided, tapping the map assigns the pin to this client and returns */
  pinForClientId?: string;
  pinForClientLabel?: string;
  onPinPlaced?: (pin: EstateMapPin) => void;
}

type MapMode = 'pin' | 'calibrate';

export const EstateMapCanvas: React.FC<EstateMapCanvasProps> = ({
  pinForClientId,
  pinForClientLabel,
  onPinPlaced,
}) => {
  const { state, estateMapImage, setEstateMapData, updateEstateMapConfig, updateClient, showToast } =
    useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [mode, setMode] = useState<MapMode>('pin');
  const [pendingLabel, setPendingLabel] = useState(pinForClientLabel ?? '');
  const [calibStep, setCalibStep] = useState<'a' | 'b' | 'distance'>('a');
  const [tempA, setTempA] = useState<{ x: number; y: number } | null>(
    state.estate_map.scale_point_a,
  );
  const [tempB, setTempB] = useState<{ x: number; y: number } | null>(
    state.estate_map.scale_point_b,
  );
  const [realMetersInput, setRealMetersInput] = useState(
    state.estate_map.scale_meters ? String(state.estate_map.scale_meters) : '100',
  );
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = async () => {
        await setEstateMapData(dataUrl, {
          image_name: file.name,
          width: img.naturalWidth,
          height: img.naturalHeight,
          scale_point_a: null,
          scale_point_b: null,
          scale_meters: null,
          meters_per_unit: null,
        });
        showToast('Estate map uploaded');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleMapTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    triggerHaptic('light');

    if (mode === 'calibrate') {
      if (calibStep === 'a') {
        setTempA({ x, y });
        setTempB(null);
        setCalibStep('b');
      } else if (calibStep === 'b') {
        setTempB({ x, y });
        setCalibStep('distance');
      }
      return;
    }

    // Place pin
    const label = pinForClientLabel || pendingLabel.trim() || `Stand pin ${state.estate_map.pins.length + 1}`;
    const existingForClient = pinForClientId
      ? state.estate_map.pins.find((p) => p.client_id === pinForClientId)
      : undefined;

    const newPin: EstateMapPin = {
      id: existingForClient?.id ?? generateId('pin'),
      client_id: pinForClientId,
      label,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
    };

    const nextPins = existingForClient
      ? state.estate_map.pins.map((p) => (p.id === existingForClient.id ? newPin : p))
      : [...state.estate_map.pins, newPin];

    updateEstateMapConfig({ pins: nextPins });

    if (pinForClientId) {
      updateClient(pinForClientId, { location_source: 'map_pin' });
      onPinPlaced?.(newPin);
    } else {
      setPendingLabel('');
    }
    setSelectedPinId(newPin.id);
    showToast('Pin placed on estate map');
  };

  const applyCalibration = () => {
    if (!tempA || !tempB) return;
    const meters = parseFloat(realMetersInput);
    if (!Number.isFinite(meters) || meters <= 0) {
      showToast('Enter a valid distance in metres');
      return;
    }
    const aspect =
      state.estate_map.width > 0 && state.estate_map.height > 0
        ? state.estate_map.height / state.estate_map.width
        : 1;
    const dx = tempB.x - tempA.x;
    const dy = (tempB.y - tempA.y) * aspect;
    const normDist = Math.hypot(dx, dy);
    if (normDist < 0.005) {
      showToast('Tap two points further apart');
      return;
    }
    const metersPerUnit = meters / normDist;
    updateEstateMapConfig({
      scale_point_a: tempA,
      scale_point_b: tempB,
      scale_meters: meters,
      meters_per_unit: metersPerUnit,
    });
    setMode('pin');
    setCalibStep('a');
    showToast('Scale calibrated');
  };

  const getDistanceBetweenPins = (a: EstateMapPin, b: EstateMapPin): number | null => {
    if (!state.estate_map.meters_per_unit) return null;
    const aspect =
      state.estate_map.width > 0 && state.estate_map.height > 0
        ? state.estate_map.height / state.estate_map.width
        : 1;
    const dx = b.x - a.x;
    const dy = (b.y - a.y) * aspect;
    return Math.round(Math.hypot(dx, dy) * state.estate_map.meters_per_unit);
  };

  const removePin = (id: string) => {
    updateEstateMapConfig({
      pins: state.estate_map.pins.filter((p) => p.id !== id),
    });
    if (selectedPinId === id) setSelectedPinId(null);
    showToast('Pin removed');
  };

  const selectedPin = state.estate_map.pins.find((p) => p.id === selectedPinId) ?? null;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {!estateMapImage ? (
        <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center mx-auto">
            <Upload className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h3 className="type-headline text-[var(--text-primary)]">Upload estate map</h3>
            <p className="type-subhead text-[var(--text-secondary)]">
              Add a photo or layout of {state.settings.estate_name} so you can tap to drop house pins and measure walking distances.
            </p>
          </div>
          <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
            Choose estate image
          </Button>
        </div>
      ) : (
        <>
          {!pinForClientId && (
            <SegmentedControl
              value={mode}
              onChange={(m) => {
                setMode(m);
                if (m === 'calibrate') {
                  setCalibStep('a');
                  setTempA(null);
                  setTempB(null);
                }
              }}
              options={[
                { value: 'pin', label: 'Place pins' },
                { value: 'calibrate', label: 'Calibrate scale' },
              ]}
            />
          )}

          {mode === 'pin' && !pinForClientId && (
            <div className="flex gap-2">
              <input
                type="text"
                value={pendingLabel}
                onChange={(e) => setPendingLabel(e.target.value)}
                placeholder="Label for next pin (e.g. Stand 12)"
                className="flex-1 h-[44px] px-3.5 rounded-[12px] bg-[var(--bg-surface)] hairline-all text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
              />
              <Button
                variant="tinted"
                icon={<Upload className="w-4 h-4" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Replace
              </Button>
            </div>
          )}

          {mode === 'calibrate' && (
            <div className="bg-[var(--bg-surface)] rounded-[14px] hairline-all p-3.5 space-y-3">
              <div className="flex items-center gap-2 text-[15px] font-medium text-[var(--text-primary)]">
                <Ruler className="w-4 h-4 text-[#007AFF]" />
                <span>
                  {calibStep === 'a' && 'Tap the first reference point on the map'}
                  {calibStep === 'b' && 'Tap the second reference point on the map'}
                  {calibStep === 'distance' && 'Enter the real distance between those two points'}
                </span>
              </div>
              {calibStep === 'distance' && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={realMetersInput}
                    onChange={(e) => setRealMetersInput(e.target.value)}
                    className="w-28 h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)]"
                    placeholder="100"
                  />
                  <span className="text-[15px] text-[var(--text-secondary)]">metres</span>
                  <Button variant="primary" className="ml-auto !h-[44px]" onClick={applyCalibration}>
                    Save scale
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Interactive Map Canvas */}
          <div className="relative rounded-[16px] overflow-hidden hairline-all bg-[var(--bg-secondary)]">
            <div
              onClick={handleMapTap}
              className="relative w-full cursor-crosshair select-none"
            >
              <img
                ref={imgRef}
                src={estateMapImage}
                alt={`${state.settings.estate_name} layout`}
                className="w-full h-auto block pointer-events-none"
                referrerPolicy="no-referrer"
              />

              {/* Calibration line */}
              {tempA && tempB && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <line
                    x1={tempA.x * 100}
                    y1={tempA.y * 100}
                    x2={tempB.x * 100}
                    y2={tempB.y * 100}
                    stroke="#FF9500"
                    strokeWidth="0.8"
                    strokeDasharray="2 1.5"
                  />
                </svg>
              )}

              {tempA && (
                <div
                  style={{ left: `${tempA.x * 100}%`, top: `${tempA.y * 100}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#FF9500] border-2 border-white shadow pointer-events-none"
                />
              )}
              {tempB && (
                <div
                  style={{ left: `${tempB.x * 100}%`, top: `${tempB.y * 100}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#FF9500] border-2 border-white shadow pointer-events-none"
                />
              )}

              {/* Saved Pins */}
              {state.estate_map.pins.map((pin) => {
                const isSelected = pin.id === selectedPinId;
                return (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPinId(pin.id);
                    }}
                    style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
                    className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center group focus:outline-none"
                    title={pin.label}
                  >
                    <span
                      className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold whitespace-nowrap shadow-sm mb-0.5 ${
                        isSelected
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[#1D1D1F]/85 text-white'
                      }`}
                    >
                      {pin.label}
                    </span>
                    <MapPin
                      className={`w-6 h-6 drop-shadow ${
                        isSelected ? 'text-[#007AFF] fill-[#007AFF]' : 'text-[#FF3B30] fill-[#FF3B30]'
                      }`}
                      stroke="#FFFFFF"
                      strokeWidth={1.75}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scale status */}
          <div className="px-1 flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
            <span>
              {state.estate_map.meters_per_unit
                ? `Scale calibrated (${state.estate_map.scale_meters} m reference)`
                : 'Scale not calibrated yet'}
            </span>
            <span>{state.estate_map.pins.length} pins</span>
          </div>

          {!pinForClientId && state.estate_map.pins.length > 0 && (
            <InsetGroup
              header="Saved map pins"
              footer={
                selectedPin && state.estate_map.meters_per_unit
                  ? `Showing distance from ${selectedPin.label}`
                  : undefined
              }
            >
              {state.estate_map.pins.map((pin) => {
                const dist =
                  selectedPin && selectedPin.id !== pin.id
                    ? getDistanceBetweenPins(selectedPin, pin)
                    : null;
                return (
                  <InsetRow
                    key={pin.id}
                    leadingIcon={<Crosshair className="w-4 h-4" />}
                    title={pin.label}
                    subtitle={`x ${Math.round(pin.x * 100)}% · y ${Math.round(pin.y * 100)}%`}
                    trailingValue={dist !== null ? `${dist} m` : undefined}
                    onClick={() => setSelectedPinId(pin.id)}
                    rightControl={
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removePin(pin.id);
                        }}
                        aria-label={`Remove ${pin.label}`}
                        className="w-10 h-10 flex items-center justify-center text-[#FF3B30]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    }
                  />
                );
              })}
            </InsetGroup>
          )}
        </>
      )}
    </div>
  );
};
