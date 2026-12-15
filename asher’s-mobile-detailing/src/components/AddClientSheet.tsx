import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Contact, Link2, MapPin, Navigation } from 'lucide-react';
import { VEHICLE_COLOURS } from '../data/seed';
import { useApp } from '../store/AppContext';
import type {
  BakkieCabType,
  CaravanLengthBand,
  CatalogueCategory,
  Client,
  ClientSource,
  DayOfWeek,
  StandingSlot,
  VehicleCategory,
} from '../types/domain';
import {
  DAY_LABELS,
  DAYS_ORDERED,
  formatMinutes,
  formatZAR,
  parseMapCoordinates,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  CARAVAN_LENGTH_LABELS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  getExpectedDurationMinutes,
  getPriceForCategory,
  resolveVehicleCategory,
} from '../utils/pricing';
import { EstateMapCanvas } from './EstateMapCanvas';
import {
  BottomSheet,
  Button,
  SearchableSelect,
  SegmentedControl,
  SelectableChips,
  TimeWheelPicker,
} from './ui';

interface AddClientSheetProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (client: Client) => void;
}

const SOURCE_OPTIONS: { value: ClientSource; label: string }[] = [
  { value: 'estate_group', label: 'Estate group' },
  { value: 'referral', label: 'Referral' },
  { value: 'seen_washing', label: 'Seen washing' },
  { value: 'poster', label: 'Poster' },
  { value: 'cold_text', label: 'Cold text' },
  { value: 'other', label: 'Other' },
];

