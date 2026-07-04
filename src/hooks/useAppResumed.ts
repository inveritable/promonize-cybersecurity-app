import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";

/** Re-run when the app returns from background (e.g. Android system Settings). */
export function useAppResumed(onResume: () => void) {
  useEffect(() => {
    let last: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener("change", (next) => {
      if (last.match(/inactive|background/) && next === "active") {
        onResume();
      }
      last = next;
    });
    return () => sub.remove();
  }, [onResume]);
}
