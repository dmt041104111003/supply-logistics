import { Pressable, View } from 'react-native';
import { Link, useNavigation } from 'expo-router';
import { useContext, useEffect } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { User2 } from 'lucide-react-native';
import FarmerInformationGuest from '@/components/farmers/info/FarmerInformationGuest';
import FarmerInformation from '@/components/farmers/info/FarmerInformation';
import { useSelectedFarmerState } from '@/state/state';
import cn from '@/utils/cn';
import Colors from '@/constants/Colors';
import i18n from '@/locales/i18n';

export default function FarmersInfo() {
  const { guestAccess } = useContext(AuthContext) as {
    guestAccess: boolean;
  };
  const { selectedFarmer } = useSelectedFarmerState();
  const navigation = useNavigation();

  useEffect(() => {
    navigation.setOptions({
      title: guestAccess
        ? i18n.t('farmers.info.guestFarmer')
        : [selectedFarmer?.name, selectedFarmer?.surname].filter(Boolean).join(' '),
      headerRight: () => (
        <Link href="/user-settings" asChild>
          <Pressable>
            {({ pressed }) => (
              <View
                className={cn(
                  pressed ? 'bg-LightOrange' : 'bg-Orange',
                  'rounded-full p-[6px]'
                )}
              >
                <User2 color={Colors.white} size={14} />
              </View>
            )}
          </Pressable>
        </Link>
      ),
    });
  }, [selectedFarmer, guestAccess]);

  if (guestAccess) {
    return <FarmerInformationGuest />;
  }

  return <FarmerInformation selectedFarmer={selectedFarmer} />;
}
