import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  CalendarClock,
  CalendarOff,
  Car,
  CloudSun,
  Database,
  DollarSign,
  Eye,
  EyeOff,
  Info,
  Layers,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Plus,
  Search,
  Shield,
  Target,
  Timer,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { GrowthSubTab } from './GrowthScreen';
import { EstateMapCanvas } from '../components/EstateMapCanvas';
import {
  Avatar,
  Button,
  DateWheelPicker,
  DurationWheelPicker,
  InsetGroup,
  InsetRow,
  MoneyInput,
  PageHeader,
  ProgressRing,
  PWAInstallButton,
  SegmentedControl,
  SelectableChips,
  Skeleton,
  Sparkline,
  Stat,
  StatusBadge,
  Stepper,
  Switch,
  TimeWheelPicker,
} from '../components/ui';
import { computeSoloMinutes } from '../data/seed';
import { useApp } from '../store/AppContext';
import type {
  BriefingDeliveryMethod,
  CaravanLengthBand,
  DayOfWeek,
  WeatherPreviewMode,
} from '../types/domain';
import { DAY_LABELS, DAYS_ORDERED, formatMinutes, formatZAR, fuzzyScore, getTodayISO, parseMapCoordinates } from '../utils/format';
import { CARAVAN_LENGTH_LABELS, CATEGORY_LABELS, CATEGORY_ORDER, getPriceForCategory } from '../utils/pricing';
import { fillMessageTemplate } from '../utils/retention';
import { GUIDANCE_FOOTNOTE } from '../utils/weatherAdvice';

export type SettingsSubPage =
  | null
  | 'business'
  | 'location'
  | 'estate_map'
  | 'prices'
  | 'time_defaults'
  | 'working_pattern'
  | 'targets'
  | 'weather_thresholds'
  | 'templates'
  | 'holidays'
  | 'retention_rules'
  | 'data'
  | 'about'
  | 'catalogue'
  | 'design_system';

interface MoreScreenProps {
  initialPage?: SettingsSubPage;
  onOpenGrowth?: (tab?: GrowthSubTab) => void;
  onOpenInsights?: () => void;
  onOpenMoney?: () => void;
}

