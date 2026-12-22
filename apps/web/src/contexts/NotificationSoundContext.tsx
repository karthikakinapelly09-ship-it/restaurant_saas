import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  notificationAudioEngine,
  playNewOrderNotificationSound,
  playWaiterRequestNotificationSound,
} from '../utils/notificationSound';
import { getSoundPreference, setSoundPreference, type SoundPreference } from '../utils/storage';
import {
  NotificationSoundContext,
  type NotificationSoundContextValue,
  type SoundStatus,
  useToast,
} from './contextStore';

export function NotificationSoundProvider({ children }: { children: ReactNode }) {
  const { notify } = useToast();

  const [preference, setPreferenceState] = useState<SoundPreference>(() => getSoundPreference());
  const [audioActivated, setAudioActivated] = useState<boolean>(() =>
    notificationAudioEngine.isActivated(),
  );

  // If staff previously kept Sound ON, unlock AudioContext seamlessly on their next page interaction
  useEffect(() => {
    if (preference !== 'enabled' || audioActivated) {
      return;
    }

    let cancelled = false;
    const handleUserGesture = () => {
      void notificationAudioEngine.activate().then((ok) => {
        if (!cancelled && ok) {
          setAudioActivated(true);
        }
      });
    };

    window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleUserGesture, { capture: true, passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', handleUserGesture, { capture: true });
      window.removeEventListener('keydown', handleUserGesture, { capture: true });
    };
  }, [preference, audioActivated]);

  const enableSound = useCallback(async (): Promise<boolean> => {
    setPreferenceState('enabled');
    setSoundPreference('enabled');

    const ok = await notificationAudioEngine.activate();
    setAudioActivated(ok);

    if (!ok) {
      notify({
        tone: 'warning',
        title: 'Audio playback unavailable',
        message: 'Browser prevented audio activation. Please interact with the page and try again.',
      });
    }

    return ok;
  }, [notify]);

  const muteSound = useCallback(() => {
    setPreferenceState('muted');
    setSoundPreference('muted');
  }, []);

  const playNewOrderCue = useCallback((): boolean => {
    if (preference !== 'enabled' || !notificationAudioEngine.isActivated()) {
      return false;
    }
    return playNewOrderNotificationSound();
  }, [preference]);

  const playWaiterRequestCue = useCallback((): boolean => {
    if (preference !== 'enabled' || !notificationAudioEngine.isActivated()) {
      return false;
    }
    return playWaiterRequestNotificationSound();
  }, [preference]);

  const soundStatus: SoundStatus =
    preference === 'muted' ? 'muted' : audioActivated ? 'enabled' : 'needs_activation';

  const value = useMemo<NotificationSoundContextValue>(
    () => ({
      preference,
      audioActivated,
      soundStatus,
      enableSound,
      muteSound,
      playNewOrderCue,
      playWaiterRequestCue,
    }),
    [
      preference,
      audioActivated,
      soundStatus,
      enableSound,
      muteSound,
      playNewOrderCue,
      playWaiterRequestCue,
    ],
  );

  return (
    <NotificationSoundContext.Provider value={value}>{children}</NotificationSoundContext.Provider>
  );
}
