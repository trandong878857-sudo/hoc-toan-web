import type { CapacitorConfig } from '@capacitor/cli';
const liveDevUrl = process.env.CAPACITOR_DEV_SERVER_URL?.trim();
const config: CapacitorConfig = {
  appId: 'online.hocgihocdi.app',
  appName: 'Học Gì Học Đi',
  webDir: 'client/dist',
  ...(liveDevUrl ? { server: { url: liveDevUrl } } : {}),
};
export default config;
