import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Platform, Pressable, Text } from 'react-native';
import Colors from '@/constants/Colors';
import i18n from '@/locales/i18n';

export default function HeaderBackButton({
  onPress,
}: {
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={i18n.t('back')}
      hitSlop={12}
      onPress={onPress ?? (() => router.back())}
      className="mr-3 flex flex-row items-center justify-center"
    >
      <ChevronLeft color={Colors.orange} size={24} />
      {Platform.OS !== 'ios' && (
        <Text className="font-medium text-Orange text-[18px]">{i18n.t('back')}</Text>
      )}
    </Pressable>
  );
}
