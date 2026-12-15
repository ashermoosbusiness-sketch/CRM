import React, { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="text-[15px] text-[var(--text-secondary)]">Installed on this device</span>
    );
  }

  if (isInstallable) {
    return (
      <Button variant="tinted" icon={<Download className="w-4 h-4" />} onClick={install}>
        Add to home screen
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="tinted" icon={<Share className="w-4 h-4" />} onClick={() => setShowGuide(true)}>
          Add to home screen
        </Button>
        <BottomSheet
          open={showGuide}
          onClose={() => setShowGuide(false)}
          title="Add to home screen"
          height="medium"
          footer={
            <Button variant="primary" fullWidth onClick={() => setShowGuide(false)}>
              Done
            </Button>
          }
        >
          <div className="space-y-3 text-[16px] leading-[22px] text-[var(--text-primary)]">
            <p>1. Tap the Share button in Safari.</p>
            <p>2. Scroll down and tap Add to Home Screen.</p>
            <p>3. Tap Add to place Asher’s Mobile Detailing on your phone.</p>
          </div>
        </BottomSheet>
      </>
    );
  }

  return (
    <span className="text-[14px] text-[var(--text-secondary)]">
      Use browser menu to install app
    </span>
  );
};
