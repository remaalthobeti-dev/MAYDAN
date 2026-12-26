
import * as Location from 'expo-location';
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

type Shift = {
  id: string;
  started_at: string;
  ended_at: string | null;
  break_started_at: string | null;
  break_minutes: number;
  status: 'active' | 'on_break' | 'completed';
};

type Summary = {
  hotels: number | null;
  tasks: number | null;
  reports: number | null;
};

type LocationInfo = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
};

export default function FieldWorkerScreen() {
  const [workerId, setWorkerId] = useState('');
  const [fullName, setFullName] = useState('');
  const [shift, setShift] = useState<Shift | null>(null);
  const [returnedReportsCount, setReturnedReportsCount] = useState(0);

  const [summary, setSummary] = useState<Summary>({
    hotels: null,
    tasks: null,
    reports: null,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [locationPermission, setLocationPermission] = useState<
    'unknown' | 'granted' | 'denied'
  >('unknown');
  const [locationInfo, setLocationInfo] = useState<LocationInfo | null>(null);
  const [locationMessage, setLocationMessage] = useState(
    'بانتظار بدء المناوبة'
  );

  const loadData = useCallback(async () => {
    try {
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        router.replace('/login');
        return;
      }

      const userId = userData.user.id;
      setWorkerId(userId);

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('full_name, app_role, approval_status')
        .eq('id', userId)
        .maybeSingle();

      if (
        profileError ||
        !profile ||
        profile.app_role !== 'field_worker' ||
        profile.approval_status !== 'approved'
      ) {
        await supabase.auth.signOut();

        Alert.alert(
          'تعذر الدخول',
          'لا يمكن الوصول إلى واجهة العامل بهذا الحساب.'
        );

        router.replace('/login');
        return;
      }

      setFullName(profile.full_name || '');

      const [
        { data: shiftData, error: shiftError },
        { count: hotelCount, error: hotelError },
        { count: taskCount, error: taskError },
        { count: reportCount, error: reportError },
        { count: returnedReportCount, error: returnedReportError },
      ] = await Promise.all([
        supabase
          .from('shifts')
          .select(
            'id, started_at, ended_at, break_started_at, break_minutes, status'
          )
          .eq('worker_id', userId)
          .in('status', ['active', 'on_break'])
          .is('ended_at', null)
          .order('started_at', { ascending: false })
          .limit(1),

        supabase
          .from('hotels')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'active'),

        supabase
          .from('tasks')
          .select('id', { count: 'exact', head: true })
          .eq('assigned_to', userId),

        supabase
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .eq('reported_by', userId),

        supabase
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .eq('reported_by', userId)
          .eq('status', 'returned'),
      ]);

      if (shiftError) throw shiftError;

      setShift(
        shiftData && shiftData.length > 0
          ? (shiftData[0] as Shift)
          : null
      );

      setSummary({
        hotels: hotelError ? null : hotelCount ?? 0,
        tasks: taskError ? null : taskCount ?? 0,
        reports: reportError ? null : reportCount ?? 0,
      });

      setReturnedReportsCount(
        returnedReportError ? 0 : returnedReportCount ?? 0
      );
    } catch {
      Alert.alert(
        'تعذر تحميل البيانات',
        'تحققي من اتصال الإنترنت وحاولي تحديث الصفحة.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // تتبع الموقع طوال وجود مناوبة مفتوحة، بما فيها الاستراحة.
  useEffect(() => {
    if (!workerId || !shift || shift.ended_at) {
      setLocationMessage('لا يوجد تتبع للموقع خارج وقت المناوبة');
      return;
    }

    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    const saveLocation = async (position: Location.LocationObject) => {
      if (cancelled) return;

      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      const accuracy = position.coords.accuracy;

      const recordedAt = new Date(position.timestamp).toISOString();

      setLocationInfo({
        latitude,
        longitude,
        accuracy,
        recordedAt,
      });

      setLocationMessage('جارٍ تسجيل الموقع');

      const { error } = await supabase.from('location_updates').insert({
        worker_id: workerId,
        shift_id: shift.id,
        latitude,
        longitude,
        recorded_at: recordedAt,
      });

      if (cancelled) return;

      if (error) {
        setLocationMessage('تعذر إرسال الموقع، تحققي من الاتصال');
      } else {
        setLocationMessage('تم تحديث الموقع بنجاح');
      }
    };

    const startTracking = async () => {
      try {
        setLocationMessage('جارٍ طلب إذن الموقع');

        const permission =
          await Location.requestForegroundPermissionsAsync();

        if (cancelled) return;

        setLocationPermission(
          permission.status === 'granted' ? 'granted' : 'denied'
        );

        if (permission.status !== 'granted') {
          setLocationMessage('إذن الموقع غير مفعّل');
          return;
        }

        const servicesEnabled = await Location.hasServicesEnabledAsync();

        if (cancelled) return;

        if (!servicesEnabled) {
          setLocationMessage('خدمة الموقع متوقفة في الجهاز');
          return;
        }

        setLocationMessage('جارٍ تحديد موقعك');

        const firstPosition = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        if (cancelled) return;

        await saveLocation(firstPosition);

        if (cancelled) return;

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 600000,
            distanceInterval: 25,
          },
          position => {
            void saveLocation(position);
          }
        );

        if (cancelled) {
          subscription.remove();
          subscription = null;
        }
      } catch {
        if (!cancelled) {
          setLocationMessage(
            'تعذر تحديد الموقع. تحققي من إعدادات الموقع والاتصال.'
          );
        }
      }
    };

    void startTracking();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [workerId, shift?.id, shift?.status, shift?.ended_at]);

  const handleRefresh = () => {
    setRefreshing(true);
    void loadData();
  };

  const startShift = async () => {
    try {
      setActionLoading(true);

      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
      }

      const userId = userData.user.id;

      const { data: existingShift, error: existingError } = await supabase
        .from('shifts')
        .select('id')
        .eq('worker_id', userId)
        .is('ended_at', null)
        .in('status', ['active', 'on_break'])
        .limit(1);

      if (existingError) throw existingError;

      if (existingShift && existingShift.length > 0) {
        await loadData();
        Alert.alert('لديك مناوبة مفتوحة', 'لا يمكن بدء مناوبة جديدة الآن.');
        return;
      }

      const { error } = await supabase.from('shifts').insert({
        worker_id: userId,
        status: 'active',
      });

      if (error) throw error;

      await loadData();
      Alert.alert('تم بدء المناوبة', 'تم تسجيل بداية مناوبتك بنجاح.');
    } catch (error) {
      Alert.alert(
        'تعذر بدء المناوبة',
        error instanceof Error ? error.message : 'حدث خطأ غير متوقع.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const startBreak = async () => {
    if (!shift || !workerId) return;

    try {
      setActionLoading(true);

      const { error } = await supabase
        .from('shifts')
        .update({
          status: 'on_break',
          break_started_at: new Date().toISOString(),
        })
        .eq('id', shift.id)
        .eq('worker_id', workerId)
        .eq('status', 'active');

      if (error) throw error;

      await loadData();
      Alert.alert('بدأت الاستراحة', 'تم تسجيل وقت بداية الاستراحة.');
    } catch {
      Alert.alert('تعذر تسجيل الاستراحة', 'حاول مرة أخرى.');
    } finally {
      setActionLoading(false);
    }
  };

  const resumeShift = async () => {
    if (!shift || !workerId || !shift.break_started_at) return;

    try {
      setActionLoading(true);

      const elapsedMinutes = Math.max(
        0,
        Math.floor(
          (Date.now() - new Date(shift.break_started_at).getTime()) / 60000
        )
      );

      const { error } = await supabase
        .from('shifts')
        .update({
          status: 'active',
          break_started_at: null,
          break_minutes: shift.break_minutes + elapsedMinutes,
        })
        .eq('id', shift.id)
        .eq('worker_id', workerId)
        .eq('status', 'on_break');

      if (error) throw error;

      await loadData();
      Alert.alert('تم استئناف المناوبة', 'تم تسجيل مدة الاستراحة.');
    } catch {
      Alert.alert('تعذر استئناف المناوبة', 'حاولي مرة أخرى.');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmFinishShift = async () => {
    if (!shift || !workerId) return;

    try {
      setActionLoading(true);

      let finalBreakMinutes = shift.break_minutes;

      if (shift.break_started_at) {
        finalBreakMinutes += Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(shift.break_started_at).getTime()) / 60000
          )
        );
      }

      const { error } = await supabase
        .from('shifts')
        .update({
          status: 'completed',
          ended_at: new Date().toISOString(),
          break_started_at: null,
          break_minutes: finalBreakMinutes,
        })
        .eq('id', shift.id)
        .eq('worker_id', workerId)
        .in('status', ['active', 'on_break']);

      if (error) throw error;

      await loadData();
      Alert.alert('انتهت المناوبة', 'تم تسجيل نهاية المناوبة بنجاح.');
    } catch {
      Alert.alert('تعذر إنهاء المناوبة', 'حاولي مرة أخرى.');
    } finally {
      setActionLoading(false);
    }
  };

  const finishShift = () => {
    if (!shift) return;

    Alert.alert(
      'إنهاء المناوبة',
      'هل أنت متأكدة من إنهاء المناوبة الحالية؟',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'إنهاء المناوبة',
          style: 'destructive',
          onPress: () => {
            void confirmFinishShift();
          },
        },
      ]
    );
  };

  const handleLogout = async () => {
    Alert.alert('تسجيل الخروج', 'هل تريد تسجيل الخروج؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تسجيل الخروج',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.auth.signOut();

          if (error) {
            Alert.alert('تعذر تسجيل الخروج', error.message);
            return;
          }

          router.replace('/login');
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color="#D5B979" />
        <Text style={styles.loadingText}>جارٍ تحميل بياناتك...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#D5B979"
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>مَيدان</Text>
            <Text style={styles.english}>M A Y D A N</Text>
          </View>

          <Pressable onPress={handleLogout} style={styles.logoutButton}>
            <Text style={styles.logoutText}>تسجيل الخروج</Text>
          </Pressable>
        </View>

        <View style={styles.welcome}>
          <Text style={styles.eyebrow}>مرحبًا بك</Text>
          <Text style={styles.name}>{fullName || 'العامل الميداني'}</Text>
          <Text style={styles.description}>
            جاهز لمهمتك الميدانية؟ تابع مناوبتك وأعمالك من هنا.
          </Text>
        </View>

        {returnedReportsCount > 0 ? (
          <Pressable
            style={styles.returnedReportBanner}
            onPress={() => router.push('/field-worker-activity')}
          >
            <View style={styles.returnedReportBadge}>
              <Text style={styles.returnedReportBadgeText}>
                {returnedReportsCount}
              </Text>
            </View>
            <View style={styles.returnedReportTextContainer}>
              <Text style={styles.returnedReportTitle}>لديك بلاغ معاد للتعديل</Text>
              <Text style={styles.returnedReportHint}>
                اضغطي هنا لمراجعة سجل نشاطك والاطلاع على البلاغ المعاد.
              </Text>
            </View>
          </Pressable>
        ) : null}

        <View style={styles.shiftCard}>
          <Text style={styles.cardTitle}>مناوبتي</Text>

          {!shift ? (
            <>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, styles.offlineDot]} />
                <Text style={styles.shiftStatus}>لا توجد مناوبة نشطة</Text>
              </View>

              <Text style={styles.shiftHint}>
                يمكنك بدء مناوبة جديدة من أي موقع داخل مكة.
              </Text>

              <Pressable
                style={[
                  styles.primaryButton,
                  actionLoading && styles.disabledButton,
                ]}
                onPress={startShift}
                disabled={actionLoading}
              >
                <Text style={styles.primaryButtonText}>
                  {actionLoading ? 'جارٍ التنفيذ...' : 'بدء المناوبة'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    shift.status === 'active'
                      ? styles.onlineDot
                      : styles.breakDot,
                  ]}
                />
                <Text style={styles.shiftStatus}>
                  {shift.status === 'active'
                    ? 'المناوبة نشطة'
                    : 'أنت في استراحة'}
                </Text>
              </View>

              <Text style={styles.shiftHint}>
                بدأت المناوبة:{' '}
                {new Date(shift.started_at).toLocaleString('ar-SA')}
              </Text>

              <Text style={styles.shiftHint}>
                مجموع دقائق الاستراحة المسجلة: {shift.break_minutes}
              </Text>

              {shift.status === 'active' ? (
                <Pressable
                  style={[
                    styles.secondaryButton,
                    actionLoading && styles.disabledButton,
                  ]}
                  onPress={startBreak}
                  disabled={actionLoading}
                >
                  <Text style={styles.secondaryButtonText}>بدء استراحة</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={[
                    styles.primaryButton,
                    actionLoading && styles.disabledButton,
                  ]}
                  onPress={resumeShift}
                  disabled={actionLoading}
                >
                  <Text style={styles.primaryButtonText}>
                    استئناف المناوبة
                  </Text>
                </Pressable>
              )}

              <Pressable
                style={[
                  styles.endButton,
                  actionLoading && styles.disabledButton,
                ]}
                onPress={finishShift}
                disabled={actionLoading}
              >
                <Text style={styles.endButtonText}>إنهاء المناوبة</Text>
              </Pressable>
            </>
          )}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>الموقع الميداني</Text>

          <View style={styles.locationStatusRow}>
            <View
              style={[
                styles.statusDot,
                locationPermission === 'granted'
                  ? styles.onlineDot
                  : styles.offlineDot,
              ]}
            />
            <Text style={styles.infoText}>{locationMessage}</Text>
          </View>

          {locationInfo ? (
            <>
              <Text style={styles.infoText}>
                دقة الموقع:{' '}
                {locationInfo.accuracy === null
                  ? 'غير متاحة'
                  : `حوالي ${Math.round(locationInfo.accuracy)} متر`}
              </Text>

              <Text style={styles.infoText}>
                آخر تحديث:{' '}
                {new Date(locationInfo.recordedAt).toLocaleString('ar-SA')}
              </Text>
            </>
          ) : null}

          {locationPermission === 'denied' ? (
            <Text style={styles.locationWarning}>
              فعّلي إذن الموقع من إعدادات الآيفون حتى يتم تسجيل موقعك أثناء
              المناوبة.
            </Text>
          ) : null}

          <Text style={styles.locationNote}>
            يستمر التحديث أثناء المناوبة والاستراحة ما دام التطبيق مفتوحًا.
            وقد تتأثر دقة الموقع بتغطية GPS والإنترنت.
          </Text>
        </View>
<Pressable
  style={styles.mapButton}
  onPress={() => router.push('/field-worker-map')}
>
  <Text style={styles.mapButtonText}>الخريطة الميدانية</Text>
  <Text style={styles.mapButtonHint}>
    عرض موقعي والفنادق النشطة في مكة
  </Text>
</Pressable>

        <Text style={styles.sectionTitle}>خدماتي الميدانية</Text>
        <View style={styles.navigationGrid}>
          <Pressable style={styles.navigationCard} onPress={() => router.push('/field-worker-tasks')}>
            <Text style={styles.navigationTitle}>مهامي</Text>
            <Text style={styles.navigationHint}>المهام المسندة إليّ</Text>
          </Pressable>
          <Pressable style={styles.navigationCard} onPress={() => router.push('/field-worker-hotels')}>
            <Text style={styles.navigationTitle}>استكشاف الفنادق</Text>
            <Text style={styles.navigationHint}>الفنادق النشطة في مكة</Text>
          </Pressable>
          <Pressable style={styles.navigationCard} onPress={() => router.push('/field-worker-report')}>
            <Text style={styles.navigationTitle}>تسجيل بلاغ</Text>
            <Text style={styles.navigationHint}>تسجيل ملاحظة ميدانية</Text>
          </Pressable>
          <Pressable style={styles.navigationCard} onPress={() => router.push('/field-worker-activity')}>
            <Text style={styles.navigationTitle}>سجل نشاطي</Text>
            <Text style={styles.navigationHint}>المهام والبلاغات والمناوبات</Text>
          </Pressable>
          <Pressable style={styles.navigationCard} onPress={() => router.push('/field-worker-account')}>
            <Text style={styles.navigationTitle}>حسابي</Text>
            <Text style={styles.navigationHint}>بياناتي الشخصية</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>ملخص أعمالي</Text>

        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {summary.tasks === null ? '—' : summary.tasks}
            </Text>
            <Text style={styles.statLabel}>المهام المسندة</Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {summary.reports === null ? '—' : summary.reports}
            </Text>
            <Text style={styles.statLabel}>بلاغاتي</Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {summary.hotels === null ? '—' : summary.hotels}
            </Text>
            <Text style={styles.statLabel}>الفنادق النشطة</Text>
          </View>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>الفنادق في ميدان</Text>
          <Text style={styles.infoText}>
            الفنادق التي تسجلها الإدارة تظهر للعاملين المعتمدين في قائمة
            الاستكشاف.
          </Text>
          <Text style={styles.infoCount}>
            {summary.hotels === null
              ? 'تعذر تحميل عدد الفنادق'
              : `${summary.hotels} فندق نشط`}
          </Text>
        </View>

        <Text style={styles.footer}>
          ميدان • كفاءة في الميدان، تميز في الإنجاز
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 35,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#103D35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#F3F0E7',
    marginTop: 15,
    fontSize: 14,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
  },
  brand: {
    color: '#F3F0E7',
    fontSize: 27,
    fontWeight: 'bold',
  },
  english: {
    color: '#D5B979',
    fontSize: 9,
    letterSpacing: 3,
    marginTop: 2,
  },
  logoutButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  logoutText: {
    color: '#D5B979',
    fontSize: 12,
  },
  welcome: {
    alignItems: 'flex-end',
    marginTop: 35,
    marginBottom: 25,
  },
  returnedReportBanner: {
    backgroundColor: '#4A2929',
    borderWidth: 1,
    borderColor: '#C97979',
    borderRadius: 14,
    padding: 15,
    marginBottom: 18,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
  },
  returnedReportBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#C97979',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  returnedReportBadgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  returnedReportTextContainer: {
    flex: 1,
    alignItems: 'flex-end',
  },
  returnedReportTitle: {
    color: '#F2CACA',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  returnedReportHint: {
    color: '#F0DDDD',
    fontSize: 12,
    textAlign: 'right',
    lineHeight: 19,
    marginTop: 5,
  },
  eyebrow: {
    color: '#C5D1CB',
    fontSize: 14,
  },
  name: {
    color: '#F3F0E7',
    fontSize: 25,
    fontWeight: 'bold',
    marginTop: 6,
  },
  description: {
    color: '#C5D1CB',
    fontSize: 13,
    marginTop: 9,
    textAlign: 'right',
    lineHeight: 22,
  },
  shiftCard: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 18,
    padding: 19,
    marginBottom: 18,
  },
  cardTitle: {
    color: '#F3F0E7',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'right',
    marginBottom: 17,
  },
  statusRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  onlineDot: {
    backgroundColor: '#69C58B',
  },
  offlineDot: {
    backgroundColor: '#A9BCB3',
  },
  breakDot: {
    backgroundColor: '#D5B979',
  },
  shiftStatus: {
    color: '#F3F0E7',
    fontSize: 15,
    fontWeight: '600',
  },
  shiftHint: {
    color: '#C5D1CB',
    fontSize: 12,
    textAlign: 'right',
    marginTop: 12,
    lineHeight: 20,
  },
  primaryButton: {
    backgroundColor: '#D5B979',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 20,
  },
  primaryButtonText: {
    color: '#103D35',
    fontSize: 15,
    fontWeight: 'bold',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
  },
  secondaryButtonText: {
    color: '#D5B979',
    fontSize: 14,
    fontWeight: 'bold',
  },
  endButton: {
    borderWidth: 1,
    borderColor: '#B97979',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 11,
  },
  endButtonText: {
    color: '#E6B8B8',
    fontSize: 14,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.5,
  },
  sectionTitle: {
    color: '#F3F0E7',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'right',
    marginBottom: 13,
  },
  statsGrid: {
    flexDirection: 'row-reverse',
    gap: 9,
    marginBottom: 18,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#194A40',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#42665B',
    paddingVertical: 17,
    paddingHorizontal: 5,
    alignItems: 'center',
  },
  statNumber: {
    color: '#D5B979',
    fontSize: 25,
    fontWeight: 'bold',
  },
  statLabel: {
    color: '#C5D1CB',
    fontSize: 10,
    marginTop: 6,
    textAlign: 'center',
  },
  infoCard: {
    backgroundColor: '#194A40',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#42665B',
    padding: 16,
    marginBottom: 12,
    alignItems: 'flex-end',
  },
  infoTitle: {
    color: '#F3F0E7',
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 9,
  },
  infoText: {
    color: '#C5D1CB',
    fontSize: 12,
    textAlign: 'right',
    lineHeight: 21,
    marginTop: 5,
  },
  locationStatusRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  locationWarning: {
    color: '#E6B8B8',
    fontSize: 12,
    textAlign: 'right',
    lineHeight: 21,
    marginTop: 10,
  },
  locationNote: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'right',
    lineHeight: 19,
    marginTop: 10,
  },
  infoCount: {
    color: '#D5B979',
    fontSize: 12,
    marginTop: 9,
  },
  mapButton: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 14,
    padding: 17,
    marginBottom: 25,
    alignItems: 'flex-end',
  },
  mapButtonText: {
    color: '#D5B979',
    fontSize: 16,
    fontWeight: 'bold',
  },
  mapButtonHint: {
    color: '#C5D1CB',
    fontSize: 12,
    marginTop: 6,
  },
  navigationGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 22,
  },
  navigationCard: {
    width: '48%',
    flexGrow: 1,
    minHeight: 88,
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 14,
    padding: 14,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  navigationTitle: {
    color: '#D5B979',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  navigationHint: {
    color: '#C5D1CB',
    fontSize: 11,
    marginTop: 7,
    textAlign: 'right',
  },
  footer: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 25,
  },
});
