import { useNavigation } from 'expo-router';
import {
  Check,
  Download,
  Navigation,
  Trash,
  X,
} from 'lucide-react-native';
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
  StyleSheet,
} from 'react-native';
import { Map, Camera, ViewAnnotation, OfflineManager } from '@maplibre/maplibre-react-native';
import { mapStyle, offlineDownloadsEnabled } from '@/utils/basemap';
import { getManagedPacks, verifyManagedStyle } from '@/utils/mapOffline';
import AppModal from '@/components/common/AppModal';
import i18n from '@/locales/i18n';
import * as Location from 'expo-location';
import { LocationObject } from 'expo-location';
import { Input } from '@/components/common/Input';
import { AuthContext } from '@/context/AuthContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import cn from '@/utils/cn';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import Colors from '@/constants/Colors';
import HeaderBackButton from '@/components/common/HeaderBackButton';
import {
  applyProgress,
  shouldKeepPolling,
  toPackView,
  type OfflinePackView,
} from '@/utils/offlinePacks';
import {
  boundsReady,
  estimatePackSize,
  type DownloadBounds,
} from '@/utils/offlineBounds';

export default function MapDownload() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const { isConnected } = useContext(AuthContext) as { isConnected: boolean };

  const [location, setLocation] = useState<LocationObject | null>(null);

  const [offlinePacks, setOfflinePacks] = useState<OfflinePackView[]>([]);
  const [bounds, setBounds] = useState<DownloadBounds | null>(null);
  const [estimatedSize, setEstimatedSize] = useState<number>(0);
  const [selectingMap, setSelectingMap] = useState<boolean>(false);
  const [downloadConfirm, setDownloadConfirm] = useState<boolean>(false);
  const [packName, setPackName] = useState<string>('');
  const [hasInputError, setHasInputError] = useState<boolean>(false);

  const cameraRef = useRef<CameraRef>(null);

  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingRef = useRef(false);
  const mountedRef = useRef(true);
  const downloadActiveRef = useRef(false);
  const listenedPacksRef = useRef(new Set<string>());

  const setDownloading = useCallback((value: boolean) => {
    downloadActiveRef.current = value;
  }, []);

  const readPacks = useCallback(async (): Promise<OfflinePackView[]> => {
    try {
      const packs = await getManagedPacks();
      const views = packs.map(({ name, status }) => toPackView({ ...status, name }));
      if (mountedRef.current) setOfflinePacks(views);
      return views;
    } catch (error) {
      console.error('Error fetching offline packs:', error);
      return [];
    }
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async () => {
    if (pollingRef.current || !mountedRef.current) return;

    pollingRef.current = true;
    const packs = await readPacks();
    pollingRef.current = false;

    if (!mountedRef.current) return;

    if (shouldKeepPolling(packs, downloadActiveRef.current)) {
      pollRef.current = setTimeout(() => {
        void pollStatus();
      }, 1000);
    } else {
      pollRef.current = null;
    }
  }, [readPacks]);

  const startPolling = useCallback(() => {
    if (!mountedRef.current || pollRef.current) return;
    void pollStatus();
  }, [pollStatus]);

  const bootstrapPacks = useCallback(async () => {
    try {
      const packs = await getManagedPacks();
      const views = packs.map(({ name, status }) => toPackView({ ...status, name }));
      if (mountedRef.current) setOfflinePacks(views);
      const paused = packs.filter(({ status }) => status.state === 'inactive' && status.percentage < 100);
      if (paused.length) {
        await verifyManagedStyle();
        if (!mountedRef.current) return;
        for (const { pack } of paused) await pack.resume();
      }
      if (shouldKeepPolling(views, false)) startPolling();
    } catch (error) {
      console.error('Error fetching offline packs:', error);
    }
  }, [startPolling]);

  const handleProgress = useCallback(
    (status: any) => {
      if (!mountedRef.current) return;

      setOfflinePacks((current) => applyProgress(current, status));

      if (status.state === 'complete') {
        setDownloading(false);
        // getPacks carries the expiry and the final size.
        void readPacks();
      } else if (status.state !== 'invalid') {
        setDownloading(true);
      }
    },
    [readPacks, setDownloading]
  );

  useEffect(() => {
    navigation.setOptions({
      title: i18n.t('plots.mapDownload'),
      headerLeft: () => (
        <HeaderBackButton
          onPress={() =>
            selectingMap ? setSelectingMap(false) : navigation.goBack()
          }
        />
      ),
    });
  }, [selectingMap]);

  useEffect(() => {
    mountedRef.current = true;
    const listenedPacks = listenedPacksRef.current;
    void bootstrapPacks();
    if (offlineDownloadsEnabled) askForLocationPermission();
    return () => {
      mountedRef.current = false;
      stopPolling();
      listenedPacks.forEach(id => OfflineManager.removeListener(id));
      listenedPacks.clear();
    };
  }, [bootstrapPacks, stopPolling]);

  useEffect(() => {
    const unsubscribe = (navigation as any).addListener(
      'beforeRemove',
      (event: any) => {
        if (!downloadActiveRef.current) return;

        event.preventDefault();
        Alert.alert(
          i18n.t('plots.offlineMapsScreen.downloadInProgressTitle'),
          i18n.t('plots.offlineMapsScreen.downloadInProgressMessage'),
          [
            {
              text: i18n.t('plots.offlineMapsScreen.stay'),
              style: 'cancel',
            },
            {
              text: i18n.t('plots.offlineMapsScreen.leave'),
              style: 'destructive',
              onPress: () => {
                setDownloading(false);
                navigation.dispatch(event.data.action);
              },
            },
          ]
        );
      }
    );

    return unsubscribe;
  }, [navigation, setDownloading]);

  const askForLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          i18n.t('plots.offlineMapsScreen.locationPermissionDeniedAlert'),
          i18n.t('plots.offlineMapsScreen.locationPermissionDeniedAlertMessage')
        );
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      if (mountedRef.current) setLocation(currentLocation);
    } catch {
      // The map no longer depends on this call: without a fix it opens on the
      // default region and the user can still pick the area to download. Fall
      // back to the last known position so the camera still starts nearby.
      const lastKnown = await Location.getLastKnownPositionAsync().catch(
        () => null
      );
      if (mountedRef.current && lastKnown) setLocation(lastKnown);
    }
  };

  // The event carries the visible bounds and the zoom level, so the screen does
  // not need an extra native round trip to know which area is visible.
  const onDownloadArea = async () => {
    if (!offlineDownloadsEnabled || !isConnected) return;
    if (!packName) {
      setHasInputError(true);
      return;
    }

    if (!boundsReady(bounds)) {
      Alert.alert(
        i18n.t('plots.offlineMapsScreen.noAreaSelected'),
        i18n.t('plots.offlineMapsScreen.noAreaSelectedMessage')
      );
      return;
    }

    if (offlinePacks.some(pack => pack.name === packName)) {
      setHasInputError(true);
      return;
    }

    const metadata = { name: packName, style: mapStyle };

    setDownloadConfirm(false);
    setDownloading(true);
    startPolling();

    try {
      await verifyManagedStyle();
      if (!mountedRef.current) return;
      const pack = await OfflineManager.createPack(
        {
          mapStyle,
          bounds: [
            bounds[0][0], bounds[0][1], bounds[1][0], bounds[1][1],
          ],
          minZoom: 14,
          maxZoom: 20,
          metadata,
        },
        (_pack, status) => {
          handleProgress({ ...status, name: packName });
        },
        (_pack, error) => {
          if (!mountedRef.current) return;
          console.error('Error downloading offline pack:', error);
          setDownloading(false);
          void readPacks();
          Alert.alert(
            i18n.t('plots.offlineMapsScreen.errorDownloadingTitle'),
            i18n.t('plots.offlineMapsScreen.errorDownloading')
          );
        }
      );

      if (mountedRef.current) {
        listenedPacksRef.current.add(pack.id);
        setSelectingMap(false);
      } else {
        OfflineManager.removeListener(pack.id);
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setDownloading(false);
      console.error('Error starting offline pack download:', error);
      Alert.alert(
        i18n.t('plots.offlineMapsScreen.errorDownloadingTitle'),
        i18n.t('plots.offlineMapsScreen.errorDownloading')
      );
    }
  };

  const deleteOfflinePack = async (packName: string) => {
    try {
      const match = (await getManagedPacks()).find(({ name }) => name === packName);
      if (match) await OfflineManager.deletePack(match.pack.id);
      await readPacks();
    } catch (error) {
      console.error('Error deleting offline pack:', error);
      Alert.alert(
        i18n.t('plots.offlineMapsScreen.errorTitle'),
        i18n.t('plots.offlineMapsScreen.errorDeleting')
      );
    }
  };

  const deletePack = async (packName: string) => {
    Alert.alert(
      i18n.t('plots.offlineMapsScreen.delete'),
      i18n.t('plots.offlineMapsScreen.deleteAlert'),
      [
        {
          text: i18n.t('plots.offlineMapsScreen.cancel'),
          style: 'cancel',
        },
        {
          text: i18n.t('plots.offlineMapsScreen.delete'),
          onPress: () => deleteOfflinePack(packName),
        },
      ]
    );
  };

  const focusOnCurrentLocation = () => {
    if (location && cameraRef.current) {
      cameraRef.current.easeTo({
        center: [location.coords.longitude, location.coords.latitude],
        zoom: 16,
        duration: 500,
      });
    }
  };

  if (!offlineDownloadsEnabled) {
    return (
      <View className="p-5">
        <Text>{i18n.t('plots.offlineMapsScreen.managedSourceRequired')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView className="h-full bg-White" behavior="padding">
      <AppModal
        visible={downloadConfirm}
        onClose={() => setDownloadConfirm(false)}
        style={{
          height: 200,
          justifyContent: 'space-between',
        }}
      >
        <View>
          <View className="flex flex-row justify-between items-center mb-2">
            <Text className="text-[18px] font-medium">
              {i18n.t('plots.mapTitle')}
            </Text>
            <Pressable onPress={() => setDownloadConfirm(false)} className="">
              <X size={20} color={Colors.black} />
            </Pressable>
          </View>

          <Input
            value={packName}
            onChangeText={(text: string) => {
              setHasInputError(false);
              setPackName(text);
            }}
            placeholder={i18n.t('input.type')}
            error={hasInputError}
          />
        </View>

        <View className="flex flex-row justify-between items-center">
          <Pressable
            onPress={() => setDownloadConfirm(false)}
            className="bg-Green w-[48%] px-5 py-3 rounded-md flex flex-col items-center justify-center"
          >
            <Text className="text-White font-semibold text-[16px]">
              {i18n.t('plots.offlineMapsScreen.cancel')}
            </Text>
          </Pressable>
          <Pressable
            onPress={onDownloadArea}
            className="bg-Orange w-[48%] px-5 py-3 rounded-md flex flex-col items-center justify-center"
          >
            <Text className="text-White font-semibold text-[16px]">
              {i18n.t('plots.offlineMapsScreen.confirm')}
            </Text>
          </Pressable>
        </View>
      </AppModal>
      {selectingMap ? (
        <View className="flex-1 h-full">
          <View className="flex flex-row justify-center items-center p-5 w-full bg-White">
            <Text className="text-[20px]">
              {i18n.t('plots.offlineMapsScreen.downloadThisMap')}
            </Text>
          </View>
          <View className="flex-1">
            <Map
              className="border-[5px] border-blue-500"
              style={{ flex: 1 }}
              onRegionDidChange={({ nativeEvent: { bounds: [west, south, east, north], zoom } }) => {
                setBounds(west < east && south < north ? [[west, south], [east, north]] : null);
                setEstimatedSize(estimatePackSize(zoom));
              }}
              mapStyle={mapStyle}
              onDidFinishLoadingMap={() => focusOnCurrentLocation()}
            >
              {location && (
                <Camera
                  minZoom={10}
                  initialViewState={{ zoom: 14, center: [
                    location.coords.longitude,
                    location.coords.latitude,
                  ] }}
                  ref={cameraRef}
                />
              )}
              {location && (
                <ViewAnnotation
                  lngLat={[
                    location.coords.longitude,
                    location.coords.latitude,
                  ]}
                  id="current-location"
                >
                  <View className="flex relative flex-row justify-center items-center w-5 h-5 bg-white rounded-full">
                    <View className="w-4 h-4 bg-blue-500 rounded-full" />
                  </View>
                </ViewAnnotation>
              )}
            </Map>
            {location && (
              <Pressable
                className="flex absolute right-5 bottom-5 flex-row justify-center items-center w-16 h-16 rounded-full border-2 border-blue-500 bg-White"
                onPress={focusOnCurrentLocation}
                style={style.shadowMedium}
              >
                <Navigation color="#3b82f6" size={30} />
              </Pressable>
            )}
          </View>
          <Text className="px-5 my-3 bg-White">
            {i18n.t('plots.offlineMapsScreen.sizeWarning', {
              size: estimatedSize,
            })}
          </Text>
          <View
            className="flex flex-row justify-between items-center px-5 pt-2 bg-White"
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
          >
            <Pressable
              onPress={() => setSelectingMap(false)}
              className="w-[48%] px-5 py-3 rounded-md bg-Green flex flex-row items-center justify-center"
            >
              <Text className="text-White font-semibold text-[16px]">
                {i18n.t('plots.offlineMapsScreen.cancel')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setPackName('');
                setDownloadConfirm(true);
              }}
              className="flex flex-row items-center justify-center w-[48%] px-5 py-3 rounded-md bg-Orange"
            >
              <Download
                color={Colors.white}
                style={{ marginRight: 8 }}
                size={20}
              />
              <Text className="text-White font-semibold text-[16px]">
                {i18n.t('plots.offlineMapsScreen.download')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="m-5">
          <Pressable
            onPress={() => (isConnected ? setSelectingMap(true) : null)}
            className={cn(
              isConnected ? 'bg-Orange' : 'bg-LightOrange',
              'flex flex-row justify-center items-center px-2 h-12 rounded-md'
            )}
            disabled={!isConnected}
          >
            <Download
              color={Colors.white}
              style={{ marginRight: 8 }}
              size={20}
            />
            <Text className="font-semibold text-[16px] text-White">
              {i18n.t('plots.offlineMapsScreen.selectYourOwnMap')}
            </Text>
          </Pressable>
          {offlinePacks.length > 0 ? (
            <ScrollView className="mt-5">
              <Text className="text-[18px] font-medium mb-2">
                {i18n.t('plots.offlineMapsScreen.downloadedMaps')}
              </Text>
              {offlinePacks.map((pack, index) => (
                  <View
                    key={index}
                    className="flex flex-row justify-between items-center mt-4"
                  >
                    <View className="flex flex-row justify-center items-center">
                      {pack?.state === 'complete' &&
                      pack?.percentage === 100 ? (
                        <View className="flex flex-row items-center justify-center w-[24] h-[24] p-[2px] bg-blue-500 rounded-full">
                          <Check color={Colors.white} size={16} />
                        </View>
                      ) : (
                        <View className="w-[24] h-[24] p-[2px] bg-Orange rounded-full flex items-center justify-center">
                          <Text className="text-White text-[8px]">
                            {Math.round(pack?.percentage)}%
                          </Text>
                        </View>
                      )}
                      <View className="ml-2">
                        <Text>{pack?.name}</Text>
                        <View className="flex flex-row items-center">
                          <Text>
                            {(pack?.completedResourceSize / 1048576).toFixed(1)}{' '}
                            MB
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Pressable
                      onPress={() => deletePack(pack.name)}
                      className="flex-row"
                    >
                      <Trash color={Colors.black} size={20} />
                    </Pressable>
                  </View>
              ))}
            </ScrollView>
          ) : (
            <View className="mt-5">
              <Text className="text-[18px] font-medium">
                {i18n.t('plots.offlineMapsScreen.downloadedMaps')}
              </Text>
              <Text>{i18n.t('plots.offlineMapsScreen.noMapsDownloaded')}</Text>
            </View>
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const style = StyleSheet.create({
  shadowMedium: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.22,
    shadowRadius: 2.22,
    elevation: 2,
  },
});
