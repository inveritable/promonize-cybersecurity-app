export type ThemeColors = {
  bg: string;
  bgSecondary: string;
  textPrimary: string;
  textSecondary: string;
  /** Eyebrows / meta labels (theme-aware; avoids hardcoded slate). */
  textMuted: string;
  /** Primary actions / tabs (teal; historical key name). */
  accentBlue: string;
  accentPurple: string;
  accentPink: string;
  accentGreen: string;
  accentOrange: string;
  riskLow: string;
  riskMedium: string;
  riskHigh: string;
  cardBg: string;
  border: string;
  shadow: string;
  /** Low-opacity primary for pulsing borders (animated string interpolation). */
  accentGlowLow: string;
  accentGlowHigh: string;
  /** Low-opacity “protected” green for radar / hero accents. */
  riskLowSurface: string;
};

export const lightColors: ThemeColors = {
  bg: "#FFFFFF",
  bgSecondary: "#F4F5F8",
  textPrimary: "#343434",
  textSecondary: "#5C6370",
  textMuted: "rgba(92, 99, 112, 0.72)",
  accentBlue: "#243B55",
  accentPurple: "#3D5A80",
  accentPink: "#5B8DEF",
  accentGreen: "#2D6A4F",
  accentOrange: "#B45309",
  riskLow: "#2D6A4F",
  riskMedium: "#B45309",
  riskHigh: "#C2410C",
  cardBg: "#FFFFFF",
  border: "rgba(52, 52, 52, 0.08)",
  shadow: "#1C2333",
  accentGlowLow: "rgba(36, 59, 85, 0.16)",
  accentGlowHigh: "rgba(36, 59, 85, 0.38)",
  riskLowSurface: "rgba(45, 106, 79, 0.14)",
};
