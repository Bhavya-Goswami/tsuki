import { registerWebModule, NativeModule } from 'expo';

// TsukiDownloadsModule is not available on the web platform.
class TsukiDownloadsModule extends NativeModule<{}> {}

export default registerWebModule(TsukiDownloadsModule, 'TsukiDownloadsModule');