export const AddClientSheet: React.FC<AddClientSheetProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const {
    state,
    estateMapImage,
    addStreet,
    addClient,
    updateClient,
    addCatalogueItem,
    showToast,
  } = useApp();

  const [step, setStep] = useState<'form' | 'location' | 'map'>('form');
  const [savedClient, setSavedClient] = useState<Client | null>(null);

  // Core required fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [streetId, setStreetId] = useState(state.streets[0]?.id ?? '');
  const [newStreetName, setNewStreetName] = useState('');
  const [showNewStreet, setShowNewStreet] = useState(state.streets.length === 0);
  const [standNumber, setStandNumber] = useState('');

  // Vehicle
  const [selectedMake, setSelectedMake] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [manualCategory, setManualCategory] = useState<VehicleCategory>('small');
  const [hatchSizeOverride, setHatchSizeOverride] = useState<'small' | 'big_hatchback' | null>(null);
  const [colour, setColour] = useState('White');
  const [cabType, setCabType] = useState<BakkieCabType>('double');
  const [caravanLength, setCaravanLength] = useState<CaravanLengthBand>('4_5_to_6m');

  // Standing slot, source, POPIA consent & optional birthday
  const [standingSlot, setStandingSlot] = useState<StandingSlot>('none');
  const [preferredDay, setPreferredDay] = useState<DayOfWeek>('sat');
  const [preferredTime, setPreferredTime] = useState('08:00');
  const [source, setSource] = useState<ClientSource>('estate_group');
  const [referredById, setReferredById] = useState<string>('');
  const [referralCodeUsed, setReferralCodeUsed] = useState<string>('');
  const [consentSource, setConsentSource] = useState('WhatsApp');
  const [birthday, setBirthday] = useState('');

  // Post-save location step
  const [mapLinkInput, setMapLinkInput] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);

  // Bug fix: keep streetId aligned if streets were added/removed before sheet opens
  useEffect(() => {
    if (!open) return;
    if (!streetId || !state.streets.some((s) => s.id === streetId)) {
      setStreetId(state.streets[0]?.id ?? '');
      setShowNewStreet(state.streets.length === 0);
    }
  }, [open, state.streets, streetId]);

  const potentialDuplicate = useMemo(() => {
    const cleanPhone = phone.replace(/[^0-9]/g, '').slice(-9);
    const cleanName = fullName.trim().toLowerCase();
    return (
      state.clients.find((c) => {
        const cp = c.phone.replace(/[^0-9]/g, '').slice(-9);
        if (cleanPhone.length >= 7 && cp === cleanPhone) return true;
        if (cleanName.length >= 4 && c.full_name.trim().toLowerCase() === cleanName) return true;
        return false;
      }) ?? null
    );
  }, [fullName, phone, state.clients]);

  const resetForm = () => {
    setStep('form');
    setSavedClient(null);
    setFullName('');
    setPhone('');
    setStreetId(state.streets[0]?.id ?? '');
    setNewStreetName('');
    setShowNewStreet(state.streets.length === 0);
    setStandNumber('');
    setSelectedMake('');
    setSelectedModel('');
    setManualCategory('small');
    setHatchSizeOverride(null);
    setColour('White');
    setCabType('double');
    setCaravanLength('4_5_to_6m');
    setStandingSlot('none');
    setPreferredDay('sat');
    setPreferredTime('08:00');
    setSource('estate_group');
    setReferredById('');
    setReferralCodeUsed('');
    setConsentSource('WhatsApp');
    setBirthday('');
    setMapLinkInput('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  // Contact Picker API (Android Chrome / supported browsers)
  const supportsContacts =
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select ===
      'function';

  const handlePickContact = async () => {
    try {
      const contactsApi = (
        navigator as unknown as {
          contacts: {
            select: (
              props: string[],
              opts?: { multiple?: boolean },
            ) => Promise<{ name?: string[]; tel?: string[] }[]>;
          };
        }
      ).contacts;
      const picked = await contactsApi.select(['name', 'tel'], { multiple: false });
      if (picked && picked[0]) {
        if (picked[0].name?.[0] && !fullName.trim()) {
          setFullName(picked[0].name[0]);
        }
        if (picked[0].tel?.[0]) {
          setPhone(picked[0].tel[0]);
        }
      }
    } catch {
      showToast('Could not open contacts — type or paste the number');
    }
  };

  const makeOptions = useMemo(() => {
    const unique = Array.from(new Set(state.vehicle_catalogue.map((v) => v.make))).sort();
    return unique.map((make) => ({ value: make, label: make }));
  }, [state.vehicle_catalogue]);

  const modelOptions = useMemo(() => {
    const items = selectedMake
      ? state.vehicle_catalogue.filter(
          (v) => v.make.toLowerCase() === selectedMake.toLowerCase(),
        )
      : state.vehicle_catalogue;
    return items.map((v) => ({
      value: v.model,
      label: v.model,
      subtitle: `${v.make} · ${
        v.category === 'compact_crossover'
          ? CATEGORY_LABELS[state.settings.compact_crossover_category]
          : CATEGORY_LABELS[v.category]
      }`,
    }));
  }, [selectedMake, state.settings.compact_crossover_category, state.vehicle_catalogue]);

  const matchedCatalogue = useMemo(() => {
    if (!selectedModel) return null;
    return (
      state.vehicle_catalogue.find(
        (v) =>
          v.model.toLowerCase() === selectedModel.toLowerCase() &&
          (!selectedMake || v.make.toLowerCase() === selectedMake.toLowerCase()),
      ) ?? null
    );
  }, [selectedMake, selectedModel, state.vehicle_catalogue]);

  const isUnknownModel = Boolean(selectedModel && !matchedCatalogue);
  const showHatchSizePicker =
    Boolean(matchedCatalogue?.is_hatchback) ||
    (!matchedCatalogue && (manualCategory === 'small' || manualCategory === 'big_hatchback'));

  const resolvedCategory: VehicleCategory = useMemo(() => {
    if (hatchSizeOverride && showHatchSizePicker) return hatchSizeOverride;
    if (matchedCatalogue) {
      return resolveVehicleCategory(matchedCatalogue.category, state.settings);
    }
    return manualCategory;
  }, [hatchSizeOverride, manualCategory, matchedCatalogue, showHatchSizePicker, state.settings]);

  // Show 2027 price card rate in the Add Client summary
  const priceInfo = useMemo(
    () =>
      getPriceForCategory(
        resolvedCategory,
        state.price_cards,
        state.settings,
        '2027-01-01',
        resolvedCategory === 'caravan' ? caravanLength : undefined,
      ),
    [caravanLength, resolvedCategory, state.price_cards, state.settings],
  );

  const duoMins = getExpectedDurationMinutes(resolvedCategory, false, state.settings);
  const soloMins = getExpectedDurationMinutes(resolvedCategory, true, state.settings);

  const streetOptions = useMemo(
    () => state.streets.map((s) => ({ value: s.id, label: s.name })),
    [state.streets],
  );

  const handleQuickAddStreet = () => {
    const added = addStreet(newStreetName);
    if (added) {
      setStreetId(added.id);
      setNewStreetName('');
      setShowNewStreet(false);
    }
  };

  const canSubmit = Boolean(
    fullName.trim() && phone.trim() && (streetId || newStreetName.trim()),
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    let finalStreetId = streetId;
    if (!finalStreetId && newStreetName.trim()) {
      const createdStreet = addStreet(newStreetName.trim());
      if (createdStreet) finalStreetId = createdStreet.id;
    }

    // If unknown model entered with make, remember it in the catalogue
    let rawCategoryToStore: CatalogueCategory = resolvedCategory;
    if (matchedCatalogue && !hatchSizeOverride) {
      rawCategoryToStore = matchedCatalogue.category;
    } else if (isUnknownModel && selectedMake.trim() && selectedModel.trim()) {
      addCatalogueItem({
        make: selectedMake.trim(),
        model: selectedModel.trim(),
        category: resolvedCategory,
        default_duration_minutes: duoMins,
        typical_dirt: 2,
      });
    }

    const { client } = addClient({
      full_name: fullName,
      phone,
      street_id: finalStreetId,
      stand_number: standNumber,
      standing_slot: standingSlot,
      preferred_day: standingSlot !== 'none' ? preferredDay : null,
      preferred_time_window: standingSlot !== 'none' ? preferredTime : '',
      source,
      consent_source: consentSource,
      birthday: birthday.trim() ? birthday.trim() : null,
      referred_by: referredById || null,
      referral_code_used: referralCodeUsed.trim() || undefined,
      vehicle:
        selectedMake || selectedModel
          ? {
              make: selectedMake || matchedCatalogue?.make || 'Unknown',
              model: selectedModel || 'Standard vehicle',
              category: rawCategoryToStore,
              colour,
              cab_type: resolvedCategory === 'bakkie' ? cabType : undefined,
              caravan_length_band:
                resolvedCategory === 'caravan' ? caravanLength : undefined,
            }
          : undefined,
    });

    triggerHaptic('success');
    setSavedClient(client);
    onCreated?.(client);
    setStep('location');
  };

  const handleSaveGPS = () => {
    if (!savedClient) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const accuracy = Math.round(pos.coords.accuracy || 0);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        updateClient(savedClient.id, {
          latitude: lat,
          longitude: lng,
          location_accuracy_m: accuracy,
          location_source: 'gps',
        });
        setSavedClient((prev) =>
          prev
            ? {
                ...prev,
                latitude: lat,
                longitude: lng,
                location_accuracy_m: accuracy,
                location_source: 'gps',
              }
            : null,
        );
        triggerHaptic('success');
        if (accuracy > 50) {
          showToast(`Saved (${accuracy} m) — step outside for a tighter pin`);
        } else {
          showToast(`House location saved (${accuracy} m)`);
        }
      },
      () => {
        setGpsBusy(false);
        showToast('Could not read GPS — allow location permission or paste a link');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleParseMapLink = () => {
    if (!savedClient) return;
    const coords = parseMapCoordinates(mapLinkInput);
    if (!coords) {
      showToast('Paste a Google Maps or Apple Maps link with coordinates');
      return;
    }
    updateClient(savedClient.id, {
      latitude: Number(coords.lat.toFixed(6)),
      longitude: Number(coords.lng.toFixed(6)),
      location_source: 'pasted_link',
    });
    setSavedClient((prev) =>
      prev
        ? {
            ...prev,
            latitude: Number(coords.lat.toFixed(6)),
            longitude: Number(coords.lng.toFixed(6)),
            location_source: 'pasted_link',
          }
        : null,
    );
    setMapLinkInput('');
    triggerHaptic('success');
    showToast('Coordinates saved');
  };

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title={
        step === 'form'
          ? 'Add client'
          : step === 'map'
          ? 'Pin on estate map'
          : 'Save house location'
      }
      height="large"
      footer={
        step === 'form' ? (
          <Button
            variant="primary"
            fullWidth
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            Add client
          </Button>
        ) : step === 'location' ? (
          <Button variant="primary" fullWidth onClick={handleClose}>
            Done
          </Button>
        ) : (
          <Button variant="tinted" fullWidth onClick={() => setStep('location')}>
            Back
          </Button>
        )
      }
    >
      {step === 'form' && (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Name & Phone */}
          <div className="space-y-3">
            <label className="block">
              <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Name</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Client name"
                className="w-full h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
              />
            </label>

            <div>
              <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                Phone / WhatsApp
              </span>
              <div className="flex gap-2">
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="082 123 4567"
                  className="flex-1 h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                />
                {supportsContacts && (
                  <Button
                    variant="tinted"
                    className="!h-[48px]"
                    icon={<Contact className="w-4 h-4" />}
                    onClick={handlePickContact}
                  >
                    Contacts
                  </Button>
                )}
              </div>
            </div>

            {potentialDuplicate && (
              <div className="p-3 rounded-[12px] bg-[#FF9500]/12 flex items-center gap-2 text-[13px] text-[#C97000] dark:text-[#FF9F0A]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Matches existing client: <strong>{potentialDuplicate.full_name}</strong> ({potentialDuplicate.street})
                </span>
              </div>
            )}
          </div>

          {/* Street & Stand Number */}
          <div className="space-y-3">
            {state.streets.length > 0 && !showNewStreet ? (
              <div className="space-y-1.5">
                <SearchableSelect
                  label="Street"
                  placeholder="Choose street"
                  options={streetOptions}
                  value={streetId}
                  onChange={setStreetId}
                />
                <button
                  type="button"
                  onClick={() => setShowNewStreet(true)}
                  className="text-[14px] text-[#007AFF] font-medium px-1 py-1"
                >
                  Add a new street
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <span className="block text-[13px] text-[var(--text-secondary)]">Street</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newStreetName}
                    onChange={(e) => setNewStreetName(e.target.value)}
                    placeholder="Street name (e.g. Acacia Avenue)"
                    className="flex-1 h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                  />
                  {newStreetName.trim() && (
                    <Button variant="tinted" className="!h-[48px]" onClick={handleQuickAddStreet}>
                      Add
                    </Button>
                  )}
                </div>
                {state.streets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowNewStreet(false)}
                    className="text-[14px] text-[#007AFF] font-medium px-1"
                  >
                    Choose existing street
                  </button>
                )}
              </div>
            )}

            <label className="block">
              <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                Stand number (optional)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={standNumber}
                onChange={(e) => setStandNumber(e.target.value)}
                placeholder="Stand number"
                className="w-full h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
              />
            </label>
          </div>

          {/* Vehicle */}
          <div className="space-y-3 pt-1">
            <div className="text-[15px] font-medium text-[var(--text-secondary)]">
              Vehicle (optional)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <SearchableSelect
                label="Make"
                placeholder="Choose make"
                options={makeOptions}
                value={selectedMake}
                recents={state.recent_makes}
                allowCustom
                customLabel={(q) => `Use make “${q}”`}
                onChange={(val) => {
                  setSelectedMake(val);
                  setSelectedModel('');
                  setHatchSizeOverride(null);
                }}
              />
              <SearchableSelect
                label="Model"
                placeholder="Choose model"
                options={modelOptions}
                value={selectedModel}
                recents={state.recent_models}
                allowCustom
                customLabel={(q) => `Use model “${q}”`}
                onChange={(val) => {
                  setSelectedModel(val);
                  setHatchSizeOverride(null);
                  const found = state.vehicle_catalogue.find(
                    (v) => v.model.toLowerCase() === val.toLowerCase(),
                  );
                  if (found && !selectedMake) {
                    setSelectedMake(found.make);
                  }
                }}
              />
            </div>

            {isUnknownModel && (
              <div className="space-y-1.5">
                <div className="text-[13px] text-[var(--text-secondary)]">
                  Unknown model — pick a category
                </div>
                <SelectableChips
                  options={CATEGORY_ORDER.map((cat) => ({
                    value: cat,
                    label: CATEGORY_LABELS[cat],
                  }))}
                  value={manualCategory}
                  onChange={(val) => {
                    setManualCategory(val);
                    setHatchSizeOverride(null);
                  }}
                />
              </div>
            )}

            {showHatchSizePicker && (selectedMake || selectedModel) && (
              <div className="space-y-1.5">
                <div className="text-[13px] text-[var(--text-secondary)]">Hatchback size</div>
                <SelectableChips
                  options={[
                    { value: 'small', label: 'Small hatchback', sublabel: 'R200' },
                    { value: 'big_hatchback', label: 'Big hatchback', sublabel: 'R220' },
                  ]}
                  value={
                    hatchSizeOverride ??
                    (resolvedCategory === 'big_hatchback' ? 'big_hatchback' : 'small')
                  }
                  onChange={(v) => setHatchSizeOverride(v)}
                />
              </div>
            )}

            {resolvedCategory === 'bakkie' && (selectedMake || selectedModel) && (
              <div className="space-y-1.5">
                <div className="text-[13px] text-[var(--text-secondary)]">Cab type</div>
                <SelectableChips
                  options={[
                    { value: 'single', label: 'Single cab' },
                    { value: 'extended', label: 'Extended cab' },
                    { value: 'double', label: 'Double cab' },
                  ]}
                  value={cabType}
                  onChange={setCabType}
                />
              </div>
            )}

            {resolvedCategory === 'caravan' && (selectedMake || selectedModel) && (
              <div className="space-y-1.5">
                <div className="text-[13px] text-[var(--text-secondary)]">Caravan length</div>
                <SelectableChips
                  options={[
                    { value: 'under_4_5m', label: CARAVAN_LENGTH_LABELS.under_4_5m },
                    { value: '4_5_to_6m', label: CARAVAN_LENGTH_LABELS['4_5_to_6m'] },
                    { value: 'over_6m', label: CARAVAN_LENGTH_LABELS.over_6m },
                  ]}
                  value={caravanLength}
                  onChange={setCaravanLength}
                />
              </div>
            )}

            {/* Automatic Category + Price + Duration summary row */}
            {(selectedMake || selectedModel) && (
              <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--bg-secondary)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {CATEGORY_LABELS[resolvedCategory]}, {formatZAR(priceInfo.standard)} standard
                  </div>
                  <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                    {formatZAR(priceInfo.regular)} regular · {formatMinutes(duoMins)} duo ·{' '}
                    {formatMinutes(soloMins)} solo
                  </div>
                </div>
              </div>
            )}

            {/* Colour Swatches */}
            <div>
              <div className="text-[13px] text-[var(--text-secondary)] mb-2">
                Colour: <span className="text-[var(--text-primary)] font-medium">{colour}</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {VEHICLE_COLOURS.map((swatch) => {
                  const selected = colour === swatch.name;
                  return (
                    <button
                      key={swatch.name}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setColour(swatch.name);
                      }}
                      aria-label={swatch.name}
                      aria-pressed={selected}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#007AFF] ring-offset-2' : 'hairline-all'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected && (
                        <Check
                          className={`w-4 h-4 ${
                            swatch.name === 'White' || swatch.name === 'Silver'
                              ? 'text-[#1D1D1F]'
                              : 'text-white'
                          }`}
                          strokeWidth={2.5}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Standing Slot */}
          <div className="space-y-3 pt-1">
            <div className="text-[15px] font-medium text-[var(--text-secondary)]">
              Standing slot
            </div>
            <SegmentedControl
              value={standingSlot}
              onChange={setStandingSlot}
              options={[
                { value: 'none', label: 'None' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'fortnightly', label: 'Fortnightly' },
              ]}
            />
            {standingSlot !== 'none' && (
              <div className="space-y-3 pt-1">
                <SelectableChips
                  options={DAYS_ORDERED.map((d) => ({ value: d, label: DAY_LABELS[d].short }))}
                  value={preferredDay}
                  onChange={setPreferredDay}
                />
                <TimeWheelPicker
                  label="Preferred time"
                  value={preferredTime}
                  onChange={setPreferredTime}
                />
              </div>
            )}
          </div>

          {/* Source Chips */}
          <div className="space-y-2 pt-1">
            <div className="text-[15px] font-medium text-[var(--text-secondary)]">
              How they found you
            </div>
            <SelectableChips
              options={SOURCE_OPTIONS}
              value={source}
              onChange={setSource}
            />
            {source === 'referral' && state.clients.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <SearchableSelect
                  label="Referred by"
                  placeholder="Choose client"
                  options={state.clients.map((c) => ({
                    value: c.id,
                    label: c.full_name,
                    subtitle: `Code ${c.referral_code} · ${c.street}`,
                  }))}
                  value={referredById}
                  onChange={setReferredById}
                />
                <label className="block">
                  <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                    Or referral code
                  </span>
                  <input
                    type="text"
                    value={referralCodeUsed}
                    onChange={(e) => setReferralCodeUsed(e.target.value.toUpperCase())}
                    placeholder="e.g. PIET104"
                    className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] uppercase text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* POPIA Consent Source & Optional Birthday */}
          <div className="space-y-3 pt-1">
            <div className="text-[15px] font-medium text-[var(--text-secondary)]">
              Permission to message (POPIA)
            </div>
            <SelectableChips
              options={[
                { value: 'WhatsApp', label: 'WhatsApp' },
                { value: 'Gate chat', label: 'Gate chat' },
                { value: 'Referral', label: 'Referral' },
                { value: 'Estate form', label: 'Estate form' },
              ]}
              value={consentSource}
              onChange={setConsentSource}
            />
            <label className="block">
              <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                Birthday (optional, e.g. 05-14 or YYYY-MM-DD)
              </span>
              <input
                type="text"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                placeholder="MM-DD"
                className="w-full h-[44px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
              />
            </label>
          </div>
        </form>
      )}

      {step === 'location' && savedClient && (
        <div className="space-y-5">
          <div className="p-4 rounded-[14px] bg-[var(--bg-secondary)]">
            <div className="type-headline text-[var(--text-primary)]">{savedClient.full_name}</div>
            <div className="type-subhead text-[var(--text-secondary)] mt-0.5">
              {savedClient.street}
              {savedClient.stand_number ? ` · Stand ${savedClient.stand_number}` : ''}
            </div>
            {savedClient.latitude !== null && savedClient.longitude !== null && (
              <div className="type-footnote text-[#34C759] font-medium mt-1.5 tabular-nums">
                Saved coordinates: {savedClient.latitude}, {savedClient.longitude}
              </div>
            )}
            {savedClient.location_source === 'map_pin' && (
              <div className="type-footnote text-[#34C759] font-medium mt-1.5">
                Pinned on estate map
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <Button
              variant="tinted"
              fullWidth
              disabled={gpsBusy}
              icon={<Navigation className="w-4 h-4" />}
              onClick={handleSaveGPS}
            >
              {gpsBusy ? 'Reading GPS…' : 'Save house location'}
            </Button>

            <Button
              variant="tinted"
              fullWidth
              icon={<MapPin className="w-4 h-4" />}
              onClick={() => setStep('map')}
            >
              {estateMapImage ? 'Pin on estate map' : 'Upload & pin on estate map'}
            </Button>
          </div>

          <div className="space-y-2 pt-2">
            <div className="text-[13px] text-[var(--text-secondary)]">
              Or paste Google Maps / Apple Maps link or coordinates
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mapLinkInput}
                  onChange={(e) => setMapLinkInput(e.target.value)}
                  placeholder="https://maps.google.com/... or -25.85, 28.18"
                  className="w-full h-[44px] pl-9 pr-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
                />
              </div>
              <Button variant="tinted" onClick={handleParseMapLink}>
                Save
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 'map' && savedClient && (
        <EstateMapCanvas
          pinForClientId={savedClient.id}
          pinForClientLabel={`${savedClient.preferred_name}${
            savedClient.stand_number ? ` #${savedClient.stand_number}` : ''
          }`}
          onPinPlaced={() => {
            setSavedClient((prev) => (prev ? { ...prev, location_source: 'map_pin' } : null));
            setStep('location');
          }}
        />
      )}
    </BottomSheet>
  );
};
