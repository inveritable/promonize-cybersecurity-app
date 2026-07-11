const appJson = require("./app.json");

// Prefer .env when present; always fall back to production so release APKs never ship 10.0.2.2.
const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
  appJson.expo?.extra?.apiBaseUrl ||
  "https://api.promonize.com";

module.exports = {
  expo: {
    ...appJson.expo,
    extra: {
      ...appJson.expo.extra,
      apiBaseUrl,
    },
  },
};
