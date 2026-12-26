
import { router } from 'expo-router';
import { useState } from 'react';
import {
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      Alert.alert('بيانات ناقصة', 'أدخلي البريد الإلكتروني وكلمة المرور');
      return;
    }

    try {
      setLoading(true);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error || !data.user) {
  Alert.alert(
    'تفاصيل خطأ تسجيل الدخول',
    error?.message || 'لم يتم العثور على بيانات المستخدم.'
  );
  return;
}

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('app_role, approval_status')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileError || !profile) {
        await supabase.auth.signOut();
        Alert.alert(
          'تعذر التحقق من الحساب',
          'لم نتمكن من قراءة صلاحيات حسابك. حاول مرة أخرى أو تواصل مع الإدارة.'
        );
        return;
      }

      if (profile.approval_status !== 'approved') {
        await supabase.auth.signOut();
        Alert.alert(
          'الحساب بانتظار الموافقة',
          'تم إنشاء حسابك، لكنه لن يتمكن من الدخول حتى تعتمد الإدارة طلبك.'
        );
        return;
      }

      if (
        !['management', 'operations', 'field_worker'].includes(
          profile.app_role
        )
      ) {
        await supabase.auth.signOut();
        Alert.alert(
          'تعذر تحديد صلاحية الحساب',
          'يرجى التواصل مع إدارة ميدان للتحقق من حسابك.'
        );
        return;
      }

      const destination =
        profile.app_role === 'field_worker'
          ? '/field-worker'
          : '/dashboard';

      Alert.alert('مرحبًا بك في ميدان', 'تم تسجيل الدخول بنجاح.', [
        {
          text: 'متابعة',
          onPress: () => router.replace(destination),
        },
      ]);
    } catch {
      try {
        await supabase.auth.signOut();
      } catch {
        // Keep the original connection error visible to the user.
      }

      Alert.alert(
        'حدث خطأ',
        'تعذر الاتصال بالخادم. تحققي من الإنترنت وحاولي مرة أخرى.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable onPress={() => router.back()} style={styles.back}>
            <Text style={styles.backText}>العودة ←</Text>
          </Pressable>

          <View style={styles.logo}>
            <Text style={styles.logoText}>مَيدان</Text>
            <Text style={styles.english}>M A Y D A N</Text>
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>مرحبًا بعودتك</Text>
            <Text style={styles.subtitle}>سجّل الدخول للوصول إلى حسابك</Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>البريد الإلكتروني</Text>
            <TextInput
              style={styles.input}
              placeholder="example@email.com"
              placeholderTextColor="#9AA9A2"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textAlign="right"
              editable={!loading}
            />

            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput
              style={styles.input}
              placeholder="أدخلي كلمة المرور"
              placeholderTextColor="#9AA9A2"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textAlign="right"
              editable={!loading}
            />

            <Pressable
              style={[styles.loginButton, loading && styles.loginButtonDisabled]}
              onPress={handleLogin}
              disabled={loading}
            >
              <Text style={styles.loginButtonText}>
                {loading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
              </Text>
            </Pressable>

            <View style={styles.registerRow}>
              <Text style={styles.registerText}>ليس لديك حساب؟ </Text>
              <Pressable
                onPress={() => router.push('/register')}
                disabled={loading}
              >
                <Text style={styles.registerLink}>إنشاء حساب جديد</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.footer}>
            ميدان • كفاءة في الميدان، تميز في الإنجاز
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 27,
    paddingVertical: 20,
  },
  back: {
    alignSelf: 'flex-start',
    paddingVertical: 12,
  },
  backText: {
    color: '#D5B979',
    fontSize: 15,
  },
  logo: {
    alignItems: 'center',
    marginTop: 45,
    marginBottom: 55,
  },
  logoText: {
    color: '#F3F0E7',
    fontSize: 39,
    fontWeight: 'bold',
  },
  english: {
    color: '#D5B979',
    fontSize: 12,
    letterSpacing: 5,
    marginTop: 7,
  },
  heading: {
    alignItems: 'flex-end',
    marginBottom: 35,
  },
  title: {
    color: '#F3F0E7',
    fontSize: 27,
    fontWeight: 'bold',
  },
  subtitle: {
    color: '#C5D1CB',
    fontSize: 15,
    marginTop: 10,
  },
  form: {
    gap: 13,
  },
  label: {
    color: '#F3F0E7',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
    marginTop: 8,
  },
  input: {
    backgroundColor: '#F3F0E7',
    borderRadius: 13,
    height: 57,
    paddingHorizontal: 17,
    color: '#103D35',
    fontSize: 15,
  },
  loginButton: {
    backgroundColor: '#D5B979',
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 22,
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  loginButtonText: {
    color: '#103D35',
    fontSize: 17,
    fontWeight: 'bold',
  },
  registerRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'center',
    marginTop: 25,
  },
  registerText: {
    color: '#C5D1CB',
    fontSize: 14,
  },
  registerLink: {
    color: '#D5B979',
    fontSize: 14,
    fontWeight: 'bold',
  },
  footer: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 55,
    marginBottom: 15,
  },
});
