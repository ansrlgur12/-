import { registerRootComponent } from 'expo';

import App from './src/App';
import { startBackgroundHandling } from './src/lib/background';

// 앱이 백그라운드로 갔다 돌아올 때 재접속, 푸시 알림 등록
startBackgroundHandling();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