export const MoreScreen: React.FC<MoreScreenProps> = ({
  initialPage = null,
  onOpenGrowth,
  onOpenInsights,
  onOpenMoney,
}) => {
  const {
    state,
    updateSettings,
    addStreet,
    updateStreet,
    removeStreet,
    updatePriceCard,
    updatePriceRule,
    setWeatherPreviewMode,
    toggleSampleData,
    addPackListBaseItem,
    removePackListBaseItem,
    setActiveRole,
    resetWeatherThresholds,
    exportAllCSV,
    exportBackupJSON,
    importBackupJSON,
    resetOnboarding,
    showToast,
  } = useApp();

  const isStaff = state.settings.active_role === 'staff';
  const [newPackItem, setNewPackItem] = useState('');

  const [subPage, setSubPage] = useState<SettingsSubPage>(initialPage);

  // Sync if navigated directly to prices from MoneyScreen
  React.useEffect(() => {
    if (initialPage !== null) {
      setSubPage(initialPage);
    }
  }, [initialPage]);

  // Business bank reveal
  const [showBank, setShowBank] = useState(false);

  // Location & Streets state
  const [placeSearch, setPlaceSearch] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [mapLinkInput, setMapLinkInput] = useState('');
  const [newStreet, setNewStreet] = useState('');
  const [newStreetStands, setNewStreetStands] = useState('');
  const [editingNeighboursId, setEditingNeighboursId] = useState<string | null>(null);

  // Prices preview date
  const [priceCardView, setPriceCardView] = useState<'2027' | '2026'>('2027');
  const [testDate, setTestDate] = useState('2027-01-01');

  // Catalogue search
  const [catQuery, setCatQuery] = useState('');

  // Backup file input
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Design system demo state
  const [demoDate, setDemoDate] = useState(getTodayISO());
  const [demoTime, setDemoTime] = useState('08:30');
  const [demoDur, setDemoDur] = useState(90);
  const [demoMoney, setDemoMoney] = useState(280);
  const [demoStep, setDemoStep] = useState(4);
  const [demoSwitch, setDemoSwitch] = useState(true);

  // Holidays & Away dates inputs
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newAwayDate, setNewAwayDate] = useState('');
  const [newSchoolLabel, setNewSchoolLabel] = useState('');
  const [newSchoolStart, setNewSchoolStart] = useState('');
  const [newSchoolEnd, setNewSchoolEnd] = useState('');

  const handleUseGPS = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateSettings(
          {
            estate_latitude: Number(pos.coords.latitude.toFixed(6)),
            estate_longitude: Number(pos.coords.longitude.toFixed(6)),
          },
          'Estate location saved',
        );
      },
      () => showToast('Allow location permission or paste a map link'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSearchPlace = async () => {
    const q = placeSearch.trim();
    if (!q) return;
    setSearchingPlace(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as { lat: string; lon: string }[];
      if (data && data[0]) {
        updateSettings(
          {
            estate_latitude: Number(parseFloat(data[0].lat).toFixed(6)),
            estate_longitude: Number(parseFloat(data[0].lon).toFixed(6)),
          },
          'Coordinates saved',
        );
      } else {
        showToast('No match found — try adding Pretoria or South Africa');
      }
    } catch {
      showToast('Could not search online — paste a map link instead');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handlePasteLink = () => {
    const coords = parseMapCoordinates(mapLinkInput);
    if (!coords) {
      showToast('Paste a Google Maps or Apple Maps link with coordinates');
      return;
    }
    updateSettings(
      {
        estate_latitude: Number(coords.lat.toFixed(6)),
        estate_longitude: Number(coords.lng.toFixed(6)),
      },
      'Coordinates saved',
    );
    setMapLinkInput('');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = importBackupJSON(String(reader.result ?? ''));
      if (!result.ok && result.error) {
        showToast(result.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredCatalogue = useMemo(() => {
    const q = catQuery.trim();
    if (!q) return state.vehicle_catalogue;
    return state.vehicle_catalogue
      .map((item) => ({
        item,
        score: fuzzyScore(q, `${item.make} ${item.model}`),
      }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [catQuery, state.vehicle_catalogue]);

  if (subPage === 'business') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Business" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup header="Identity">
            <div className="p-4 space-y-3 bg-[var(--bg-surface)]">
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  Business name
                </span>
                <input
                  type="text"
                  value={state.settings.business_name}
                  onChange={(e) => updateSettings({ business_name: e.target.value })}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)]"
                />
              </label>
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Tagline</span>
                <input
                  type="text"
                  value={state.settings.tagline}
                  onChange={(e) => updateSettings({ tagline: e.target.value })}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)]"
                />
              </label>
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  WhatsApp number
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={state.settings.whatsapp_number}
                  onChange={(e) => updateSettings({ whatsapp_number: e.target.value })}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)]"
                />
              </label>
            </div>
          </InsetGroup>

          <InsetGroup
            header="EFT bank details"
            footer="Stored only for receipts in later phases. Hidden by default."
          >
            <InsetRow
              leadingIcon={showBank ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              title={showBank ? 'Hide bank details' : 'Show bank details'}
              onClick={() => setShowBank((v) => !v)}
            />
            {showBank && (
              <div className="p-4 space-y-3 bg-[var(--bg-surface)]">
                <label className="block">
                  <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Bank</span>
                  <input
                    type="text"
                    value={state.settings.bank_details.bank_name}
                    onChange={(e) =>
                      updateSettings({
                        bank_details: { ...state.settings.bank_details, bank_name: e.target.value },
                      })
                    }
                    placeholder="e.g. FNB"
                    className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)]"
                  />
                </label>
                <label className="block">
                  <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                    Account holder
                  </span>
                  <input
                    type="text"
                    value={state.settings.bank_details.account_holder}
                    onChange={(e) =>
                      updateSettings({
                        bank_details: {
                          ...state.settings.bank_details,
                          account_holder: e.target.value,
                        },
                      })
                    }
                    className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                      Account number
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={state.settings.bank_details.account_number}
                      onChange={(e) =>
                        updateSettings({
                          bank_details: {
                            ...state.settings.bank_details,
                            account_number: e.target.value,
                          },
                        })
                      }
                      className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="block">
                    <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                      Branch code
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={state.settings.bank_details.branch_code}
                      onChange={(e) =>
                        updateSettings({
                          bank_details: {
                            ...state.settings.bank_details,
                            branch_code: e.target.value,
                          },
                        })
                      }
                      className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                </div>
              </div>
            )}
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'location') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Location" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup header="Estate coordinates">
            <div className="p-4 space-y-3 bg-[var(--bg-surface)]">
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  Estate name
                </span>
                <input
                  type="text"
                  value={state.settings.estate_name}
                  onChange={(e) => updateSettings({ estate_name: e.target.value })}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)]"
                />
              </label>

              <Button
                variant="tinted"
                fullWidth
                icon={<Navigation className="w-4 h-4" />}
                onClick={handleUseGPS}
              >
                Use my current location
              </Button>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={placeSearch}
                    onChange={(e) => setPlaceSearch(e.target.value)}
                    placeholder="Search place (e.g. Ailanto Estate)"
                    className="w-full h-[44px] pl-9 pr-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                  />
                </div>
                <Button variant="tinted" disabled={searchingPlace} onClick={handleSearchPlace}>
                  {searchingPlace ? '…' : 'Search'}
                </Button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={mapLinkInput}
                  onChange={(e) => setMapLinkInput(e.target.value)}
                  placeholder="Paste map link or lat, lng"
                  className="flex-1 h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                />
                <Button variant="tinted" onClick={handlePasteLink}>
                  Save
                </Button>
              </div>
            </div>

            <InsetRow
              leadingIcon={<MapPin className="w-4 h-4" />}
              title="Coordinates"
              trailingValue={
                state.settings.estate_latitude !== null && state.settings.estate_longitude !== null
                  ? `${state.settings.estate_latitude}, ${state.settings.estate_longitude}`
                  : 'Not set'
              }
            />
            <InsetRow
              title="Nearby distance"
              subtitle="Clients within this distance count as nearby"
              rightControl={
                <Stepper
                  value={state.settings.nearby_distance_m}
                  onChange={(v) => updateSettings({ nearby_distance_m: v })}
                  min={50}
                  max={500}
                  step={25}
                  formatValue={(v) => `${v} m`}
                />
              }
            />
          </InsetGroup>

          {/* Streets & Neighbours */}
          <InsetGroup header="Estate streets">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newStreet.trim()) return;
                const stands = newStreetStands ? parseInt(newStreetStands, 10) : undefined;
                addStreet(newStreet, Number.isFinite(stands) ? stands : undefined);
                setNewStreet('');
                setNewStreetStands('');
              }}
              className="p-3 bg-[var(--bg-surface)] flex gap-2"
            >
              <input
                type="text"
                value={newStreet}
                onChange={(e) => setNewStreet(e.target.value)}
                placeholder="Add street name"
                className="flex-1 h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
              />
              <input
                type="number"
                inputMode="numeric"
                value={newStreetStands}
                onChange={(e) => setNewStreetStands(e.target.value)}
                placeholder="Stands"
                className="w-20 h-[44px] px-2.5 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] tabular-nums text-[var(--text-primary)]"
              />
              <Button type="submit" variant="tinted">
                Add
              </Button>
            </form>

            {state.streets.map((street) => (
              <div key={street.id} className="bg-[var(--bg-surface)]">
                <InsetRow
                  title={street.name}
                  subtitle={
                    street.stands_count
                      ? `${street.stands_count} stands · ${(street.neighbours ?? []).length} neighbouring streets`
                      : `${(street.neighbours ?? []).length} neighbouring streets`
                  }
                  onClick={() =>
                    setEditingNeighboursId(editingNeighboursId === street.id ? null : street.id)
                  }
                  rightControl={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeStreet(street.id);
                      }}
                      aria-label={`Delete ${street.name}`}
                      className="w-10 h-10 flex items-center justify-center text-[#FF3B30]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  }
                />
                {editingNeighboursId === street.id && state.streets.length > 1 && (
                  <div className="px-4 pb-3 pt-1 space-y-1.5">
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      Neighbouring streets (fallback for nearby scheduling)
                    </div>
                    <SelectableChips
                      mode="multi"
                      options={state.streets
                        .filter((other) => other.id !== street.id)
                        .map((other) => ({ value: other.id, label: other.name }))}
                      value={street.neighbours ?? []}
                      onChange={(vals) => updateStreet(street.id, { neighbours: vals })}
                    />
                  </div>
                )}
              </div>
            ))}
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'estate_map') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Estate map" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto">
          <EstateMapCanvas />
        </div>
      </div>
    );
  }

  if (subPage === 'prices') {
    const cards2027 = state.price_cards.filter((c) => c.effective_from === '2027-01-01');
    const cards2026 = state.price_cards.filter((c) => c.effective_from !== '2027-01-01');
    const activeSet = priceCardView === '2027' ? cards2027 : cards2026;
    const fortunerPreview = getPriceForCategory('suv', state.price_cards, state.settings, testDate);

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Prices" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <SegmentedControl
            value={priceCardView}
            onChange={setPriceCardView}
            options={[
              { value: '2027', label: '2027 card (from 1 Jan)' },
              { value: '2026', label: 'Pre-2027 card' },
            ]}
          />

          <InsetGroup
            header={priceCardView === '2027' ? '2027 price card' : 'Pre-2027 grandfathered card'}
            footer={
              priceCardView === '2027'
                ? 'Effective from 1 January 2027. Regular rate applies to weekly or fortnightly standing slots.'
                : 'Used automatically for jobs dated before 1 January 2027 and grandfathered clients.'
            }
          >
            {CATEGORY_ORDER.map((cat) => {
              const card = activeSet.find((c) => c.category === cat);
              if (!card) return null;
              return (
                <div key={card.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="type-headline text-[var(--text-primary)]">
                      {CATEGORY_LABELS[cat]}
                    </span>
                    <span className="text-[13px] text-[var(--text-secondary)]">
                      {card.effective_from}
                      {card.effective_to ? ` to ${card.effective_to}` : ' onward'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <MoneyInput
                      label="Standard"
                      value={card.standard_price}
                      onChange={(val) => updatePriceCard(card.id, { standard_price: val })}
                    />
                    <MoneyInput
                      label="Regular"
                      value={card.regular_price}
                      onChange={(val) => updatePriceCard(card.id, { regular_price: val })}
                    />
                  </div>
                </div>
              );
            })}
          </InsetGroup>

          {/* Compact crossover setting */}
          <InsetGroup
            header="Vehicle category rules"
            footer="Changes how compact crossovers like the Toyota Corolla Cross are priced."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-2">
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                Compact crossover category
              </div>
              <SegmentedControl
                value={state.settings.compact_crossover_category}
                onChange={(val) => updateSettings({ compact_crossover_category: val })}
                options={[
                  { value: 'small', label: 'Small' },
                  { value: 'suv', label: 'SUV' },
                ]}
              />
            </div>

            {(['under_4_5m', '4_5_to_6m', 'over_6m'] as CaravanLengthBand[]).map((band) => (
              <div key={band} className="p-4 bg-[var(--bg-surface)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] text-[var(--text-primary)]">
                    Caravan {CARAVAN_LENGTH_LABELS[band].toLowerCase()}
                  </div>
                  <div className="text-[13px] text-[var(--text-secondary)]">Length add-on</div>
                </div>
                <div className="w-32">
                  <MoneyInput
                    value={state.settings.caravan_length_modifiers[band]}
                    onChange={(val) =>
                      updateSettings({
                        caravan_length_modifiers: {
                          ...state.settings.caravan_length_modifiers,
                          [band]: val,
                        },
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </InsetGroup>

          {/* Price Rules */}
          <InsetGroup header="Rules and credits">
            {state.price_rules.map((rule) => (
              <div key={rule.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[16px] font-medium text-[var(--text-primary)]">
                      {rule.label}
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      {rule.description}
                    </div>
                  </div>
                  <Switch
                    checked={rule.active}
                    onChange={(val) => updatePriceRule(rule.id, { active: val })}
                    label={rule.label}
                  />
                </div>
                <div className="w-40">
                  <MoneyInput
                    label={rule.is_surcharge ? 'Surcharge' : 'Discount / credit'}
                    value={rule.amount}
                    onChange={(val) => updatePriceRule(rule.id, { amount: val })}
                  />
                </div>
              </div>
            ))}

            <InsetRow
              title="Maximum discount cap"
              subtitle="Credits never drop a wash below this share"
              rightControl={
                <Stepper
                  value={state.settings.credit_cap_percent}
                  onChange={(v) => updateSettings({ credit_cap_percent: v })}
                  min={10}
                  max={80}
                  step={5}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
          </InsetGroup>

          {/* Date-based Price Card Check */}
          <InsetGroup
            header="Check price by job date"
            footer={`On ${testDate}, an SUV (such as a Toyota Fortuner) uses the ${fortunerPreview.cardLabel}: ${formatZAR(
              fortunerPreview.standard,
            )} standard, ${formatZAR(fortunerPreview.regular)} regular.`}
          >
            <div className="p-3 bg-[var(--bg-surface)] flex items-center justify-between gap-3">
              <span className="text-[15px] text-[var(--text-primary)]">Job date</span>
              <input
                type="date"
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] tabular-nums text-[var(--text-primary)]"
              />
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'time_defaults') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Time defaults" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Learning"
            footer="After 3 completed jobs in a category, real solo and duo averages replace defaults."
          >
            <InsetRow
              title="Learn from my jobs"
              rightControl={
                <Switch
                  checked={state.settings.learn_from_jobs}
                  onChange={(v) => updateSettings({ learn_from_jobs: v })}
                  label="Learn from my jobs"
                />
              }
            />
            <InsetRow
              title="Solo multiplier"
              rightControl={
                <Stepper
                  value={Math.round(state.settings.solo_multiplier * 10)}
                  onChange={(v) => {
                    const mult = v / 10;
                    updateSettings({
                      solo_multiplier: mult,
                      solo_minutes: computeSoloMinutes(state.settings.duo_minutes, mult),
                    });
                  }}
                  min={10}
                  max={25}
                  step={1}
                  formatValue={(v) => `${(v / 10).toFixed(1)}×`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup header="Minutes per category (duo and solo)">
            {CATEGORY_ORDER.map((cat) => (
              <div key={cat} className="p-4 bg-[var(--bg-surface)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="type-headline text-[var(--text-primary)]">
                    {CATEGORY_LABELS[cat]}
                  </span>
                  <span className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                    Duo {formatMinutes(state.settings.duo_minutes[cat])} · Solo{' '}
                    {formatMinutes(state.settings.solo_minutes[cat])}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-[12px] text-[var(--text-secondary)]">Duo (min)</span>
                    <Stepper
                      value={state.settings.duo_minutes[cat]}
                      onChange={(val) =>
                        updateSettings({
                          duo_minutes: { ...state.settings.duo_minutes, [cat]: val },
                        })
                      }
                      min={20}
                      max={240}
                      step={5}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[12px] text-[var(--text-secondary)]">Solo (min)</span>
                    <Stepper
                      value={state.settings.solo_minutes[cat]}
                      onChange={(val) =>
                        updateSettings({
                          solo_minutes: { ...state.settings.solo_minutes, [cat]: val },
                        })
                      }
                      min={25}
                      max={300}
                      step={5}
                    />
                  </div>
                </div>
              </div>
            ))}
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'working_pattern') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Working pattern" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup header="Working days">
            <div className="p-4 bg-[var(--bg-surface)]">
              <SelectableChips
                mode="multi"
                options={DAYS_ORDERED.map((d) => ({ value: d, label: DAY_LABELS[d].short }))}
                value={state.settings.working_days}
                onChange={(days: DayOfWeek[]) => updateSettings({ working_days: days })}
              />
            </div>
          </InsetGroup>

          <InsetGroup header="Hours">
            <div className="p-4 bg-[var(--bg-surface)] grid grid-cols-2 gap-3">
              <TimeWheelPicker
                label="Start"
                value={state.settings.day_start}
                onChange={(v) => updateSettings({ day_start: v })}
              />
              <TimeWheelPicker
                label="Finish"
                value={state.settings.day_end}
                onChange={(v) => updateSettings({ day_end: v })}
              />
            </div>
            <InsetRow
              title="Max jobs per day"
              rightControl={
                <Stepper
                  value={state.settings.max_jobs_per_day}
                  onChange={(v) => updateSettings({ max_jobs_per_day: v })}
                  min={1}
                  max={12}
                  step={1}
                  formatValue={(v) => String(v)}
                />
              }
            />
          </InsetGroup>

          <InsetGroup
            header="Job buffers"
            footer="Added to finish times and back-to-back best-time gaps."
          >
            <InsetRow
              title="Setup time"
              rightControl={
                <Stepper
                  value={state.settings.setup_minutes}
                  onChange={(v) => updateSettings({ setup_minutes: v })}
                  min={0}
                  max={30}
                  step={5}
                  formatValue={(v) => `${v} min`}
                />
              }
            />
            <InsetRow
              title="Pack-down time"
              rightControl={
                <Stepper
                  value={state.settings.pack_down_minutes}
                  onChange={(v) => updateSettings({ pack_down_minutes: v })}
                  min={0}
                  max={30}
                  step={5}
                  formatValue={(v) => `${v} min`}
                />
              }
            />
            <InsetRow
              title="Travel buffer between houses"
              rightControl={
                <Stepper
                  value={state.settings.travel_buffer_minutes}
                  onChange={(v) => updateSettings({ travel_buffer_minutes: v })}
                  min={0}
                  max={30}
                  step={5}
                  formatValue={(v) => `${v} min`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup
            header="Midday heat break"
            footer="Avoids booking outside during peak sun."
          >
            <div className="p-4 bg-[var(--bg-surface)] grid grid-cols-2 gap-3">
              <TimeWheelPicker
                label="Break starts"
                value={state.settings.heat_break_start}
                onChange={(v) => updateSettings({ heat_break_start: v })}
              />
              <TimeWheelPicker
                label="Break ends"
                value={state.settings.heat_break_end}
                onChange={(v) => updateSettings({ heat_break_end: v })}
              />
            </div>
          </InsetGroup>

          <InsetGroup
            header="Morning briefing"
            footer="In-app briefing opens automatically once per day on Today."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <TimeWheelPicker
                label="Briefing time"
                value={state.settings.morning_briefing_time}
                onChange={(v) => updateSettings({ morning_briefing_time: v })}
              />
              <div className="space-y-1.5">
                <div className="text-[13px] text-[var(--text-secondary)]">Delivery</div>
                <SelectableChips
                  options={[
                    { value: 'in_app', label: 'In-app card' },
                    { value: 'notification', label: 'Device alert' },
                  ]}
                  value={
                    state.settings.morning_briefing_delivery === 'email'
                      ? 'in_app'
                      : state.settings.morning_briefing_delivery
                  }
                  onChange={(v: BriefingDeliveryMethod) =>
                    updateSettings({ morning_briefing_delivery: v })
                  }
                />
              </div>
            </div>
          </InsetGroup>

          <InsetGroup header="Pack list base kit">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="flex flex-wrap gap-2">
                {state.settings.pack_list_base_items.map((item) => (
                  <span
                    key={item}
                    className="px-3 py-1.5 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] inline-flex items-center gap-1.5"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() => removePackListBaseItem(item)}
                      aria-label={`Remove ${item}`}
                      className="text-[#FF3B30]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPackItem.trim()) return;
                  addPackListBaseItem(newPackItem);
                  setNewPackItem('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newPackItem}
                  onChange={(e) => setNewPackItem(e.target.value)}
                  placeholder="Add kit item"
                  className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
                />
                <Button type="submit" variant="tinted" className="!h-[40px] !px-3" icon={<Plus className="w-4 h-4" />}>
                  Add
                </Button>
              </form>
            </div>
          </InsetGroup>

          <InsetGroup header="WhatsApp message templates">
            <InsetRow
              leadingIcon={<MessageSquare className="w-4 h-4" />}
              leadingIconBg="#34C759"
              title="Edit all 13 message templates"
              subtitle="Rebook, payment reminders, win-back, reviews and alerts"
              chevron
              onClick={() => setSubPage('templates')}
            />
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'templates') {
    const templateFields = [
      { key: 'rebook', label: 'Rebook due client' },
      { key: 'win_back', label: 'Win-back lapsed / at risk' },
      { key: 'thank_you', label: 'Thank you / milestone' },
      { key: 'review_request', label: 'Review request' },
      { key: 'referral_ask', label: 'Referral ask' },
      { key: 'on_my_way', label: 'On my way' },
      { key: 'running_late', label: 'Running late' },
      { key: 'rain_reschedule', label: 'Rain reschedule' },
      { key: 'heat_reschedule', label: 'Heat reschedule' },
      { key: 'reminder_day_1', label: 'Payment reminder · Day 1 gentle' },
      { key: 'reminder_day_4', label: 'Payment reminder · Day 4 with amount' },
      { key: 'reminder_day_8', label: 'Payment reminder · Day 8 firm' },
      { key: 'reminder_day_15', label: 'Payment reminder · Day 15 final' },
    ] as const;

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Templates" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Merge fields"
            footer="Use {first_name}, {vehicle}, {amount}, {date}, {day}, {time}, {price}, {link}, {eta}, {delay}, {old_time}, {suggested_time}."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-4">
              {templateFields.map((item) => {
                const raw = state.settings.message_templates[item.key];
                const sample = fillMessageTemplate(raw, {
                  first_name: 'Pieter',
                  vehicle: 'Toyota Hilux',
                  amount: 'R250',
                  date: '2027-01-12',
                  day: 'Saturday',
                  time: '08:00',
                  price: 'R230',
                  eta: '08:15',
                  delay: '15',
                  old_time: 'Sat 12:00',
                  suggested_time: 'Sat 07:30',
                });
                return (
                  <div key={item.key} className="space-y-1.5 pb-3 hairline-b last:border-b-0 last:pb-0">
                    <span className="block text-[14px] font-medium text-[var(--text-primary)]">
                      {item.label}
                    </span>
                    <textarea
                      rows={2}
                      value={raw}
                      onChange={(e) =>
                        updateSettings({
                          message_templates: {
                            ...state.settings.message_templates,
                            [item.key]: e.target.value,
                          },
                        })
                      }
                      className="w-full p-2.5 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] text-[var(--text-primary)]"
                    />
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      Preview: {sample}
                    </div>
                  </div>
                );
              })}
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'holidays') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader
          title="Holidays and away dates"
          backLabel="More"
          onBack={() => setSubPage(null)}
        />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Owner away dates"
            footer="Standing slots skip these dates automatically when generating the 8-week schedule."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="flex flex-wrap gap-2">
                {state.settings.owner_away_dates.length === 0 ? (
                  <span className="text-[14px] text-[var(--text-secondary)]">No away dates added</span>
                ) : (
                  state.settings.owner_away_dates.map((d) => (
                    <span
                      key={d}
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] tabular-nums inline-flex items-center gap-1.5"
                    >
                      <span>{d}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSettings({
                            owner_away_dates: state.settings.owner_away_dates.filter((x) => x !== d),
                          })
                        }
                        className="text-[#FF3B30]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newAwayDate}
                  onChange={(e) => setNewAwayDate(e.target.value)}
                  className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                />
                <Button
                  variant="tinted"
                  className="!h-[40px] !px-3"
                  disabled={!newAwayDate}
                  onClick={() => {
                    if (!newAwayDate) return;
                    const next = Array.from(
                      new Set([...state.settings.owner_away_dates, newAwayDate]),
                    ).sort();
                    updateSettings({ owner_away_dates: next }, 'Away date added');
                    setNewAwayDate('');
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </InsetGroup>

          <InsetGroup header="School holiday ranges">
            {state.settings.school_holidays.map((sh) => (
              <InsetRow
                key={sh.id}
                title={sh.label}
                subtitle={`${sh.start} to ${sh.end}`}
                rightControl={
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        school_holidays: state.settings.school_holidays.filter((x) => x.id !== sh.id),
                      })
                    }
                    className="text-[#FF3B30] p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                }
              />
            ))}
            <div className="p-4 bg-[var(--bg-surface)] space-y-2.5">
              <input
                type="text"
                value={newSchoolLabel}
                onChange={(e) => setNewSchoolLabel(e.target.value)}
                placeholder="Label (e.g. April school holidays)"
                className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={newSchoolStart}
                  onChange={(e) => setNewSchoolStart(e.target.value)}
                  className="h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                />
                <input
                  type="date"
                  value={newSchoolEnd}
                  onChange={(e) => setNewSchoolEnd(e.target.value)}
                  className="h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                />
              </div>
              <Button
                variant="tinted"
                fullWidth
                disabled={!newSchoolLabel.trim() || !newSchoolStart || !newSchoolEnd}
                onClick={() => {
                  updateSettings(
                    {
                      school_holidays: [
                        ...state.settings.school_holidays,
                        {
                          id: `sh_${Date.now()}`,
                          label: newSchoolLabel.trim(),
                          start: newSchoolStart,
                          end: newSchoolEnd,
                        },
                      ],
                    },
                    'School holiday saved',
                  );
                  setNewSchoolLabel('');
                  setNewSchoolStart('');
                  setNewSchoolEnd('');
                }}
              >
                Add school holiday
              </Button>
            </div>
          </InsetGroup>

          <InsetGroup header="SA public holidays">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="flex flex-wrap gap-2">
                {state.settings.public_holidays.map((d) => (
                  <span
                    key={d}
                    className="px-2.5 py-1 rounded-[8px] bg-[var(--bg-secondary)] text-[13px] tabular-nums inline-flex items-center gap-1.5"
                  >
                    <span>{d}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          public_holidays: state.settings.public_holidays.filter((x) => x !== d),
                        })
                      }
                      className="text-[#FF3B30]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                />
                <Button
                  variant="tinted"
                  className="!h-[40px] !px-3"
                  disabled={!newHolidayDate}
                  onClick={() => {
                    if (!newHolidayDate) return;
                    const next = Array.from(
                      new Set([...state.settings.public_holidays, newHolidayDate]),
                    ).sort();
                    updateSettings({ public_holidays: next }, 'Holiday added');
                    setNewHolidayDate('');
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'retention_rules') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader
          title="Packs, stamps and due rules"
          backLabel="More"
          onBack={() => setSubPage(null)}
        />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Due-for-wash rules"
            footer="Once-off clients without a standing slot trigger a gentle follow-up reminder once this many days pass."
          >
            <InsetRow
              title="Once-off follow-up after"
              rightControl={
                <Stepper
                  value={state.settings.once_off_due_days}
                  onChange={(v) => updateSettings({ once_off_due_days: v })}
                  min={14}
                  max={60}
                  step={1}
                  formatValue={(v) => `${v} days`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup header="Packs, stamp card and household discount">
            <InsetRow
              title="5-wash prepaid pack price"
              rightControl={
                <Stepper
                  value={state.settings.prepaid_pack_5_price}
                  onChange={(v) => updateSettings({ prepaid_pack_5_price: v })}
                  min={500}
                  max={2500}
                  step={50}
                  formatValue={(v) => formatZAR(v)}
                />
              }
            />
            <InsetRow
              title="Second car same-visit discount"
              rightControl={
                <Stepper
                  value={state.settings.second_car_same_visit_discount}
                  onChange={(v) => updateSettings({ second_car_same_visit_discount: v })}
                  min={0}
                  max={100}
                  step={10}
                  formatValue={(v) => formatZAR(v)}
                />
              }
            />
            <div className="p-4 bg-[var(--bg-surface)]">
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  10th wash stamp reward
                </span>
                <input
                  type="text"
                  value={state.settings.stamp_10_reward}
                  onChange={(e) => updateSettings({ stamp_10_reward: e.target.value })}
                  className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
                />
              </label>
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'targets') {
    const mb = state.settings.money_buckets;
    const totalPct =
      mb.expenses_pct +
      mb.savings_pct +
      mb.owner_pay_pct +
      mb.equipment_pct +
      mb.tax_pct +
      mb.buffer_pct;
    const updateBucket = (patch: Partial<typeof mb>) =>
      updateSettings({ money_buckets: { ...mb, ...patch } });

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Targets" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Monthly goal"
            footer="Jobs predicted below your hourly floor show a warning colour."
          >
            <InsetRow
              title="Monthly take-home target"
              rightControl={
                <Stepper
                  value={state.settings.monthly_take_home_target}
                  onChange={(v) => updateSettings({ monthly_take_home_target: v })}
                  min={1000}
                  max={60000}
                  step={500}
                  formatValue={(v) => formatZAR(v)}
                />
              }
            />
            <InsetRow
              title="Hourly floor"
              rightControl={
                <Stepper
                  value={state.settings.hourly_floor}
                  onChange={(v) => updateSettings({ hourly_floor: v })}
                  min={60}
                  max={500}
                  step={10}
                  formatValue={(v) => `${formatZAR(v)}/h`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup
            header="Money buckets"
            footer={`Currently totals ${totalPct}%. Defaults to your rule of thirds (33% expenses, 33% savings, 34% owner pay) and stays editable anytime.`}
          >
            <InsetRow
              title="Business expenses"
              rightControl={
                <Stepper
                  value={mb.expenses_pct}
                  onChange={(v) => updateBucket({ expenses_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Business savings"
              rightControl={
                <Stepper
                  value={mb.savings_pct}
                  onChange={(v) => updateBucket({ savings_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Owner pay"
              rightControl={
                <Stepper
                  value={mb.owner_pay_pct}
                  onChange={(v) => updateBucket({ owner_pay_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Equipment fund"
              rightControl={
                <Stepper
                  value={mb.equipment_pct}
                  onChange={(v) => updateBucket({ equipment_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Tax set-aside"
              rightControl={
                <Stepper
                  value={mb.tax_pct}
                  onChange={(v) => updateBucket({ tax_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Buffer"
              rightControl={
                <Stepper
                  value={mb.buffer_pct}
                  onChange={(v) => updateBucket({ buffer_pct: v })}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <div className="p-3 bg-[var(--bg-surface)]">
              <Button
                variant="tinted"
                fullWidth
                onClick={() =>
                  updateSettings(
                    {
                      money_buckets: {
                        expenses_pct: 33,
                        savings_pct: 33,
                        owner_pay_pct: 34,
                        equipment_pct: 0,
                        tax_pct: 0,
                        buffer_pct: 0,
                      },
                    },
                    'Reset to rule of thirds',
                  )
                }
              >
                Reset to rule of thirds (33 / 33 / 34)
              </Button>
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'weather_thresholds') {
    const wt = state.settings.weather_thresholds;
    const setWt = (patch: Partial<typeof wt>) =>
      updateSettings({
        weather_thresholds: {
          ...wt,
          ...patch,
        },
      });

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader
          title="Weather thresholds"
          backLabel="More"
          onBack={() => setSubPage(null)}
        />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup
            header="Feels-like heat and cold bands"
            footer={GUIDANCE_FOOTNOTE}
          >
            <InsetRow
              title="Cold below"
              rightControl={
                <Stepper
                  value={wt.cold_below_c}
                  onChange={(v) => setWt({ cold_below_c: v })}
                  min={2}
                  max={15}
                  step={1}
                  formatValue={(v) => `${v}°C`}
                />
              }
            />
            <InsetRow
              title="Warm up to"
              rightControl={
                <Stepper
                  value={wt.warm_max_c}
                  onChange={(v) => setWt({ warm_max_c: v })}
                  min={25}
                  max={35}
                  step={1}
                  formatValue={(v) => `${v}°C`}
                />
              }
            />
            <InsetRow
              title="Hot up to"
              rightControl={
                <Stepper
                  value={wt.hot_max_c}
                  onChange={(v) => setWt({ hot_max_c: v })}
                  min={30}
                  max={38}
                  step={1}
                  formatValue={(v) => `${v}°C`}
                />
              }
            />
            <InsetRow
              title="Very hot up to (extreme above)"
              rightControl={
                <Stepper
                  value={wt.very_hot_max_c}
                  onChange={(v) => setWt({ very_hot_max_c: v })}
                  min={34}
                  max={42}
                  step={1}
                  formatValue={(v) => `${v}°C`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup header="Heat capacity and slowdown">
            <InsetRow
              title="Hot day job reduction"
              rightControl={
                <Stepper
                  value={wt.hot_max_jobs_reduction}
                  onChange={(v) => setWt({ hot_max_jobs_reduction: v })}
                  min={0}
                  max={3}
                  step={1}
                />
              }
            />
            <InsetRow
              title="Very hot max jobs"
              rightControl={
                <Stepper
                  value={wt.very_hot_max_jobs}
                  onChange={(v) => setWt({ very_hot_max_jobs: v })}
                  min={1}
                  max={5}
                  step={1}
                />
              }
            />
            <InsetRow
              title="Extreme heat max jobs"
              rightControl={
                <Stepper
                  value={wt.extreme_max_jobs}
                  onChange={(v) => setWt({ extreme_max_jobs: v })}
                  min={0}
                  max={3}
                  step={1}
                />
              }
            />
            <InsetRow
              title="Extra time at 32°+"
              rightControl={
                <Stepper
                  value={wt.heat_mult_32_pct}
                  onChange={(v) => setWt({ heat_mult_32_pct: v })}
                  min={0}
                  max={30}
                  step={5}
                  formatValue={(v) => `+${v}%`}
                />
              }
            />
            <InsetRow
              title="Extra time at 36°+"
              rightControl={
                <Stepper
                  value={wt.heat_mult_36_pct}
                  onChange={(v) => setWt({ heat_mult_36_pct: v })}
                  min={0}
                  max={40}
                  step={5}
                  formatValue={(v) => `+${v}%`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup header="Rain, wind and UV rules">
            <InsetRow
              title="Rain watch threshold"
              rightControl={
                <Stepper
                  value={wt.rain_watch_pct}
                  onChange={(v) => setWt({ rain_watch_pct: v })}
                  min={20}
                  max={70}
                  step={5}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Rain likely threshold"
              rightControl={
                <Stepper
                  value={wt.rain_likely_pct}
                  onChange={(v) => setWt({ rain_likely_pct: v, max_rain_probability: v })}
                  min={40}
                  max={85}
                  step={5}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Rain reschedule threshold"
              rightControl={
                <Stepper
                  value={wt.rain_reschedule_pct}
                  onChange={(v) => setWt({ rain_reschedule_pct: v })}
                  min={60}
                  max={95}
                  step={5}
                  formatValue={(v) => `${v}%`}
                />
              }
            />
            <InsetRow
              title="Wind dust/caravan warning"
              rightControl={
                <Stepper
                  value={wt.wind_dust_kmh}
                  onChange={(v) => setWt({ wind_dust_kmh: v })}
                  min={15}
                  max={45}
                  step={5}
                  formatValue={(v) => `${v} km/h`}
                />
              }
            />
            <InsetRow
              title="Wind stop outdoors"
              rightControl={
                <Stepper
                  value={wt.wind_stop_kmh}
                  onChange={(v) => setWt({ wind_stop_kmh: v })}
                  min={35}
                  max={75}
                  step={5}
                  formatValue={(v) => `${v} km/h`}
                />
              }
            />
            <InsetRow
              title="UV avoid midday"
              rightControl={
                <Stepper
                  value={wt.uv_avoid_midday}
                  onChange={(v) => setWt({ uv_avoid_midday: v })}
                  min={8}
                  max={13}
                  step={1}
                  formatValue={(v) => `UV ${v}`}
                />
              }
            />
          </InsetGroup>

          <InsetGroup
            header="Weather scene preview"
            footer="Test Today’s weather landscape, heat warnings, and storm alerts across synthetic modes."
          >
            <div className="p-4 bg-[var(--bg-surface)]">
              <SelectableChips
                options={[
                  { value: 'live', label: 'Live' },
                  { value: 'clear_day', label: 'Clear day' },
                  { value: 'overcast', label: 'Overcast' },
                  { value: 'rain', label: 'Rain' },
                  { value: 'hot_36', label: 'Hot 36°' },
                  { value: 'thunderstorm', label: 'Thunderstorm' },
                  { value: 'night', label: 'Night' },
                ]}
                value={state.weather_preview_mode}
                onChange={(mode: WeatherPreviewMode) => setWeatherPreviewMode(mode)}
              />
            </div>
          </InsetGroup>

          <Button variant="destructive" fullWidth onClick={resetWeatherThresholds}>
            Reset weather thresholds to defaults
          </Button>
        </div>
      </div>
    );
  }

  if (subPage === 'data') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Data" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />

          <InsetGroup
            header="Sample data"
            footer="Adds 8 sample clients across 3 streets with varied vehicles. All flagged as sample records."
          >
            <InsetRow
              title="Show sample data"
              rightControl={
                <Switch
                  checked={state.settings.show_sample_data}
                  onChange={toggleSampleData}
                  label="Show sample data"
                />
              }
            />
          </InsetGroup>

          <InsetGroup header="Export and backup">
            <InsetRow
              title="Export all as CSV"
              subtitle="Clients, streets, vehicles and totals"
              chevron
              onClick={exportAllCSV}
            />
            <InsetRow
              title="Download full JSON backup"
              chevron
              onClick={exportBackupJSON}
            />
            <InsetRow
              title="Restore from backup"
              chevron
              onClick={() => backupInputRef.current?.click()}
            />
          </InsetGroup>

          <InsetGroup header="Setup">
            <InsetRow
              title="Run setup walkthrough again"
              chevron
              onClick={resetOnboarding}
            />
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'catalogue') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Vehicle catalogue" backLabel="About" onBack={() => setSubPage('about')} />
        <div className="px-4 max-w-[960px] mx-auto space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder="Search make or model"
              className="w-full h-[44px] pl-10 pr-3.5 rounded-[12px] bg-[var(--bg-surface)] hairline-all text-[16px] text-[var(--text-primary)]"
            />
          </div>
          <InsetGroup>
            {filteredCatalogue.map((item) => {
              const cat =
                item.category === 'compact_crossover'
                  ? state.settings.compact_crossover_category
                  : item.category;
              const price = getPriceForCategory(cat, state.price_cards, state.settings, '2027-01-01');
              return (
                <InsetRow
                  key={item.id}
                  title={`${item.make} ${item.model}`}
                  subtitle={
                    item.category === 'compact_crossover'
                      ? `Compact crossover → ${CATEGORY_LABELS[cat]}`
                      : CATEGORY_LABELS[cat]
                  }
                  trailingValue={formatZAR(price.standard)}
                />
              );
            })}
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'design_system') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="Design system" backLabel="About" onBack={() => setSubPage('about')} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup header="Buttons">
            <div className="p-4 bg-[var(--bg-surface)] flex flex-wrap gap-2.5 items-center">
              <Button variant="primary" onClick={() => showToast('Primary tapped')}>
                Primary 50 px
              </Button>
              <Button variant="tinted" onClick={() => showToast('Tinted tapped')}>
                Tinted 44 px
              </Button>
              <Button variant="plain" onClick={() => showToast('Plain tapped')}>
                Plain
              </Button>
              <Button variant="destructive" onClick={() => showToast('Destructive tapped')}>
                Destructive
              </Button>
            </div>
          </InsetGroup>

          <InsetGroup header="Stats, ring, sparkline, status and avatar">
            <div className="p-4 bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-4">
              <Stat value="R1,250" label="This week" delta="+18%" deltaTone="positive" />
              <ProgressRing progress={0.68} label="68%" />
              <Sparkline values={[180, 250, 280, 220, 350, 400]} />
              <StatusBadge label="On time" tone="green" />
              <Avatar name="Asher Moos" />
            </div>
          </InsetGroup>

          <InsetGroup header="Controls and wheels">
            <div className="p-4 bg-[var(--bg-surface)] space-y-4">
              <MoneyInput label="Money input" value={demoMoney} onChange={setDemoMoney} />
              <div className="flex items-center justify-between">
                <span className="text-[16px]">Switch</span>
                <Switch checked={demoSwitch} onChange={setDemoSwitch} label="Demo switch" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[16px]">Stepper</span>
                <Stepper value={demoStep} onChange={setDemoStep} min={1} max={10} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <DateWheelPicker label="Date" value={demoDate} onChange={setDemoDate} />
                <TimeWheelPicker label="Time (5 min)" value={demoTime} onChange={setDemoTime} />
                <DurationWheelPicker
                  label="Duration (5 min)"
                  value={demoDur}
                  onChange={setDemoDur}
                />
              </div>
              <Skeleton className="h-6 w-2/3" />
            </div>
          </InsetGroup>
        </div>
      </div>
    );
  }

  if (subPage === 'about') {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader title="About" backLabel="More" onBack={() => setSubPage(null)} />
        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          <InsetGroup>
            <InsetRow title="App" trailingValue="Asher’s Mobile Detailing" />
            <InsetRow title="Area" trailingValue={state.settings.estate_name} />
            <InsetRow title="Phase" trailingValue="7 — Insights" />
            <InsetRow title="Timezone" trailingValue="Africa/Johannesburg" />
            <InsetRow
              title="Install on this device"
              rightControl={<PWAInstallButton />}
            />
          </InsetGroup>

          <InsetGroup header="Reference">
            <InsetRow
              leadingIcon={<Car className="w-4 h-4" />}
              title="Vehicle catalogue"
              trailingValue={`${state.vehicle_catalogue.length} models`}
              chevron
              onClick={() => setSubPage('catalogue')}
            />
            <InsetRow
              leadingIcon={<Layers className="w-4 h-4" />}
              title="Design system components"
              chevron
              onClick={() => setSubPage('design_system')}
            />
          </InsetGroup>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12">
      <PageHeader title="More" />
      <div className="px-4 max-w-[960px] mx-auto space-y-6">
        <InsetGroup
          header="Role view"
          footer="Staff view hides Clients, Money, prices, totals, and retention settings. Toggle back anytime."
        >
          <div className="p-4 bg-[var(--bg-surface)] space-y-3">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-[#5856D6]" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">
                Active view
              </span>
            </div>
            <SegmentedControl
              value={state.settings.active_role}
              onChange={(role: 'owner' | 'staff') => setActiveRole(role)}
              options={[
                { value: 'owner', label: 'Owner' },
                { value: 'staff', label: 'Staff (Helper)' },
              ]}
            />
          </div>
          {!isStaff && (
            <InsetRow
              title="Staff can see phone numbers"
              subtitle="Allows On my way and WhatsApp buttons in Staff view"
              rightControl={
                <Switch
                  checked={state.settings.staff_can_see_phones}
                  onChange={(val) => updateSettings({ staff_can_see_phones: val })}
                  label="Staff can see phone numbers"
                />
              }
            />
          )}
        </InsetGroup>

        {!isStaff && (onOpenInsights || onOpenGrowth || onOpenMoney) && (
          <InsetGroup header="Owner workspaces">
            {onOpenInsights && (
              <InsetRow
                leadingIcon={<BarChart3 className="w-4 h-4" />}
                leadingIconBg="#007AFF"
                title="Insights dashboard"
                subtitle="Overview, Money, Clients, Growth and Work metrics"
                chevron
                onClick={onOpenInsights}
              />
            )}
            {onOpenGrowth && (
              <InsetRow
                leadingIcon={<TrendingUp className="w-4 h-4" />}
                leadingIconBg="#34C759"
                title="Growth hub"
                subtitle={`${state.leads.length} leads · ${
                  state.booking_requests.filter((r) => r.status === 'pending').length
                } booking requests`}
                chevron
                onClick={() => onOpenGrowth('leads')}
              />
            )}
            {onOpenMoney && (
              <InsetRow
                leadingIcon={<Wallet className="w-4 h-4" />}
                leadingIconBg="#5856D6"
                title="Money ledger"
                subtitle="Payments, expenses, buckets, helper pay and supplies"
                chevron
                onClick={onOpenMoney}
              />
            )}
          </InsetGroup>
        )}

        <InsetGroup>
          <InsetRow
            leadingIcon={<Briefcase className="w-4 h-4" />}
            leadingIconBg="#007AFF"
            title="Business"
            subtitle={state.settings.business_name}
            chevron
            onClick={() => setSubPage('business')}
          />
          <InsetRow
            leadingIcon={<MapPin className="w-4 h-4" />}
            leadingIconBg="#34C759"
            title="Location and streets"
            subtitle={`${state.settings.estate_name} · ${state.streets.length} streets`}
            chevron
            onClick={() => setSubPage('location')}
          />
          <InsetRow
            leadingIcon={<MapIcon className="w-4 h-4" />}
            leadingIconBg="#30B0C7"
            title="Estate map"
            subtitle={`${state.estate_map.pins.length} pins`}
            chevron
            onClick={() => setSubPage('estate_map')}
          />
        </InsetGroup>

        <InsetGroup>
          {!isStaff && (
            <InsetRow
              leadingIcon={<DollarSign className="w-4 h-4" />}
              leadingIconBg="#34C759"
              title="Prices"
              subtitle="2027 and pre-2027 cards, rules"
              chevron
              onClick={() => setSubPage('prices')}
            />
          )}
          <InsetRow
            leadingIcon={<Timer className="w-4 h-4" />}
            leadingIconBg="#5856D6"
            title="Time defaults"
            subtitle={state.settings.learn_from_jobs ? 'Learning on' : 'Using fixed defaults'}
            chevron
            onClick={() => setSubPage('time_defaults')}
          />
          <InsetRow
            leadingIcon={<CalendarClock className="w-4 h-4" />}
            leadingIconBg="#FF9500"
            title="Working pattern"
            subtitle={`${state.settings.working_days.length} days · ${state.settings.day_start}–${state.settings.day_end}`}
            chevron
            onClick={() => setSubPage('working_pattern')}
          />
          {!isStaff && (
            <>
              <InsetRow
                leadingIcon={<Target className="w-4 h-4" />}
                leadingIconBg="#FF3B30"
                title="Targets"
                subtitle={`${formatZAR(state.settings.monthly_take_home_target)}/month · ${formatZAR(
                  state.settings.hourly_floor,
                )}/h floor`}
                chevron
                onClick={() => setSubPage('targets')}
              />
              <InsetRow
                leadingIcon={<CloudSun className="w-4 h-4" />}
                leadingIconBg="#30B0C7"
                title="Weather thresholds"
                subtitle={
                  state.weather_preview_mode === 'live'
                    ? 'Open-Meteo live rules'
                    : `Preview: ${state.weather_preview_mode}`
                }
                chevron
                onClick={() => setSubPage('weather_thresholds')}
              />
              <InsetRow
                leadingIcon={<MessageSquare className="w-4 h-4" />}
                leadingIconBg="#34C759"
                title="Message templates"
                subtitle="13 editable WhatsApp templates"
                chevron
                onClick={() => setSubPage('templates')}
              />
              <InsetRow
                leadingIcon={<CalendarOff className="w-4 h-4" />}
                leadingIconBg="#FF9500"
                title="Holidays and away dates"
                subtitle={`${state.settings.public_holidays.length} holidays · ${state.settings.owner_away_dates.length} away`}
                chevron
                onClick={() => setSubPage('holidays')}
              />
              <InsetRow
                leadingIcon={<Package className="w-4 h-4" />}
                leadingIconBg="#5856D6"
                title="Packs, stamps and due rules"
                subtitle={`Once-off follow-up ${state.settings.once_off_due_days} d`}
                chevron
                onClick={() => setSubPage('retention_rules')}
              />
            </>
          )}
        </InsetGroup>

        <InsetGroup>
          <InsetRow
            leadingIcon={<Database className="w-4 h-4" />}
            leadingIconBg="#8E8E93"
            title="Data"
            subtitle={state.settings.show_sample_data ? 'Sample data on' : 'Export and backup'}
            chevron
            onClick={() => setSubPage('data')}
          />
          <InsetRow
            leadingIcon={<Info className="w-4 h-4" />}
            leadingIconBg="#007AFF"
            title="About"
            chevron
            onClick={() => setSubPage('about')}
          />
        </InsetGroup>
      </div>
    </div>
  );
};
