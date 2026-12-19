import { StaffRole } from '@restaurant-saas/shared';
import { ChefHat, LayoutDashboard } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';

interface StaffLoginPageProps {
  portal: 'admin' | 'kitchen';
}

interface LocationState {
  from?: { pathname?: string };
}

export function StaffLoginPage({ portal }: StaffLoginPageProps) {
  const { login, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isKitchenPortal = portal === 'kitchen';
  const Icon = isKitchenPortal ? ChefHat : LayoutDashboard;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const staff = await login({
        ...(restaurantSlug.trim() ? { restaurantSlug: restaurantSlug.trim() } : {}),
        email: email.trim(),
        password,
      });

      if (isKitchenPortal) {
        if (![StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN].includes(staff.role)) {
          logout();
          setErrorMessage('This account does not have permission to access the Kitchen Display.');
          setSubmitting(false);
          return;
        }
      } else if (staff.role === StaffRole.KITCHEN) {
        logout();
        setErrorMessage('Kitchen staff should sign in via the Kitchen Display login.');
        setSubmitting(false);
        return;
      }

      notify({
        tone: 'success',
        title: 'Signed in',
        message: `Welcome back, ${staff.name}`,
      });

      const fromPath = (location.state as LocationState | null)?.from?.pathname;
      const defaultTarget = isKitchenPortal ? '/kitchen/orders' : '/admin/dashboard';
      navigate(fromPath ?? defaultTarget, { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Sign in failed. Please check your credentials and try again.',
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10 text-charcoal">
      <div className="w-full max-w-md rounded-2xl border border-warm-border bg-card p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-terracotta text-white">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-terracotta">
              {isKitchenPortal ? 'Kitchen Display System' : 'Restaurant Admin'}
            </p>
            <h1 className="text-xl font-semibold text-charcoal">Staff Sign In</h1>
          </div>
        </div>

        <p className="mt-3 text-sm text-muted-ink">
          Sign in with your restaurant staff credentials. Your session is isolated to your
          restaurant.
        </p>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-crimson/30 bg-crimson-soft px-4 py-3 text-sm font-medium text-crimson"
          >
            {errorMessage}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Input
            label="Restaurant Slug (optional if email is unique)"
            name="restaurantSlug"
            placeholder="e.g. bistro-gusto"
            value={restaurantSlug}
            onChange={(e) => setRestaurantSlug(e.target.value)}
            autoComplete="organization"
          />

          <Input
            label="Email"
            name="email"
            type="email"
            required
            placeholder="staff@restaurant.example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />

          <Input
            label="Password"
            name="password"
            type="password"
            required
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />

          <Button type="submit" className="w-full" isLoading={submitting}>
            {isKitchenPortal ? 'Open Kitchen Display' : 'Sign In to Admin'}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-warm-border pt-4 text-xs text-muted-ink">
          <Link to="/" className="hover:text-charcoal">
            ← Back to Home
          </Link>
          <Link
            to={isKitchenPortal ? '/admin/login' : '/kitchen/login'}
            className="font-medium text-terracotta hover:text-terracotta-hover"
          >
            {isKitchenPortal ? 'Admin Login' : 'Kitchen Login'}
          </Link>
        </div>
      </div>
    </div>
  );
}
