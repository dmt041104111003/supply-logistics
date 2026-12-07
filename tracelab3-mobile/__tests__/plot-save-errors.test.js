import React from 'react';
import { Alert } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { router } from 'expo-router';
import Card from '@/components/common/Card';
import { AuthContext } from '@/context/AuthContext';
import AddPlot from '../app/(app)/(farmers)/view/add-plot';

const mockSetFarmer = jest.fn();
jest.mock('expo-router', () => ({ router: { back: jest.fn(), replace: jest.fn() } }));
jest.mock('@/components/common/Card', () => () => null);
jest.mock('@/context/AuthContext', () => ({
  AuthContext: require('react').createContext({}),
}));
jest.mock('@/state/state', () => ({
  useSelectedFarmerState: () => ({
    selectedFarmer: { id: 12, plots: [] },
    setSelectedFarmer: mockSetFarmer,
  }),
}));
jest.mock('@/realm/useRealm', () => ({}));
jest.mock('react-native-keyboard-aware-scroll-view', () => ({
  KeyboardAwareScrollView: ({ children }) => children,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

test.each(['rejected', 'network'])('keeps the form open when a save fails (%s)', async (failure) => {
  jest.clearAllMocks();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const makeRequest = jest.fn(async () => {
    if (failure === 'network') throw new Error('offline');
    return { data: { status: 'ERROR' } };
  });
  const productTypes = [{ companyId: 2, productTypes: [{ id: 1, name: 'Cà phê' }] }];
  const newPlot = {
    size: '1 ha',
    featureInfo: { geometry: { coordinates: [[[106, 10], [107, 10], [107, 11], [106, 10]]] } },
  };
  let tree;
  try {
    await act(async () => {
      tree = renderer.create(
        <AuthContext.Provider value={{ newPlot, isConnected: true, selectedCompany: 2, productTypes, makeRequest }}>
          <AddPlot />
        </AuthContext.Provider>
      );
    });
    await act(async () => tree.root.findByType(Card).props.items[0].setValue('Thửa thử'));
    const action = tree.root.findAll((node) =>
      node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function'
    )[0];
    await act(async () => action.props.onPress());
    expect(makeRequest).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      'Không lưu được thửa đất', expect.any(String), [{ text: 'Đồng ý' }]
    );
    expect(mockSetFarmer).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  } finally {
    if (tree) await act(async () => tree.unmount());
    alert.mockRestore();
    log.mockRestore();
  }
});
