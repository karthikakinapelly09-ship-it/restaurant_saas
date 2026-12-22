type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

function resolveAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.AudioContext ?? (window as WebkitWindow).webkitAudioContext ?? null;
}

class NotificationAudioEngine {
  private context: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (this.context) {
      return this.context;
    }
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    try {
      this.context = new Ctor();
      return this.context;
    } catch {
      return null;
    }
  }

  public isActivated(): boolean {
    return this.context !== null && this.context.state === 'running';
  }

  public async activate(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }

    return ctx.state === 'running';
  }

  /**
   * Plays a crisp two-note ascending chime for genuinely new orders.
   */
  public playNewOrder(): boolean {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') {
      return false;
    }

    const now = ctx.currentTime;
    this.scheduleTone(ctx, {
      frequency: 783.99, // G5
      startTime: now,
      duration: 0.16,
      gainPeak: 0.16,
      type: 'triangle',
    });
    this.scheduleTone(ctx, {
      frequency: 987.77, // B5
      startTime: now + 0.13,
      duration: 0.24,
      gainPeak: 0.18,
      type: 'triangle',
    });

    return true;
  }

  /**
   * Plays a distinct double-pulse service bell tone for waiter assistance requests.
   */
  public playWaiterRequest(): boolean {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') {
      return false;
    }

    const now = ctx.currentTime;
    for (const offset of [0, 0.2]) {
      this.scheduleTone(ctx, {
        frequency: 659.25, // E5
        startTime: now + offset,
        duration: 0.14,
        gainPeak: 0.14,
        type: 'sine',
      });
      this.scheduleTone(ctx, {
        frequency: 1046.5, // C6
        startTime: now + offset,
        duration: 0.16,
        gainPeak: 0.1,
        type: 'sine',
      });
    }

    return true;
  }

  private scheduleTone(
    ctx: AudioContext,
    params: {
      frequency: number;
      startTime: number;
      duration: number;
      gainPeak: number;
      type: OscillatorType;
    },
  ): void {
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = params.type;
      oscillator.frequency.setValueAtTime(params.frequency, params.startTime);

      gain.gain.setValueAtTime(0.0001, params.startTime);
      gain.gain.exponentialRampToValueAtTime(params.gainPeak, params.startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, params.startTime + params.duration);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.start(params.startTime);
      oscillator.stop(params.startTime + params.duration + 0.02);
    } catch {
      // Gracefully ignore audio scheduling failures
    }
  }

  /**
   * Resets internal AudioContext reference (intended for automated tests).
   */
  public resetForTests(): void {
    this.context = null;
  }
}

export const notificationAudioEngine = new NotificationAudioEngine();

export function playNewOrderNotificationSound(): boolean {
  return notificationAudioEngine.playNewOrder();
}

export function playWaiterRequestNotificationSound(): boolean {
  return notificationAudioEngine.playWaiterRequest();
}
