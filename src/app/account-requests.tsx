import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type AppRole = 'management' | 'operations' | 'field_worker';

type AccountRequest = {
  id: string;
  full_name: string;
  phone: string;
  requested_role: AppRole;
  created_at: string;
};

const roleOptions: { value: AppRole; label: string; description: string }[] = [
  { value: 'field_worker', label: 'الفريق الميداني', description: 'تنفيذ الجولات والمهام الميدانية' },
  { value: 'operations', label: 'التشغيل', description: 'متابعة وإدارة العمليات' },
  { value: 'management', label: 'الإدارة', description: 'إدارة النظام والصلاحيات' },
];

const roleLabel = (role: string) =>
  roleOptions.find((item) => item.value === role)?.label ?? 'غير محدد';

export default function AccountRequestsScreen() {
  const [requests, setRequests] = useState<AccountRequest[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, AppRole>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      router.replace('/login');
      return;
    }

    const { data: myProfile, error: profileError } = await supabase
      .from('profiles')
      .select('app_role, approval_status')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !myProfile ||
      myProfile.app_role !== 'management' ||
      myProfile.approval_status !== 'approved'
    ) {
      Alert.alert('غير مصرح', 'إدارة طلبات الحسابات متاحة للإدارة المعتمدة فقط.');
      router.replace('/dashboard');
      return;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, phone, requested_role, created_at')
      .eq('approval_status', 'pending')
      .order('created_at', { ascending: true });

    if (error) throw error;

    const rows = (data ?? []) as AccountRequest[];
    setRequests(rows);
    setSelectedRoles((current) => {
      const next = { ...current };
      rows.forEach((row) => {
        if (!next[row.id]) {
          next[row.id] = roleOptions.some((option) => option.value === row.requested_role)
            ? row.requested_role
            : 'field_worker';
        }
      });
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        await loadRequests();
      } catch (error) {
        if (active) {
          Alert.alert(
            'تعذر تحميل الطلبات',
            error instanceof Error ? error.message : 'حدث خطأ غير متوقع.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadRequests]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await loadRequests();
    } catch (error) {
      Alert.alert(
        'تعذر تحديث الطلبات',
        error instanceof Error ? error.message : 'حدث خطأ غير متوقع.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  const approveRequest = (request: AccountRequest) => {
    if (processingId) return;
    const finalRole = selectedRoles[request.id] ?? 'field_worker';

    Alert.alert(
      'تأكيد اعتماد الحساب',
      `سيتم اعتماد ${request.full_name} بصلاحية «${roleLabel(finalRole)}».`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'اعتماد الحساب',
          onPress: () => {
            void updateRequest(request.id, {
              approval_status: 'approved',
              app_role: finalRole,
            });
          },
        },
      ]
    );
  };

  const rejectRequest = (request: AccountRequest) => {
    if (processingId) return;
    Alert.alert(
      'رفض طلب الحساب',
      `هل تريدين رفض طلب ${request.full_name}؟ لن يتم تفعيل حسابه.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'رفض الطلب',
          style: 'destructive',
          onPress: () => {
            void updateRequest(request.id, { approval_status: 'rejected' });
          },
        },
      ]
    );
  };

  const updateRequest = async (
    userId: string,
    changes: { approval_status: 'approved' | 'rejected'; app_role?: AppRole }
  ) => {
    setProcessingId(userId);
    try {
      const { data, error } = await supabase.functions.invoke('approve-account-request', {
        body: changes.approval_status === 'approved'
          ? { action: 'approve', userId, appRole: changes.app_role }
          : { action: 'reject', userId },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.success) throw new Error('لم يتم تأكيد تحديث الحساب.');
      await loadRequests();
      Alert.alert(
        changes.approval_status === 'approved' ? 'تم اعتماد الحساب' : 'تم رفض الطلب',
        changes.approval_status === 'approved'
          ? `تم تفعيل الحساب بصلاحية «${roleLabel(changes.app_role ?? 'field_worker')}».`
          : 'تم تسجيل رفض الطلب.'
      );
    } catch (error) {
      Alert.alert(
        'تعذر تحديث الطلب',
        error instanceof Error ? error.message : 'حدث خطأ أثناء تحديث الحساب.'
      );
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loading}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color="#D5B979" />
        <Text style={styles.loadingText}>جارٍ تحميل طلبات الحسابات...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#D5B979" />
        }
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>العودة</Text>
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.brand}>مَيدان</Text>
            <Text style={styles.title}>طلبات الحسابات</Text>
            <Text style={styles.subtitle}>راجعي الطلب وحددي الصلاحية النهائية قبل التفعيل</Text>
          </View>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.summaryNumber}>{requests.length}</Text>
          <Text style={styles.summaryLabel}>طلبات بانتظار الاعتماد</Text>
        </View>

        {requests.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>✓</Text>
            <Text style={styles.emptyTitle}>لا توجد طلبات معلقة</Text>
            <Text style={styles.emptyText}>ستظهر هنا طلبات التسجيل الجديدة عند إرسالها.</Text>
          </View>
        ) : (
          requests.map((request) => {
            const chosenRole = selectedRoles[request.id] ?? 'field_worker';
            const busy = processingId === request.id;
            return (
              <View key={request.id} style={styles.requestCard}>
                <View style={styles.requestHeader}>
                  <View style={styles.pendingBadge}>
                    <Text style={styles.pendingText}>بانتظار الموافقة</Text>
                  </View>
                  <View style={styles.person}>
                    <Text style={styles.personName}>{request.full_name || 'بدون اسم'}</Text>
                    <Text style={styles.phone}>{request.phone}</Text>
                    <Text style={styles.date}>
                      {new Date(request.created_at).toLocaleDateString('ar-SA')}
                    </Text>
                  </View>
                </View>

                <View style={styles.requestedRoleBox}>
                  <Text style={styles.mutedLabel}>الصلاحية التي طلبها المستخدم</Text>
                  <Text style={styles.requestedRole}>{roleLabel(request.requested_role)}</Text>
                </View>

                <Text style={styles.sectionTitle}>حددي الصلاحية النهائية</Text>
                {roleOptions.map((option) => {
                  const selected = chosenRole === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() =>
                        setSelectedRoles((current) => ({
                          ...current,
                          [request.id]: option.value,
                        }))
                      }
                      disabled={busy || processingId !== null}
                      style={[styles.roleOption, selected && styles.roleOptionSelected]}
                    >
                      <View style={styles.roleCopy}>
                        <Text style={[styles.roleName, selected && styles.roleNameSelected]}>
                          {option.label}
                        </Text>
                        <Text style={styles.roleDescription}>{option.description}</Text>
                      </View>
                      <View style={[styles.radio, selected && styles.radioSelected]}>
                        {selected ? <View style={styles.radioDot} /> : null}
                      </View>
                    </Pressable>
                  );
                })}

                <View style={styles.actions}>
                  <Pressable
                    onPress={() => approveRequest(request)}
                    disabled={processingId !== null}
                    style={[styles.approveButton, processingId !== null && styles.disabled]}
                  >
                    {busy ? (
                      <ActivityIndicator color="#103D35" />
                    ) : (
                      <Text style={styles.approveText}>اعتماد وتفعيل الحساب</Text>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => rejectRequest(request)}
                    disabled={processingId !== null}
                    style={[styles.rejectButton, processingId !== null && styles.disabled]}
                  >
                    <Text style={styles.rejectText}>رفض الطلب</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D302A' },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 40 },
  loading: {
    flex: 1,
    backgroundColor: '#103D35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: { color: '#F3F0E7', marginTop: 14 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  headerText: { flex: 1, alignItems: 'flex-end' },
  backButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginLeft: 12,
  },
  backText: { color: '#D5B979', fontSize: 12 },
  brand: { color: '#D5B979', fontSize: 13, fontWeight: 'bold' },
  title: { color: '#F3F0E7', fontSize: 25, fontWeight: 'bold', marginTop: 5 },
  subtitle: { color: '#AFC4BA', fontSize: 11, marginTop: 6, textAlign: 'right' },
  summaryCard: {
    backgroundColor: '#194A40',
    borderColor: '#D5B979',
    borderWidth: 1,
    borderRadius: 15,
    padding: 18,
    alignItems: 'center',
    marginBottom: 16,
  },
  summaryNumber: { color: '#D5B979', fontSize: 30, fontWeight: 'bold' },
  summaryLabel: { color: '#F3F0E7', fontSize: 13, marginTop: 4 },
  emptyCard: {
    backgroundColor: '#194A40',
    borderColor: '#315D51',
    borderWidth: 1,
    borderRadius: 15,
    padding: 28,
    alignItems: 'center',
    marginTop: 10,
  },
  emptyIcon: { color: '#78B69D', fontSize: 32, fontWeight: 'bold' },
  emptyTitle: { color: '#F3F0E7', fontSize: 17, fontWeight: 'bold', marginTop: 8 },
  emptyText: { color: '#AFC4BA', fontSize: 12, textAlign: 'center', marginTop: 7 },
  requestCard: {
    backgroundColor: '#153F36',
    borderColor: '#315D51',
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    marginBottom: 14,
  },
  requestHeader: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  person: { flex: 1, alignItems: 'flex-end' },
  personName: { color: '#F3F0E7', fontSize: 17, fontWeight: 'bold', textAlign: 'right' },
  phone: { color: '#D5B979', fontSize: 12, marginTop: 5 },
  date: { color: '#91A99F', fontSize: 10, marginTop: 4 },
  pendingBadge: {
    backgroundColor: '#5A4720',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pendingText: { color: '#F4D78E', fontSize: 10, fontWeight: 'bold' },
  requestedRoleBox: {
    backgroundColor: '#0D302A',
    borderRadius: 10,
    padding: 12,
    alignItems: 'flex-end',
    marginBottom: 15,
  },
  mutedLabel: { color: '#91A99F', fontSize: 10 },
  requestedRole: { color: '#F3F0E7', fontSize: 13, fontWeight: 'bold', marginTop: 4 },
  sectionTitle: {
    color: '#D5B979',
    fontSize: 13,
    fontWeight: 'bold',
    textAlign: 'right',
    marginBottom: 9,
  },
  roleOption: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#315D51',
    borderRadius: 11,
    padding: 12,
    marginBottom: 8,
  },
  roleOptionSelected: { borderColor: '#D5B979', backgroundColor: '#205448' },
  roleCopy: { flex: 1, alignItems: 'flex-end' },
  roleName: { color: '#F3F0E7', fontSize: 13, fontWeight: 'bold' },
  roleNameSelected: { color: '#D5B979' },
  roleDescription: { color: '#AFC4BA', fontSize: 10, marginTop: 3, textAlign: 'right' },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#91A99F',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 11,
  },
  radioSelected: { borderColor: '#D5B979' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#D5B979' },
  actions: { marginTop: 12, gap: 9 },
  approveButton: {
    backgroundColor: '#D5B979',
    borderRadius: 11,
    paddingVertical: 14,
    alignItems: 'center',
  },
  approveText: { color: '#103D35', fontSize: 13, fontWeight: 'bold' },
  rejectButton: {
    borderColor: '#D98282',
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: 'center',
  },
  rejectText: { color: '#E7A09A', fontSize: 12, fontWeight: 'bold' },
  disabled: { opacity: 0.5 },
});
