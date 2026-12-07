import { Keyboard, KeyboardAvoidingView, Pressable, Text, View, Linking, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { useState, useContext } from 'react';
import { router } from 'expo-router';
import i18n from '@/locales/i18n';
import { Input, InputPassword } from '@/components/common/Input';
import { AuthContext } from '@/context/AuthContext';
import Colors from '@/constants/Colors';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const { logIn, instance, logInGuest } = useContext(AuthContext);

  const openPage = async (path: string) => {
    const url = instance + path;
    if (await Linking.canOpenURL(url)) await Linking.openURL(url);
  };

  const handleLogIn = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setLoginError(null);
    Keyboard.dismiss();
    try {
      const result = await logIn(username, password);
      if (result.success) router.replace('/(app)/');
      else setLoginError(i18n.t(result.errorStatus === 'AUTH_ERROR' ? 'login.authError' : 'login.genericError'));
    } catch {
      setLoginError(i18n.t('login.genericError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogInGuest = async () => {
    setIsLoading(true);
    setLoginError(null);
    Keyboard.dismiss();
    try {
      await logInGuest();
      router.replace('/(app)/');
      router.push('/(app)/(farmers)/info/0');
    } catch (error) {
      console.error('Error logging in as guest:', error);
      setLoginError(i18n.t('login.genericError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-Background">
      <SafeAreaView className="px-5 pt-4 flex-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={i18n.t('back')}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
          className="flex flex-row items-center mb-4"
        >
          <ChevronLeft color={Colors.orange} />
          <Text className="font-medium text-Orange text-[18px]">{i18n.t('back')}</Text>
        </Pressable>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
            <Text className="text-[24px] font-semibold">{i18n.t('login.welcomeBack')}</Text>
            <Text className="text-[20px]">{i18n.t('login.welcomeBackSubtitle')}</Text>
            <View className="mt-5">
              <Text>{i18n.t('login.username')}</Text>
              <Input
                placeholder={i18n.t('login.usernamePlaceholder')}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="username"
                returnKeyType="next"
              />
            </View>
            <View className="mt-3">
              <Text>{i18n.t('login.password')}</Text>
              <InputPassword
                placeholder={i18n.t('login.passwordPlaceholder')}
                value={password}
                onChangeText={setPassword}
                isPasswordVisible={isPasswordVisible}
                setIsPasswordVisible={setIsPasswordVisible}
                returnKeyType="go"
                onSubmitEditing={handleLogIn}
              />
            </View>
            <Pressable onPress={() => openPage('/vi/reset-password')} className="self-start mt-3">
              <Text className="underline text-Green">{i18n.t('login.forgotPassword')}</Text>
            </Pressable>
            {loginError && <Text className="text-red-500 my-3">{loginError}</Text>}
            <View className="flex flex-row justify-between items-center">
              <Pressable onPress={() => openPage('/vi/s/privacy')} className="self-end">
                <Text className="underline text-Green">{i18n.t('privacyPolicy')}</Text>
              </Pressable>
              <View className="flex-row items-center">
                <Pressable onPress={handleLogInGuest} className="px-5 py-3 mr-2 rounded-md bg-Green" disabled={isLoading}>
                  {isLoading ? <ActivityIndicator color="#fff" /> : (
                    <Text className="text-White font-semibold text-[16px]">{i18n.t('login.guest')}</Text>
                  )}
                </Pressable>
                <Pressable onPress={handleLogIn} className="px-5 py-3 rounded-md bg-Orange" disabled={isLoading}>
                  {isLoading ? <ActivityIndicator color="#fff" /> : (
                    <Text className="text-White font-semibold text-[16px]">{i18n.t('login.login')}</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
