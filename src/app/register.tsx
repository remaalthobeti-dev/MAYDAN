
import { router } from 'expo-router';
import { useState } from 'react';
import { supabase } from '../lib/supabase';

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


const roles = [
  { id: 'operations', title: 'التشغيل', description: 'متابعة وإدارة العمليات الميدانية' },
  { id: 'management', title: 'الإدارة', description: 'الإدارة والإشراف على النظام' },
  { id: 'field_worker', title: 'الفريق الميداني', description: 'تنفيذ المهام والجولات الميدانية' }, ];


export default function RegisterScreen() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(false); 

  
const handleRegister = async () => {
  if (!name || !phone || !email || !password || !confirmPassword || !role) {
    Alert.alert('بيانات ناقصة', 'يرجى تعبئة جميع الحقول واختيار نوع الحساب');
    return;
  }

  if (!/^[0-9+]{9,15}$/.test(phone.replace(/\s/g, ''))) {
    Alert.alert('رقم الجوال غير صحيح', 'يرجى إدخال رقم جوال صحيح');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    Alert.alert('البريد الإلكتروني غير صحيح', 'تحققي من البريد الإلكتروني');
    return;
  }

  if (password.length < 8) {
    Alert.alert('كلمة المرور ضعيفة', 'يجب أن تكون 8 أحرف على الأقل');
    return;
  }

  if (password !== confirmPassword) {
    Alert.alert('كلمتا المرور غير متطابقتين', 'تأكدي من كلمة المرور');
    return;
  }

  try {
    setLoading(true);

    const { error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: {
          full_name: name.trim(),
          phone: phone.trim(),
          requested_role: role,
        },
      },
    });

    if (error) {
      Alert.alert('تعذر إنشاء الحساب', error.message);
      return;
    }

    Alert.alert(
      'تم إرسال الطلب',
      'تم إنشاء طلبك بنجاح. حسابك بانتظار موافقة الإدارة قبل تفعيل الصلاحيات.',
      [
        {
          text: 'حسنًا',
          onPress: () => router.replace('/login'),
        },
      ]
    );
  } catch {
    Alert.alert('حدث خطأ', 'تعذر الاتصال بالخادم. حاولي مرة أخرى.');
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
            <Text style={styles.backText}>← العودة</Text>
          </Pressable>

          <View style={styles.logo}>
            <Text style={styles.logoText}>مَيدان</Text>
            <Text style={styles.english}>M A Y D A N</Text>
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>إنشاء حساب جديد</Text>
            <Text style={styles.subtitle}>
              انضمي إلى فريق ميدان وابدئي رحلتك
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>الاسم الكامل</Text>
            <TextInput
              style={styles.input}
              placeholder="أدخلي الاسم الكامل"
              placeholderTextColor="#9AA9A2"
              value={name}
              onChangeText={setName}
              textAlign="right"
            />

            <Text style={styles.label}>رقم الجوال</Text>
            <TextInput
              style={styles.input}
              placeholder="05xxxxxxxx"
              placeholderTextColor="#9AA9A2"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              textAlign="right"
            />

            <Text style={styles.label}>البريد الإلكتروني</Text>
            <TextInput
              style={styles.input}
              placeholder="example@email.com"
              placeholderTextColor="#9AA9A2"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              textAlign="right"
            />

            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput
              style={styles.input}
              placeholder="8 أحرف على الأقل"
              placeholderTextColor="#9AA9A2"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textAlign="right"
            />

            <Text style={styles.label}>تأكيد كلمة المرور</Text>
            <TextInput
              style={styles.input}
              placeholder="أعيدي إدخال كلمة المرور"
              placeholderTextColor="#9AA9A2"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              textAlign="right"
            />

            <Text style={styles.sectionTitle}>نوع الحساب</Text>
            <Text style={styles.roleHint}>
              اختاري نوع الحساب الذي ترغبين بطلبه
            </Text>

            {roles.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setRole(item.id)}
                style={[
                  styles.roleCard,
                  role === item.id && styles.roleCardSelected,
                ]}
              >
                <View style={styles.roleTextContainer}>
                  <Text style={styles.roleTitle}>{item.title}</Text>
                  <Text style={styles.roleDescription}>
                    {item.description}
                  </Text>
                </View>

                <View style={styles.radio}>
                  {role === item.id && <View style={styles.radioSelected} />}
                </View>
              </Pressable>
            ))}

            <View style={styles.notice}>
              <Text style={styles.noticeText}>
                تنبيه: إنشاء الحساب لا يمنح صلاحيات الدخول مباشرة.
                يجب اعتماد الطلب من الإدارة أولًا.
              </Text>
            </View>

            <Pressable
  style={[
    styles.registerButton,
    loading && { opacity: 0.6 },
  ]}
  onPress={handleRegister}
  disabled={loading}
