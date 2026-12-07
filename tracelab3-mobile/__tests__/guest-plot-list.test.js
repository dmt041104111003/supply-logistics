import React from 'react';
import { FlatList, ScrollView, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import FarmerInformationGuest from '@/components/farmers/info/FarmerInformationGuest';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/context/AuthContext', () => ({
  AuthContext: require('react').createContext({ guestAccess: true }),
}));
jest.mock('@/locales/i18n', () => ({ t: (key) => key }));
jest.mock('@/state/state', () => ({ useSelectedFarmerState: () => ({}) }));
jest.mock('@/realm/useRealm', () => ({}));
jest.mock('@/components/common/Card', () => () => null);
jest.mock('@/components/plots/MapView', () => () => null);
jest.mock('@/utils/share', () => ({}));
jest.mock('react-native-fs', () => ({}));
jest.mock('@react-native-clipboard/clipboard', () => ({}));

global.IS_REACT_ACT_ENVIRONMENT = true;

test('renders guest actions inside the virtualized plot list without an outer ScrollView', async () => {
  let tree;
  await act(async () => {
    tree = renderer.create(<FarmerInformationGuest />);
  });
  const list = tree.root.findByType(FlatList);
  let parent = list.parent;
  while (parent) {
    expect(parent.type).not.toBe(ScrollView);
    parent = parent.parent;
  }
  const labels = list.findAllByType(Text).map((node) => node.props.children);
  expect(labels).toContain('farmers.info.addNewPlot');
  expect(labels).toContain('farmers.info.farmerInfo');
  await act(async () => tree.unmount());
});
