import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

function webVibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Silently ignore unsupported web vibration environments
  }
}

export const haptics = {
  async tap() {
    try {
      if (isNative()) {
        await Haptics.impact({ style: ImpactStyle.Light });
      } else {
        webVibrate(10);
      }
    } catch {
      // No-op fallback
    }
  },

  async selection() {
    try {
      if (isNative()) {
        await Haptics.selectionStart();
        await Haptics.selectionChanged();
        await Haptics.selectionEnd();
      } else {
        webVibrate(8);
      }
    } catch {
      // No-op fallback
    }
  },

  async medium() {
    try {
      if (isNative()) {
        await Haptics.impact({ style: ImpactStyle.Medium });
      } else {
        webVibrate(20);
      }
    } catch {
      // No-op fallback
    }
  },

  async impact() {
    try {
      if (isNative()) {
        await Haptics.impact({ style: ImpactStyle.Heavy });
      } else {
        webVibrate(30);
      }
    } catch {
      // No-op fallback
    }
  },

  async success() {
    try {
      if (isNative()) {
        await Haptics.notification({ type: NotificationType.Success });
      } else {
        webVibrate([15, 40, 25]);
      }
    } catch {
      // No-op fallback
    }
  },

  async error() {
    try {
      if (isNative()) {
        await Haptics.notification({ type: NotificationType.Error });
      } else {
        webVibrate([40, 30, 40]);
      }
    } catch {
      // No-op fallback
    }
  },
};
