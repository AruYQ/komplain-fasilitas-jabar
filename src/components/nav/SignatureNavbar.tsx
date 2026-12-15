'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AccountSocket } from './AccountSocket';
import { NAV_ITEMS, NavSectionIcon, resolveActiveNavIndex } from './NavIcons';
import styles from './SignatureNavbar.module.css';

interface SignatureNavbarProps {
  onOpenAuth: () => void;
}

const RIBBON_SHIFT_PCT = ['-45.833333%', '-37.5%', '-29.166667%', '-20.833333%'] as const;

export function SignatureNavbar({ onOpenAuth }: SignatureNavbarProps) {
  const pathname = usePathname();
  const routeIndex = resolveActiveNavIndex(pathname);

  // Optimistic active index scoped to current route so rapid spam-clicks retarget smoothly
  const [pendingNav, setPendingNav] = useState<{ idx: number; fromRoute: number } | null>(null);
  const optimisticIndex =
    pendingNav && pendingNav.fromRoute === routeIndex ? pendingNav.idx : routeIndex;
  const [iconIndex, setIconIndex] = useState<number>(routeIndex);
  const prevIndexRef = useRef<number>(routeIndex);
  const discRef = useRef<HTMLDivElement>(null);
  const squashAnimRef = useRef<Animation | null>(null);
  const crossfadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevIndexRef.current === optimisticIndex) return;
    prevIndexRef.current = optimisticIndex;

    if (crossfadeTimerRef.current !== null) {
      window.clearTimeout(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Mid-flight icon swap (~200ms into the 500ms spring), or instant on reduced-motion
    crossfadeTimerRef.current = window.setTimeout(
      () => {
        setIconIndex(optimisticIndex);
        crossfadeTimerRef.current = null;
      },
      reducedMotion ? 0 : 200,
    );

    if (reducedMotion) return;

    // Subtle landing squash right as the floating disc settles into the target notch
    const disc = discRef.current;
    if (disc && typeof disc.animate === 'function') {
      squashAnimRef.current?.cancel();
      squashAnimRef.current = disc.animate(
        [
          { transform: 'scale(1, 1)', offset: 0 },
          { transform: 'scale(1, 1)', offset: 0.74 },
          { transform: 'scale(1.11, 0.89)', offset: 0.86 },
          { transform: 'scale(0.97, 1.03)', offset: 0.94 },
          { transform: 'scale(1, 1)', offset: 1 },
        ],
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        },
      );
    }

    return () => {
      if (crossfadeTimerRef.current !== null) {
        window.clearTimeout(crossfadeTimerRef.current);
      }
    };
  }, [optimisticIndex]);

  const ribbonShift = RIBBON_SHIFT_PCT[optimisticIndex] ?? RIBBON_SHIFT_PCT[0];

  return (
    <nav className={styles.dock} aria-label="Navigasi utama">
      <div className={styles.bar} data-testid="signature-navbar">
        {/* Seamless fake-glass backdrop with translating concave notch */}
        <div className={styles.glassBackdrop} aria-hidden="true">
          <div className={styles.wingLeft} />
          <div className={styles.notchMask}>
            <div className={styles.notchRibbon} style={{ transform: `translateX(${ribbonShift})` }}>
              <div className={styles.ribbonSide} />
              <svg className={styles.notchSvg} viewBox="0 0 96 68" preserveAspectRatio="none">
                <path
                  d="M 0 0 L 10 0 C 24 0 25 28 48 28 C 71 28 72 0 86 0 L 96 0 L 96 68 L 0 68 Z"
                  fill="var(--glass-bg)"
                />
                <path
                  d="M 0 0.75 L 10 0.75 C 24 0.75 25 28.75 48 28.75 C 71 28.75 72 0.75 86 0.75 L 96 0.75"
                  fill="none"
                  stroke="var(--edge-sheen)"
                  strokeWidth="1.2"
                />
              </svg>
              <div className={styles.ribbonSide} />
            </div>
          </div>
          <div className={styles.wingRight} />
        </div>

        {/* Left identical circular socket: Theme toggle */}
        <div className={styles.socketCell}>
          <ThemeToggle socketTestId="nav-socket-left" />
        </div>

        {/* Center equal-width 4-slot track + unified sliding floating icon circle */}
        <div className={styles.track} data-testid="nav-track">
          <div className={styles.carriageTrack} aria-hidden="true">
            <div
              className={styles.carriage}
              style={{ transform: `translateX(${optimisticIndex * 100}%)` }}
            >
              <div ref={discRef} className={styles.floatingDisc} data-testid="nav-floating-disc">
                <span className={styles.discIcons}>
                  {NAV_ITEMS.map((item, idx) => (
                    <span
                      key={item.key}
                      className={`${styles.discIconLayer} ${
                        iconIndex === idx ? styles.discIconVisible : styles.discIconHidden
                      }`}
                    >
                      <NavSectionIcon section={item.key} className={styles.discSvg} />
                    </span>
                  ))}
                </span>
              </div>
            </div>
          </div>

          <ul className={styles.slotList}>
            {NAV_ITEMS.map((item, idx) => {
              const isActive = optimisticIndex === idx;
              return (
                <li key={item.key} className={styles.slotItem} data-testid={`nav-slot-${item.key}`}>
                  <Link
                    href={item.href}
                    className={`${styles.slotLink} ${isActive ? styles.slotLinkActive : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setPendingNav({ idx, fromRoute: routeIndex })}
                    data-testid={`nav-link-${item.key}`}
                  >
                    <span className={styles.slotLabel} data-testid={`nav-label-${item.key}`}>
                      {item.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Right identical circular socket: Dummy Account switcher */}
        <div className={styles.socketCell}>
          <AccountSocket onOpenAuth={onOpenAuth} socketTestId="nav-socket-right" />
        </div>
      </div>
    </nav>
  );
}
