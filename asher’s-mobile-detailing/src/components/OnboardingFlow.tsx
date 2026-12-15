import React, { useState } from 'react';
import { MapPin, Navigation, Search, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { DayOfWeek } from '../types/domain';
import { DAY_LABELS, DAYS_ORDERED, formatZAR, parseMapCoordinates } from '../utils/format';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../utils/pricing';
import {
  Button,
  CarAndBucketIllustration,
  InsetGroup,
  InsetRow,
  SelectableChips,
  Stepper,
  TimeWheelPicker,
} from './ui';

export const OnboardingFlow: React.FC = () => {
  const { state, updateSettings, addStreet, removeStreet, showToast } = useApp();
  const [step, setStep] = useState(0); // 0..5 (6 screens)

  // Step 2: Location
  const [estateName, setEstateName] = useState(state.settings.estate_name);
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  // Step 3: Streets
  const [streetInput, setStreetInput] = useState('');
  const [standsInput, setStandsInput] = useState('');

  // Step 5: Working days & hours
  const [workingDays, setWorkingDays] = useState<DayOfWeek[]>(state.settings.working_days);
  const [dayStart, setDayStart] = useState(state.settings.day_start);
  const [dayEnd, setDayEnd] = useState(state.settings.day_end);

  // Step 6: Monthly target
  const [monthlyTarget, setMonthlyTarget] = useState(state.settings.monthly_take_home_target);

  const finishOnboarding = () => {
    updateSettings({
      estate_name: estateName.trim() || state.settings.estate_name,
      working_days: workingDays,
      day_start: dayStart,
      day_end: dayEnd,
      monthly_take_home_target: monthlyTarget,
      onboarding_completed: true,
    });
  };

  const skipStep = () => {
    if (step >= 5) {
      finishOnboarding();
    } else {
      setStep((s) => s + 1);
    }
  };

  const handleUseGPS = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        updateSettings({
          estate_latitude: Number(pos.coords.latitude.toFixed(6)),
          estate_longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        showToast('Estate location saved');
      },
      () => {
        setGpsBusy(false);
        showToast('Allow location permission or search for the estate');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSearchPlace = async () => {
    const q = placeQuery.trim();
    if (!q) return;
    const direct = parseMapCoordinates(q);
    if (direct) {
      updateSettings({
        estate_latitude: Number(direct.lat.toFixed(6)),
        estate_longitude: Number(direct.lng.toFixed(6)),
      });
      showToast('Coordinates saved');
      return;
    }
    setSearchingPlace(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as { lat: string; lon: string; display_name?: string }[];
      if (data && data[0]) {
        updateSettings({
          estate_latitude: Number(parseFloat(data[0].lat).toFixed(6)),
          estate_longitude: Number(parseFloat(data[0].lon).toFixed(6)),
        });
        showToast('Location found');
      } else {
        showToast('No match found — try adding Pretoria or South Africa');
      }
    } catch {
      showToast('Could not search online — paste a map link instead');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleAddStreet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!streetInput.trim()) return;
    const stands = standsInput ? parseInt(standsInput, 10) : undefined;
    addStreet(streetInput.trim(), Number.isFinite(stands) ? stands : undefined);
    setStreetInput('');
    setStandsInput('');
  };

  const cards2027 = state.price_cards.filter((c) => c.effective_from === '2027-01-01');

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] flex flex-col">
      {/* Top progress & Skip */}
      <div className="pt-safe px-4 py-3 flex items-center justify-between max-w-[560px] w-full mx-auto">
        <div className="flex items-center gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                i === step
                  ? 'w-5 bg-[#007AFF]'
                  : i < step
                  ? 'w-2 bg-[#007AFF]/45'
                  : 'w-2 bg-[var(--separator)]'
              }`}
            />
          ))}
        </div>
        <Button variant="plain" onClick={skipStep}>
          {step === 5 ? 'Skip' : 'Skip'}
        </Button>
      </div>

      {/* Main Content */}
      <main className="flex-1 px-4 py-4 flex flex-col justify-between max-w-[560px] w-full mx-auto">
        {step === 0 && (
          <div className="my-auto py-8 space-y-6 text-center">
            <div className="flex justify-center">
              <CarAndBucketIllustration />
            </div>
            <div className="space-y-2">
              <h1 className="type-large-title text-[var(--text-primary)]">
                {state.settings.business_name}
              </h1>
              <p className="type-body text-[var(--text-secondary)]">
                {state.settings.tagline}
              </p>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5 pt-2">
            <div className="space-y-1">
              <h1 className="type-title-1 text-[var(--text-primary)]">Estate location</h1>
              <p className="type-subhead text-[var(--text-secondary)]">
                Used for local weather and street distance estimates.
              </p>
            </div>

            <label className="block">
              <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                Estate name
              </span>
              <input
                type="text"
                value={estateName}
                onChange={(e) => setEstateName(e.target.value)}
                className="w-full h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)] focus:outline-2 focus:outline-[#007AFF]"
              />
            </label>

            <Button
              variant="tinted"
              fullWidth
              disabled={gpsBusy}
              icon={<Navigation className="w-4 h-4" />}
              onClick={handleUseGPS}
            >
              {gpsBusy ? 'Reading location…' : 'Use my current location'}
            </Button>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Search estate or paste coordinates"
                  className="w-full h-[46px] pl-10 pr-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                />
              </div>
              <Button
                variant="tinted"
                className="!h-[46px]"
                disabled={searchingPlace}
                onClick={handleSearchPlace}
              >
                {searchingPlace ? 'Searching…' : 'Search'}
              </Button>
            </div>

            {state.settings.estate_latitude !== null && state.settings.estate_longitude !== null && (
              <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--bg-secondary)] flex items-center gap-2 text-[14px] text-[#34C759] font-medium tabular-nums">
                <MapPin className="w-4 h-4 shrink-0" />
                <span>
                  {state.settings.estate_latitude}, {state.settings.estate_longitude}
                </span>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5 pt-2">
            <div className="space-y-1">
              <h1 className="type-title-1 text-[var(--text-primary)]">Add your streets</h1>
              <p className="type-subhead text-[var(--text-secondary)]">
                Add the streets in {estateName || state.settings.estate_name} so selecting a client is one tap.
              </p>
            </div>

            <form onSubmit={handleAddStreet} className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={streetInput}
                  onChange={(e) => setStreetInput(e.target.value)}
                  placeholder="Street name"
                  className="flex-1 h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  value={standsInput}
                  onChange={(e) => setStandsInput(e.target.value)}
                  placeholder="Stands"
                  className="w-24 h-[48px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                />
                <Button type="submit" variant="tinted" className="!h-[48px]">
                  Add
                </Button>
              </div>
            </form>

            {state.streets.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {state.streets.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1.5 min-h-[40px] pl-3.5 pr-2 py-1.5 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                  >
                    <span>
                      {s.name}
                      {s.stands_count ? ` (${s.stands_count})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStreet(s.id)}
                      aria-label={`Remove ${s.name}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5 pt-2">
            <div className="space-y-1">
              <h1 className="type-title-1 text-[var(--text-primary)]">Confirm your prices</h1>
              <p className="type-subhead text-[var(--text-secondary)]">
                2027 price card effective 1 January 2027. You can adjust any rate in Settings.
              </p>
            </div>

            <InsetGroup>
              {CATEGORY_ORDER.map((cat) => {
                const row = cards2027.find((c) => c.category === cat);
                if (!row) return null;
                return (
                  <InsetRow
                    key={row.id}
                    title={CATEGORY_LABELS[cat]}
                    trailingValue={`${formatZAR(row.standard_price)} · ${formatZAR(
                      row.regular_price,
                    )} regular`}
                  />
                );
              })}
            </InsetGroup>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5 pt-2">
            <div className="space-y-1">
              <h1 className="type-title-1 text-[var(--text-primary)]">Working days and hours</h1>
              <p className="type-subhead text-[var(--text-secondary)]">
                Pick the days you normally wash and your start and finish times.
              </p>
            </div>

            <SelectableChips
              mode="multi"
              options={DAYS_ORDERED.map((d) => ({ value: d, label: DAY_LABELS[d].short }))}
              value={workingDays}
              onChange={setWorkingDays}
            />

            <div className="grid grid-cols-2 gap-3">
              <TimeWheelPicker label="Start" value={dayStart} onChange={setDayStart} />
              <TimeWheelPicker label="Finish" value={dayEnd} onChange={setDayEnd} />
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-6 pt-2">
            <div className="space-y-1">
              <h1 className="type-title-1 text-[var(--text-primary)]">Monthly take-home target</h1>
              <p className="type-subhead text-[var(--text-secondary)]">
                Set what you want to clear each month after costs.
              </p>
            </div>

            <div className="p-6 rounded-[16px] bg-[var(--bg-surface)] hairline-all flex flex-col items-center gap-4">
              <div className="type-large-title tabular-nums text-[var(--text-primary)]">
                {formatZAR(monthlyTarget)}
              </div>
              <Stepper
                value={monthlyTarget}
                onChange={setMonthlyTarget}
                min={1000}
                max={60000}
                step={500}
                label="Monthly take-home target"
              />
            </div>
          </div>
        )}

        {/* Bottom Primary Thumb Action */}
        <div className="pt-6 pb-4 pb-safe">
          {step === 0 && (
            <Button variant="primary" fullWidth onClick={() => setStep(1)}>
              Get started
            </Button>
          )}
          {step === 1 && (
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                updateSettings({ estate_name: estateName.trim() || state.settings.estate_name });
                setStep(2);
              }}
            >
              Continue
            </Button>
          )}
          {step === 2 && (
            <Button variant="primary" fullWidth onClick={() => setStep(3)}>
              Continue
            </Button>
          )}
          {step === 3 && (
            <Button variant="primary" fullWidth onClick={() => setStep(4)}>
              Accept prices
            </Button>
          )}
          {step === 4 && (
            <Button variant="primary" fullWidth onClick={() => setStep(5)}>
              Continue
            </Button>
          )}
          {step === 5 && (
            <Button variant="primary" fullWidth onClick={finishOnboarding}>
              Open Today
            </Button>
          )}
        </div>
      </main>
    </div>
  );
};
