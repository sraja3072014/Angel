import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.kingofking.angelai",
  appName: "Angel AI",
  webDir: "dist",
  android: {
    allowMixedContent: true,
  },
};

export default config;
