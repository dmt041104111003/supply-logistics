import { Text, View } from 'react-native';
import i18n from '@/locales/i18n';
import ViewSwitcher, { type ViewSwitcherProps } from './ViewSwitcher';

export default function MapView(props: ViewSwitcherProps) {
  return (
    <View className="flex-1 items-center justify-center bg-White p-5">
      <ViewSwitcher {...props} />
      <Text className="text-center text-base">
        {i18n.t('plots.mapNativeOnly')}
      </Text>
    </View>
  );
}
