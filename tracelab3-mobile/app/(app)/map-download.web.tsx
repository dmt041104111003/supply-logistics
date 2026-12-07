import { Text, View } from 'react-native';
import i18n from '@/locales/i18n';

export default function MapDownload() {
  return (
    <View className="flex-1 items-center justify-center bg-White p-5">
      <Text className="text-center text-base">
        {i18n.t('plots.offlineNativeOnly')}
      </Text>
    </View>
  );
}
