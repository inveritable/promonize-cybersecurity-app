/** CaBank-inspired type scale — Poppins across UI (see design folder). */
export const fonts = {
  regular: "Poppins_400Regular",
  medium: "Poppins_500Medium",
  semibold: "Poppins_600SemiBold",
  bold: "Poppins_700Bold",
} as const;

export const typeScale = {
  display: { fontFamily: fonts.semibold, fontSize: 28, letterSpacing: -0.4 },
  title: { fontFamily: fonts.semibold, fontSize: 22, letterSpacing: -0.2 },
  section: { fontFamily: fonts.semibold, fontSize: 18, letterSpacing: -0.15 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  label: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.2 },
  tab: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.1 },
} as const;
