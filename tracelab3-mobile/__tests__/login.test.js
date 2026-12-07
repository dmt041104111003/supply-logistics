import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import Login from '../app/login';
import { AuthContext } from '@/context/AuthContext';
import { router } from 'expo-router';

jest.mock('@/components/common/Input', () => ({ Input: () => null, InputPassword: () => null }));
jest.mock('@/locales/i18n', () => ({ t: (key) => key }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock('@/context/AuthContext', () => ({ AuthContext: require('react').createContext({}) }));

global.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => jest.clearAllMocks());

function button(root, caption) {
  let node = root.findAllByType(Text).find((text) => text.props.children === caption);
  while (node && typeof node.props?.onPress !== 'function') node = node.parent;
  return node;
}

async function renderLogin(overrides = {}) {
  let tree;
  const logIn = jest.fn(async () => ({ success: true }));
  await act(async () => {
    tree = renderer.create(
      <AuthContext.Provider value={{ instance: 'https://default.example', logIn, ...overrides }}>
        <Login />
      </AuthContext.Provider>
    );
  });
  return { tree, logIn };
}

test('does not show server selection and submits through the session provider', async () => {
  const { tree, logIn } = await renderLogin();
  const captions = tree.root.findAllByType(Text).map((node) => node.props.children);
  expect(captions).not.toContain('server.label');
  expect(captions).not.toContain('https://default.example');
  await act(async () => button(tree.root, 'login.login').props.onPress());
  expect(logIn).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith('/(app)/');
  await act(async () => tree.unmount());
});

test('does not navigate when guest initialization fails', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { tree } = await renderLogin({ logInGuest: async () => { throw new Error('offline'); } });
  try {
    await act(async () => button(tree.root, 'login.guest').props.onPress());
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === 'login.genericError')).toBe(true);
  } finally {
    await act(async () => tree.unmount());
    log.mockRestore();
  }
});
