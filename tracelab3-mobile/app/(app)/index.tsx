import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, View } from 'react-native';

import Topbar from '@/components/common/Topbar';
import HomeNavButton from '@/components/home/HomeNavButton';
import OfflineMapNotice from '@/components/home/OfflineMapNotice';
import NetworkNotice from '@/components/home/NetworkNotice';
import SessionNotice from '@/components/home/SessionNotice';
import FarmerSvg from '@/components/svg/FarmerSvg';
import PlotSvg from '@/components/svg/PlotSvg';

import i18n from '@/locales/i18n';
import SyncDataButton from '@/components/home/SyncDataButton';
import { useContext } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { useOfflineMapStatus } from '@/hooks/useOfflineMapStatus';

export default function Home() {
  const { isConnected, networkState, sessionState, logInGuest } =
    useContext(AuthContext);
  const offlineMapStatus = useOfflineMapStatus();

  const authenticated = sessionState === 'authenticated';
  const navHint =
    sessionState === 'guest'
      ? i18n.t('home.sessionNotice.navGuestArea')
      : i18n.t('home.sessionNotice.navLoginRequired');

  return (
    <SafeAreaView
      className="flex flex-col h-full bg-Background"
      edges={{ top: 'maximum', bottom: 'maximum' }}
    >
      <Topbar title={i18n.t('home.title')} />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex flex-col">
          <HomeNavButton
            title={i18n.t('home.farmers')}
            icon={FarmerSvg}
            link="/(farmers)/farmers"
            disabled={!authenticated}
            hint={navHint}
          />
          <HomeNavButton
            title={i18n.t('home.newPlot')}
            icon={PlotSvg}
            link="/(farmers)/newplot"
            disabled={!authenticated}
            hint={navHint}
          />
        </View>
        <View>
          <SessionNotice
            state={sessionState}
            onGuest={() => {
              void logInGuest();
            }}
          />
          <NetworkNotice networkState={networkState} />
          <OfflineMapNotice status={offlineMapStatus} isConnected={isConnected} />
        </View>
      </ScrollView>
      <View className="border-t bg-White border-t-LightGray">
        <SyncDataButton />
      </View>
    </SafeAreaView>
  );
}
