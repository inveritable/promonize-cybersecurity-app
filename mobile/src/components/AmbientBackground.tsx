import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useTheme } from "../context/ThemeContext";

export function AmbientBackground() {
  const { colors } = useTheme();
  const orbA = useRef(new Animated.Value(0)).current;
  const orbB = useRef(new Animated.Value(0)).current;
  const orbC = useRef(new Animated.Value(0)).current;
  const orbScale = useRef(new Animated.Value(0)).current;
  const particles = useMemo(() => Array.from({ length: 14 }, () => new Animated.Value(0)), []);

  useEffect(() => {
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(orbA, { toValue: 1, duration: 7000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbA, { toValue: 0, duration: 7000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(orbB, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbB, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(orbC, { toValue: 1, duration: 11000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbC, { toValue: 0, duration: 11000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
      Animated.loop(
        Animated.sequence([
          Animated.timing(orbScale, { toValue: 1, duration: 5200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(orbScale, { toValue: 0, duration: 5200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ),
      ...particles.map((p, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * 350),
            Animated.timing(p, {
              toValue: 1,
              duration: 4800 + (i % 4) * 500,
              easing: Easing.linear,
              useNativeDriver: true,
            }),
            Animated.timing(p, { toValue: 0, duration: 0, useNativeDriver: true }),
          ]),
        ),
      ),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [orbA, orbB, orbC, orbScale, particles]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <View style={[StyleSheet.absoluteFillObject, styles.gridWrap]}>
        {Array.from({ length: 10 }).map((_, i) => (
          <View key={`h-${i}`} style={[styles.hLine, { top: `${i * 10}%`, backgroundColor: "rgba(148,163,184,0.045)" }]} />
        ))}
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={`v-${i}`} style={[styles.vLine, { left: `${i * 14}%`, backgroundColor: "rgba(148,163,184,0.035)" }]} />
        ))}
      </View>

      <Animated.View
        style={[
          styles.orbBase,
          styles.orbGreen,
          {
            backgroundColor: "rgba(22,163,74,0.065)",
            transform: [
              { translateX: orbA.interpolate({ inputRange: [0, 1], outputRange: [0, 22] }) },
              { translateY: orbA.interpolate({ inputRange: [0, 1], outputRange: [0, 36] }) },
              { scale: orbScale.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
            ],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orbBase,
          styles.orbTeal,
          {
            backgroundColor: "rgba(45,212,191,0.055)",
            transform: [
              { translateX: orbB.interpolate({ inputRange: [0, 1], outputRange: [0, -26] }) },
              { translateY: orbB.interpolate({ inputRange: [0, 1], outputRange: [0, 28] }) },
              { scale: orbScale.interpolate({ inputRange: [0, 1], outputRange: [1.01, 0.97] }) },
            ],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orbBase,
          styles.orbViolet,
          {
            backgroundColor: "rgba(139,92,246,0.045)",
            transform: [
              { translateX: orbC.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) },
              { translateY: orbC.interpolate({ inputRange: [0, 1], outputRange: [0, -32] }) },
              { scale: orbScale.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.03] }) },
            ],
          },
        ]}
      />

      {particles.map((p, i) => (
        <Animated.View
          key={`p-${i}`}
          style={[
            styles.particle,
            {
              left: `${6 + i * 8}%`,
              backgroundColor: i % 3 === 0 ? colors.riskLow : i % 3 === 1 ? colors.accentBlue : colors.accentPurple,
              opacity: p.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.42, 0.22, 0] }),
              transform: [
                { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [34, -320] }) },
                { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.06] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gridWrap: { overflow: "hidden" },
  hLine: { position: "absolute", left: 0, right: 0, height: 1 },
  vLine: { position: "absolute", top: 0, bottom: 0, width: 1 },
  orbBase: {
    position: "absolute",
    width: 340,
    height: 340,
    borderRadius: 999,
  },
  orbGreen: { left: -72, top: 32 },
  orbTeal: { right: -64, top: 96 },
  orbViolet: { left: -48, bottom: 24 },
  particle: {
    position: "absolute",
    bottom: -10,
    width: 4,
    height: 4,
    borderRadius: 3,
  },
});
