import { NativeModule, requireNativeModule } from 'expo';

declare class TsukiDownloadsModule extends NativeModule<{}> {
  syncJobs: (payload: string, wifiOnly: boolean) => Promise<string>;
  getStates: () => string;
  removeJob: (id: string) => void;
}

export default requireNativeModule<TsukiDownloadsModule>('TsukiDownloads');
