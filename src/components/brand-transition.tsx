"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ProjectLogo } from "@/components/project-logo";

type BrandTransitionContextValue = {
  showTransition: (durationMs: number) => Promise<void>;
};

const BrandTransitionContext = createContext<BrandTransitionContextValue | null>(null);

export function BrandTransitionProvider({ children }: { children: ReactNode }) {
  const [isVisible, setIsVisible] = useState(true);
  const timeoutRef = useRef<number | null>(null);
  const showTransition = useCallback((durationMs: number) => new Promise<void>((resolve) => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setIsVisible(true);
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      setIsVisible(false);
      resolve();
    }, durationMs);
  }), []);

  useEffect(() => {
    void showTransition(500);
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, [showTransition]);

  return (
    <BrandTransitionContext.Provider value={{ showTransition }}>
      {children}
      {isVisible && (
        <div className="brand-transition" role="status" aria-label="EVkap is loading">
          <div className="brand-transition-content">
            <div className="brand-transition-lockup">
              <ProjectLogo className="brand-logo-transition" priority />
            </div>
            <span className="brand-transition-loader" aria-hidden="true"><span /></span>
          </div>
        </div>
      )}
    </BrandTransitionContext.Provider>
  );
}

export function useBrandTransition() {
  const transition = useContext(BrandTransitionContext);
  if (!transition) {
    throw new Error("useBrandTransition must be used within BrandTransitionProvider.");
  }
  return transition;
}
