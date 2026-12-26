import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Action, Busy, Card, Page, Txt, s } from '../components/FieldWorkerUI';
import { supabase } from '../lib/supabase';

export default function FieldWorkerAccount() {
  const [profile, setProfile] = useState<{ full_name: string; phone: string; email: string } | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) { router.replace('/login'); return; }
      const { data, error } = await supabase.from('profiles').select('full_name,phone').eq('id', user.user.id).maybeSingle();
      if (error) Alert.alert('تعذر تحميل الحساب', error.message);
      if (data) setProfile({ full_name: data.full_name, phone: data.phone, email: user.user.email ?? '' });
      setBusy(false);
    };
    void load();
  }, []);

  const logout = () => Alert.alert('تسجيل الخروج', 'هل تريد تسجيل الخروج من ميدان؟', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'تسجيل الخروج', style: 'destructive', onPress: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) Alert.alert('تعذر تسجيل الخروج', error.message);
      else router.replace('/login');
    }},
  ]);

  if (busy) return <Page title="حسابي"><Busy /></Page>;

  return (
    <Page title="حسابي">
      <ScrollView contentContainerStyle={{ paddingBottom: 25 }}>
        <Card>
          <Txt style={s.gold}>البيانات الشخصية</Txt>
          <Txt style={s.label}>الاسم</Txt>
          <Txt>{profile?.full_name || 'غير مسجل'}</Txt>
          <Txt style={s.label}>رقم الجوال</Txt>
          <Txt>{profile?.phone || 'غير مسجل'}</Txt>
          <Txt style={s.label}>البريد الإلكتروني</Txt>
          <Txt>{profile?.email || 'غير مسجل'}</Txt>
          <Txt style={s.muted}>لتعديل بياناتك، تواصلي مع الإدارة في النسخة الحالية.</Txt>
        </Card>
        <Card>
          <Txt style={s.gold}>الصلاحيات والخصوصية</Txt>
          <Txt style={s.muted}>يُسجّل موقعك أثناء المناوبة المفتوحة فقط وفق أذونات الموقع في جهازك. قد يتوقف التحديث عند إغلاق التطبيق في النسخة الحالية.</Txt>
        </Card>
        <Action title="تسجيل الخروج" onPress={logout} />
      </ScrollView>
    </Page>
  );
}