>
  <Text style={styles.registerButtonText}>
    {loading ? 'جارٍ إرسال الطلب...' : 'إرسال طلب إنشاء الحساب'}
  </Text>
</Pressable>

            <Pressable
              onPress={() => router.replace('/login')}
              style={styles.loginLink}
            >
              <Text style={styles.loginText}>
                لديك حساب بالفعل؟ <Text style={styles.gold}>تسجيل الدخول</Text>
              </Text>
            </Pressable>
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
    paddingHorizontal: 25,
    paddingVertical: 18,
    paddingBottom: 35,
  },
  back: {
    alignSelf: 'flex-start',
    paddingVertical: 12,
  },
  backText: {
    color: '#D5B979',
    fontSize: 16,
  },
  logo: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 30,
  },
  logoText: {
    color: '#F3F0E7',
    fontSize: 36,
    fontWeight: 'bold',
  },
  english: {
    color: '#D5B979',
    fontSize: 12,
    letterSpacing: 5,
    marginTop: 6,
  },
  heading: {
    alignItems: 'flex-end',
    marginBottom: 25,
  },
  title: {
    color: '#F3F0E7',
    fontSize: 27,
    fontWeight: 'bold',
  },
  subtitle: {
    color: '#C5D1CB',
    fontSize: 14,
    marginTop: 8,
  },
  form: {
    gap: 12,
  },
  label: {
    color: '#F3F0E7',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
    marginTop: 5,
  },
  input: {
    backgroundColor: '#F3F0E7',
    borderRadius: 13,
    height: 56,
    paddingHorizontal: 16,
    color: '#103D35',
    fontSize: 15,
  },
  sectionTitle: {
    color: '#F3F0E7',
    fontSize: 21,
    fontWeight: 'bold',
    textAlign: 'right',
    marginTop: 22,
  },
  roleHint: {
    color: '#C5D1CB',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 5,
  },
  roleCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 13,
    padding: 16,
    gap: 12,
  },
  roleCardSelected: {
    borderColor: '#D5B979',
    borderWidth: 2,
    backgroundColor: '#205448',
  },
  roleTextContainer: {
    flex: 1,
    alignItems: 'flex-end',
  },
  roleTitle: {
    color: '#F3F0E7',
    fontSize: 16,
    fontWeight: 'bold',
  },
  roleDescription: {
    color: '#C5D1CB',
    fontSize: 12,
    marginTop: 5,
    textAlign: 'right',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#D5B979',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#D5B979',
  },
  notice: {
    backgroundColor: '#254E43',
    borderRadius: 12,
    padding: 15,
    marginTop: 8,
  },
  noticeText: {
    color: '#E8D7A9',
    fontSize: 13,
    lineHeight: 23,
    textAlign: 'right',
  },
  registerButton: {
    backgroundColor: '#D5B979',
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 12,
  },
  registerButtonText: {
    color: '#103D35',
    fontSize: 16,
    fontWeight: 'bold',
  },
  loginLink: {
    alignItems: 'center',
    paddingVertical: 15,
  },
  loginText: {
    color: '#C5D1CB',
    fontSize: 14,
  },
  gold: {
    color: '#D5B979',
    fontWeight: 'bold',
  },
  footer: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 30,
  },
});
