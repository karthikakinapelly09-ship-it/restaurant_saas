import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { ErrorState, LoadingState } from '../components/ui/StateViews';
import { useAuth, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import {
  fetchRestaurantProfileApi,
  updateRestaurantProfileApi,
  updateRestaurantSettingsApi,
} from '../services/restaurantService';

export function AdminSettingsPage() {
  const { refreshProfile } = useAuth();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Restaurant profile state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [savingProfile, setSavingProfile] = useState(false);

  // Restaurant settings state
  const [allowPayAtCounter, setAllowPayAtCounter] = useState(true);
  const [allowCashAtTable, setAllowCashAtTable] = useState(true);
  const [allowUpi, setAllowUpi] = useState(false);
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [taxPercentage, setTaxPercentage] = useState('');
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState(false);
  const [serviceChargePercentage, setServiceChargePercentage] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { restaurant, settings } = await fetchRestaurantProfileApi();
      setName(restaurant.name);
      setDescription(restaurant.description ?? '');
      setLogoUrl(restaurant.logoUrl ?? '');
      setAddress(restaurant.address ?? '');
      setPhone(restaurant.phone ?? '');
      setEmail(restaurant.email ?? '');
      setCurrency(restaurant.currency);

      if (settings) {
        setAllowPayAtCounter(settings.allowPayAtCounter);
        setAllowCashAtTable(settings.allowCashAtTable);
        setAllowUpi(settings.allowUpi);
        setUpiId(settings.upiId ?? '');
        setUpiPayeeName(settings.upiPayeeName ?? '');
        setTaxEnabled(settings.taxEnabled);
        setTaxPercentage(settings.taxPercentage ?? '');
        setServiceChargeEnabled(settings.serviceChargeEnabled);
        setServiceChargePercentage(settings.serviceChargePercentage ?? '');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await updateRestaurantProfileApi({
        name: name.trim(),
        description: description.trim() || null,
        logoUrl: logoUrl.trim() || null,
        address: address.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        currency: currency.trim().toUpperCase(),
      });
      await refreshProfile();
      notify({ tone: 'success', title: 'Restaurant profile updated' });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to update profile',
        message: err instanceof ApiClientError ? err.message : 'Request failed.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,48}$/;

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSettingsError(null);

    const trimmedUpiId = upiId.trim();
    if (allowUpi && !trimmedUpiId) {
      setSettingsError('Please enter a UPI ID before enabling UPI payments.');
      return;
    }
    if (trimmedUpiId && !UPI_VPA_REGEX.test(trimmedUpiId)) {
      setSettingsError('UPI ID must be a valid handle such as merchant@okaxis.');
      return;
    }

    setSavingSettings(true);
    try {
      await updateRestaurantSettingsApi({
        allowPayAtCounter,
        allowCashAtTable,
        allowUpi,
        upiId: trimmedUpiId || null,
        upiPayeeName: upiPayeeName.trim() || null,
        taxEnabled,
        taxPercentage: taxPercentage.trim() ? Number.parseFloat(taxPercentage) : null,
        serviceChargeEnabled,
        serviceChargePercentage: serviceChargePercentage.trim()
          ? Number.parseFloat(serviceChargePercentage)
          : null,
      });
      notify({ tone: 'success', title: 'Payment & tax settings saved' });
    } catch (err) {
      setSettingsError(
        err instanceof ApiClientError ? err.message : 'Unable to update restaurant settings.',
      );
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading restaurant configuration..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to load settings"
        message={error}
        onRetry={() => void loadSettings()}
      />
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-charcoal">Restaurant Settings</h1>
        <p className="text-sm text-muted-ink">
          Configure your restaurant profile, enabled customer payment options, UPI details, taxes,
          and service charges.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-warm-border bg-card p-6"
        >
          <h2 className="border-b border-warm-border pb-3 text-base font-semibold text-charcoal">
            Restaurant Profile
          </h2>

          <Input
            label="Restaurant Name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Textarea
            label="Description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Input
            label="Logo URL"
            type="url"
            placeholder="https://example.com/logo.png"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
          />
          <Textarea
            label="Address"
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input
              label="Contact Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <Input
            label="Currency Code"
            required
            maxLength={10}
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          />

          <div className="pt-2">
            <Button type="submit" isLoading={savingProfile}>
              Save Profile
            </Button>
          </div>
        </form>

        <form
          onSubmit={handleSaveSettings}
          className="space-y-5 rounded-2xl border border-warm-border bg-card p-6"
        >
          <h2 className="border-b border-warm-border pb-3 text-base font-semibold text-charcoal">
            Payment &amp; Billing Settings
          </h2>

          <div className="space-y-2.5">
            <p className="text-sm font-medium text-charcoal">Enabled Payment Methods</p>
            <label className="flex items-center gap-2 text-sm text-charcoal">
              <input
                type="checkbox"
                checked={allowPayAtCounter}
                onChange={(e) => setAllowPayAtCounter(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Allow Pay at Counter
            </label>
            <label className="flex items-center gap-2 text-sm text-charcoal">
              <input
                type="checkbox"
                checked={allowCashAtTable}
                onChange={(e) => setAllowCashAtTable(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Allow Cash at Table
            </label>
            <label className="flex items-center gap-2 text-sm text-charcoal">
              <input
                type="checkbox"
                checked={allowUpi}
                onChange={(e) => setAllowUpi(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Allow UPI (Manual Verification)
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="UPI ID"
              placeholder="restaurant@upi"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              disabled={!allowUpi}
            />
            <Input
              label="UPI Payee Name"
              placeholder="Restaurant Name"
              value={upiPayeeName}
              onChange={(e) => setUpiPayeeName(e.target.value)}
              disabled={!allowUpi}
            />
          </div>

          <div className="space-y-3 border-t border-warm-border pt-4">
            <label className="flex items-center gap-2 text-sm font-medium text-charcoal">
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setTaxEnabled(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Enable Tax
            </label>
            <Input
              label="Tax Percentage (%)"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={taxPercentage}
              onChange={(e) => setTaxPercentage(e.target.value)}
              disabled={!taxEnabled}
            />
          </div>

          <div className="space-y-3 border-t border-warm-border pt-4">
            <label className="flex items-center gap-2 text-sm font-medium text-charcoal">
              <input
                type="checkbox"
                checked={serviceChargeEnabled}
                onChange={(e) => setServiceChargeEnabled(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Enable Service Charge
            </label>
            <Input
              label="Service Charge Percentage (%)"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={serviceChargePercentage}
              onChange={(e) => setServiceChargePercentage(e.target.value)}
              disabled={!serviceChargeEnabled}
            />
          </div>

          {settingsError ? (
            <p
              role="alert"
              className="rounded-xl border border-crimson/30 bg-crimson-soft px-3.5 py-2.5 text-xs font-medium text-crimson"
            >
              {settingsError}
            </p>
          ) : null}

          <div className="pt-1">
            <Button type="submit" isLoading={savingSettings}>
              Save Payment &amp; Tax Settings
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
