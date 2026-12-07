import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { Map } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import MapView from '@/components/plots/MapView';

jest.mock('@maplibre/maplibre-react-native', () => ({
  Map: ({ children }) => children,
  Camera: () => null,
  GeoJSONSource: ({ children }) => children,
  Layer: () => null,
}));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));
jest.mock('expo-router', () => ({
  useNavigation: () => ({ setOptions: jest.fn(), removeListener: jest.fn() }),
  useSegments: () => [],
}));
jest.mock('@/context/AuthContext', () => ({
  AuthContext: require('react').createContext({ guestAccess: true }),
}));
jest.mock('@/state/state', () => ({ useSelectedFarmerState: () => ({}) }));
jest.mock('@/realm/useRealm', () => ({}));
jest.mock('@/components/common/Card', () => () => null);
jest.mock('@/locales/i18n', () => ({ t: (key) => key }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

test('starts loading the basemap without GPS and reports a style load failure', async () => {
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
  let tree;
  await act(async () => {
    tree = renderer.create(<MapView viewType="map" setViewType={jest.fn()} />);
  });
  const map = tree.root.findByType(Map);
  expect(map.props.mapStyle).toMatch(/openfreemap/);
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();

  const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);
  await act(async () => map.props.onDidFailLoadingMap());
  expect(labels()).toContain('plots.mapLoadFailed');
  expect(labels()).not.toContain('plots.mapLoading');
  await act(async () => map.props.onDidFinishLoadingMap());
  expect(labels()).not.toContain('plots.mapLoadFailed');
  await act(async () => tree.unmount());
});
