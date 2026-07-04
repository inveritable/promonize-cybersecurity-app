import { createContext, useContext, type ReactNode } from "react";

type OnboardingGateContextValue = {
  /** Re-read onboarding flag from storage and update the root navigator. */
  refreshOnboardingStatus: () => Promise<void>;
};

const OnboardingGateContext = createContext<OnboardingGateContextValue | null>(null);

export function OnboardingGateProvider({
  children,
  refreshOnboardingStatus,
}: {
  children: ReactNode;
  refreshOnboardingStatus: () => Promise<void>;
}) {
  return (
    <OnboardingGateContext.Provider value={{ refreshOnboardingStatus }}>{children}</OnboardingGateContext.Provider>
  );
}

export function useOnboardingGate() {
  const ctx = useContext(OnboardingGateContext);
  if (!ctx) {
    throw new Error("useOnboardingGate must be used within OnboardingGateProvider.");
  }
  return ctx;
}
