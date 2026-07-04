import "react-native-gesture-handler";
import * as SplashScreen from "expo-splash-screen";
import { registerRootComponent } from "expo";
import App from "./App";

// Keep native splash until JS calls hideAsync (see App.tsx after fonts).
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 0 });

registerRootComponent(App);
