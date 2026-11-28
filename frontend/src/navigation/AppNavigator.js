import { StyleSheet, View } from 'react-native';
import BottomTabBar from '../components/BottomTabBar';
import ToastBanner from '../components/ToastBanner';
import { useAppState } from '../context/AppStateContext';
import ChatScreen from '../screens/ChatScreen';
import DiagnosticsScreen from '../screens/DiagnosticsScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import DocumentScreen from '../screens/DocumentScreen';
import HistoryScreen from '../screens/HistoryScreen';
import HomeScreen from '../screens/HomeScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SavedItemsScreen from '../screens/SavedItemsScreen';
import ScannerScreen from '../screens/ScannerScreen';
import SplashScreen from '../screens/SplashScreen';
import VoiceScreen from '../screens/VoiceScreen';

export default function AppNavigator() {
  const { phase, activeTab, subScreen, navigateTab, toastMessage } =
    useAppState();

  let content = null;

  if (phase === 'splash') {
    content = <SplashScreen />;
  } else if (phase === 'onboarding') {
    content = <OnboardingScreen />;
  } else if (subScreen) {
    switch (subScreen.name) {
      case 'Scanner':
        content = <ScannerScreen initialMode={subScreen.params?.initialMode} />;
        break;
      case 'Voice':
        content = <VoiceScreen />;
        break;
      case 'Document':
        content = <DocumentScreen />;
        break;
      case 'SavedItems':
        content = <SavedItemsScreen />;
        break;
      case 'Diagnostics':
        content = <DiagnosticsScreen />;
        break;
      default:
        content = <HomeScreen />;
    }
  } else {
    let tabContent = <HomeScreen />;
    switch (activeTab) {
      case 'Home':
        tabContent = <HomeScreen />;
        break;
      case 'Discover':
        tabContent = <DiscoverScreen />;
        break;
      case 'Assistant':
        tabContent = <ChatScreen />;
        break;
      case 'History':
        tabContent = <HistoryScreen />;
        break;
      case 'Profile':
        tabContent = <ProfileScreen />;
        break;
      default:
        tabContent = <HomeScreen />;
    }

    content = (
      <View style={styles.mainContainer}>
        {tabContent}
        <BottomTabBar activeTab={activeTab} onSelectTab={navigateTab} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {content}
      <ToastBanner message={toastMessage} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#060608',
  },
  mainContainer: {
    flex: 1,
  },
});
