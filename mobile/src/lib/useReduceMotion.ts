import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** True when the user prefers less motion (respect for animations). */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (mounted) setReduce(!!v);
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => {
      setReduce(!!v);
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduce;
}
