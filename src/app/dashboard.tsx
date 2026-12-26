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
type Profile = {
  full_name: string;
  app_role: AppRole;
  approval_status: string;
};

type Metrics = {
  workers: number;
  onDuty: number;
  onBreak: number;
  activeTasks: number;
  closedTasks: number;
  lateTasks: number;
  openReports: number;
  totalReports: number;
  taskStatuses: Record<string, number>;
  reportStatuses: Record<string, number>;
};

const roleLabels: Record<AppRole, string> = {
  management: 'الإدارة',
  operations: 'التشغيل',
  field_worker: 'الفريق الميداني',
};

const emptyMetrics: Metrics = {
  workers: 0,
  onDuty: 0,
  onBreak: 0,
  activeTasks: 0,
  closedTasks: 0,
  lateTasks: 0,
  openReports: 0,
  totalReports: 0,
  taskStatuses: {},
  reportStatuses: {},
};

const taskLabels: Record<string, string> = {
  pending: 'بانتظار التنفيذ',
  in_progress: 'قيد التنفيذ',
  submitted: 'بانتظار المراجعة',
  approved: 'مغلقة ومعتمدة',
  returned: 'معادة للعامل',
  cancelled: 'ملغاة',
};

const reportLabels: Record<string, string> = {
  pending: 'بانتظار المراجعة',
  reviewed: 'تمت المراجعة',
  resolved: 'تمت المعالجة',
  rejected: 'مرفوضة',
};

export default function DashboardScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [metrics, setMetrics] = useState<Metrics>(emptyMetrics);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState('');
  const [showExecutiveDashboard, setShowExecutiveDashboard] = useState(false);

  const loadDashboard = useCallback(async () => {
    setDataError('');
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
      router.replace('/login');
      return;
    }

    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('full_name, app_role, approval_status')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profileData ||
      profileData.approval_status !== 'approved' ||
      !['management', 'operations', 'field_worker'].includes(profileData.app_role)
    ) {
      await supabase.auth.signOut();
      Alert.alert('تعذر التحقق من الحساب', 'يرجى التواصل مع إدارة ميدان أو تسجيل الدخول مجددًا.');
      router.replace('/login');
      return;
    }

    const currentProfile: Profile = {
      full_name: profileData.full_name ?? '',
      app_role: profileData.app_role as AppRole,
      approval_status: profileData.approval_status,
    };
    setProfile(currentProfile);

    if (currentProfile.app_role === 'field_worker') {
      router.replace('/field-worker');
      return;
    }

    const [workersResult, shiftsResult, tasksResult, reportsResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('app_role', 'field_worker')
        .eq('approval_status', 'approved'),
      supabase
        .from('shifts')
        .select('worker_id, status, ended_at')
        .is('ended_at', null),
      supabase
        .from('tasks')
        .select('status, due_at'),
      supabase
        .from('reports')
        .select('status'),
    ]);

    const firstError =
      workersResult.error || shiftsResult.error || tasksResult.error || reportsResult.error;

    if (firstError) {
      setDataError(firstError.message);
      setMetrics(emptyMetrics);
      return;
    }

    const shifts = shiftsResult.data ?? [];
    const tasks = tasksResult.data ?? [];
    const reports = reportsResult.data ?? [];
    const taskStatuses: Record<string, number> = {};
    const reportStatuses: Record<string, number> = {};
    const now = Date.now();

    tasks.forEach((task) => {
      taskStatuses[task.status] = (taskStatuses[task.status] ?? 0) + 1;
    });
    reports.forEach((report) => {
      reportStatuses[report.status] = (reportStatuses[report.status] ?? 0) + 1;
    });

    const activeTasks = tasks.filter((task) =>
      ['pending', 'in_progress', 'returned'].includes(task.status)
    ).length;

    const closedTasks = tasks.filter((task) => task.status === 'approved').length;

    const lateTasks = tasks.filter(
      (task) =>
        ['pending', 'in_progress', 'returned'].includes(task.status) &&
        task.due_at &&
        new Date(task.due_at).getTime() < now
    ).length;

    setMetrics({
      workers: workersResult.count ?? 0,
      onDuty: new Set(shifts.filter((shift) => shift.status === 'active').map((s) => s.worker_id)).size,
      onBreak: new Set(shifts.filter((shift) => shift.status === 'on_break').map((s) => s.worker_id)).size,
      activeTasks,
      closedTasks,
      lateTasks,
      openReports: reports.filter((report) => report.status === 'pending').length,
      totalReports: reports.length,
      taskStatuses,
      reportStatuses,
    });
  }, []);

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        await loadDashboard();
      } catch (error) {
        if (mounted) setDataError(error instanceof Error ? error.message : 'تعذر تحميل البيانات.');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void run();
    return () => {
      mounted = false;
    };
  }, [loadDashboard]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await loadDashboard();
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'تعذر تحديث البيانات.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('تعذر تسجيل الخروج', error.message);
      return;
    }
    router.replace('/login');
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color="#D5B979" />
        <Text style={styles.loadingText}>جارٍ تحميل لوحة ميدان...</Text>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.loadingText}>تعذر تحميل بيانات الحساب.</Text>
        <Pressable onPress={() => router.replace('/login')} style={styles.outlineButton}>
          <Text style={styles.outlineButtonText}>العودة لتسجيل الدخول</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const taskTotal = Object.values(metrics.taskStatuses).reduce((sum, value) => sum + value, 0);
  const reportTotal = Object.values(metrics.reportStatuses).reduce((sum, value) => sum + value, 0);

  const modules = [
    { title: 'الفنادق', subtitle: 'إدارة الفنادق ومواقعها', icon: '⌂', route: '/hotels' },
    { title: 'الفريق الميداني', subtitle: 'العاملون وحالة الدوام', icon: '♙', route: '/team' },
    { title: 'البلاغات', subtitle: 'مراجعة البلاغات ومعالجتها', icon: '!', route: '/reports' },
    { title: 'المهام', subtitle: 'متابعة المهام وحالاتها وتكليف العاملين', icon: '✓', route: '/tasks' },
    ...(profile.app_role === 'management'
      ? [{ title: 'طلبات الحسابات', subtitle: 'مراجعة طلبات التسجيل وتحديد الصلاحيات', icon: '♙', route: '/account-requests' }]
      : []),
    ...(profile.app_role === 'management' || profile.app_role === 'operations'
      ? [{ title: 'التقارير', subtitle: 'إنشاء تقرير ميدان وتصديره', icon: '▤', route: '/operational-reports' }]
      : []),
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#D5B979" />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>مَيدان</Text>
            <Text style={styles.english}>M A Y D A N  •  OPERATIONS</Text>
          </View>
          <Pressable onPress={handleLogout} style={styles.logoutButton}>
            <Text style={styles.logoutText}>تسجيل الخروج</Text>
          </Pressable>
        </View>

        <View style={styles.welcome}>
          <Text style={styles.greeting}>
            مرحباً، {profile.full_name || 'مستخدم ميدان'}
          </Text>
          <Text style={styles.roleText}>{roleLabels[profile.app_role]}</Text>
        </View>

        <Pressable
          onPress={() => setShowExecutiveDashboard((current) => !current)}
          style={styles.executiveButton}
        >
          <View style={styles.executiveButtonTextWrap}>
            <Text style={styles.executiveButtonTitle}>
              {showExecutiveDashboard ? 'العودة للرئيسية' : 'لوحة البيانات التنفيذية'}
            </Text>
            <Text style={styles.executiveButtonSubtitle}>
              {showExecutiveDashboard
                ? 'العودة إلى مساحات العمل'
                : 'مؤشرات الأداء والمهام والبلاغات'}
            </Text>
          </View>
          <Text style={styles.executiveButtonArrow}>
            {showExecutiveDashboard ? '⌂' : '↗'}
          </Text>
        </Pressable>

        {showExecutiveDashboard ? (
          <>
        {dataError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>تعذر تحميل بعض المؤشرات: {dataError}</Text>
            <Pressable onPress={refresh}><Text style={styles.errorAction}>إعادة المحاولة</Text></Pressable>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>نظرة عامة</Text>
          <Text style={styles.sectionCaption}>تتحدث عند سحب الصفحة للأسفل</Text>
        </View>

        <View style={styles.kpiGrid}>
          <KpiCard label="العاملون المعتمدون" value={metrics.workers} note="إجمالي الحسابات" icon="♙" />
          <KpiCard label="على رأس العمل" value={metrics.onDuty} note="وردية مفتوحة" icon="●" accent />
          <KpiCard label="في الاستراحة" value={metrics.onBreak} note="وردية مستمرة" icon="Ⅱ" />
          <KpiCard label="المهام النشطة" value={metrics.activeTasks} note="بانتظار أو قيد التنفيذ" icon="◷" />
          <KpiCard label="المهام المغلقة" value={metrics.closedTasks} note="معتمدة" icon="✓" accent />
          <KpiCard label="المهام المتأخرة" value={metrics.lateTasks} note="تجاوزت الموعد النهائي" icon="!" warning />
          <KpiCard label="البلاغات المفتوحة" value={metrics.openReports} note="بانتظار المراجعة" icon="⚑" warning />
          <KpiCard label="إجمالي البلاغات" value={metrics.totalReports} note="كل البلاغات المسجلة" icon="▤" />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>تحليل المهام</Text>
          <Text style={styles.sectionCaption}>{taskTotal} مهمة مسجلة</Text>
        </View>
        <View style={styles.chartCard}>
          {taskTotal === 0 ? (
            <EmptyState text="لا توجد مهام مسجلة حتى الآن." />
          ) : (
            Object.entries(taskLabels).map(([status, label]) => (
              <BarRow
                key={status}
                label={label}
                value={metrics.taskStatuses[status] ?? 0}
                total={taskTotal}
                color={status === 'approved' ? '#78B69D' : status === 'returned' ? '#D98282' : status === 'in_progress' ? '#D5B979' : '#78958B'}
              />
            ))
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>تحليل البلاغات</Text>
          <Text style={styles.sectionCaption}>{reportTotal} بلاغ مسجل</Text>
        </View>
        <View style={styles.chartCard}>
          {reportTotal === 0 ? (
            <EmptyState text="لا توجد بلاغات مسجلة حتى الآن." />
          ) : (
            Object.entries(reportLabels).map(([status, label]) => (
              <BarRow
                key={status}
                label={label}
                value={metrics.reportStatuses[status] ?? 0}
                total={reportTotal}
                color={status === 'resolved' ? '#78B69D' : status === 'pending' ? '#D5B979' : '#78958B'}
              />
            ))
          )}
        </View>

          </>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>مساحات العمل</Text>
          <Text style={styles.sectionCaption}>الوصول السريع</Text>
        </View>
        <View style={styles.moduleGrid}>
          {modules.map((item) => (
            <Pressable key={item.title} style={styles.moduleCard} onPress={() => router.push(item.route as never)}>
              <View style={styles.moduleIcon}><Text style={styles.moduleIconText}>{item.icon}</Text></View>
              <Text style={styles.moduleTitle}>{item.title}</Text>
              <Text style={styles.moduleSubtitle}>{item.subtitle}</Text>
              <Text style={styles.moduleLink}>فتح الوحدة ←</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerTitle}>ميدان • كفاءة في الميدان، تميز في الإنجاز</Text>
          <Text style={styles.footerText}>الأرقام المعروضة مستمدة من سجلات النظام الحالية.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function KpiCard({
  label,
  value,
  note,
  icon,
  accent,
  warning,
}: {
  label: string;
  value: number;
  note: string;
  icon: string;
  accent?: boolean;
  warning?: boolean;
}) {
  return (
    <View style={[styles.kpiCard, accent && styles.kpiAccent, warning && styles.kpiWarning]}>
      <View style={styles.kpiTop}>
        <Text style={styles.kpiIcon}>{icon}</Text>
        <Text style={styles.kpiValue}>{value.toLocaleString('en-US')}</Text>
      </View>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiNote}>{note}</Text>
    </View>
  );
}

function BarRow({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const percentage = total > 0 ? (value / total) * 100 : 0;
  return (
    <View style={styles.barRow}>
      <View style={styles.barHeading}>
        <Text style={styles.barLabel}>{label}</Text>
        <Text style={styles.barValue}>{value} <Text style={styles.barPercent}>({Math.round(percentage)}٪)</Text></Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${percentage}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return <Text style={styles.emptyText}>{text}</Text>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D302A' },
  content: { paddingHorizontal: 18, paddingBottom: 36 },
  loadingContainer: { flex: 1, backgroundColor: '#103D35', alignItems: 'center', justifyContent: 'center', padding: 24 },
  loadingText: { color: '#F3F0E7', marginTop: 16, fontSize: 15, textAlign: 'center' },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 20 },
  brand: { color: '#F3F0E7', fontSize: 27, fontWeight: 'bold', textAlign: 'right' },
  english: { color: '#D5B979', fontSize: 8, letterSpacing: 2, marginTop: 3, textAlign: 'right' },
  logoutButton: { borderWidth: 1, borderColor: '#D5B979', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  logoutText: { color: '#D5B979', fontSize: 12, fontWeight: '600' },
  welcome: { alignItems: 'flex-end', paddingTop: 16, paddingBottom: 22, marginBottom: 8 },
  greeting: { color: '#F3F0E7', fontSize: 22, fontWeight: 'bold', textAlign: 'right' },
  executiveButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#194A40', borderWidth: 1, borderColor: '#D5B979', borderRadius: 16, paddingHorizontal: 18, paddingVertical: 17, marginBottom: 20 },
  executiveButtonTextWrap: { flex: 1, alignItems: 'flex-end' },
  executiveButtonTitle: { color: '#F3F0E7', fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  executiveButtonSubtitle: { color: '#AFC4BA', fontSize: 11, marginTop: 5, textAlign: 'right' },
  executiveButtonArrow: { color: '#D5B979', fontSize: 24, marginLeft: 12 },
  name: { color: '#F3F0E7', fontSize: 21, fontWeight: 'bold', marginTop: 5 },
  roleText: { color: '#D5B979', fontSize: 12, marginTop: 5 },
  sectionHeader: { flexDirection: 'row-reverse', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 12, marginBottom: 11 },
  sectionTitle: { color: '#F3F0E7', fontSize: 17, fontWeight: 'bold' },
  sectionCaption: { color: '#91A99F', fontSize: 10 },
  kpiGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  kpiCard: { width: '48.4%', minHeight: 112, backgroundColor: '#194A40', borderWidth: 1, borderColor: '#315D51', borderRadius: 14, padding: 12, marginBottom: 1 },
  kpiAccent: { borderColor: '#8A805A', backgroundColor: '#1C4B40' },
  kpiWarning: { borderColor: '#8D6554' },
  kpiTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  kpiIcon: { color: '#D5B979', fontSize: 18 },
  kpiValue: { color: '#F3F0E7', fontSize: 27, fontWeight: 'bold' },
  kpiLabel: { color: '#E8D7A9', fontSize: 12, fontWeight: 'bold', textAlign: 'right', marginTop: 8 },
  kpiNote: { color: '#AFC4BA', fontSize: 10, textAlign: 'right', marginTop: 4 },
  chartCard: { backgroundColor: '#153F36', borderWidth: 1, borderColor: '#315D51', borderRadius: 15, padding: 15, gap: 15 },
  barRow: { gap: 7 },
  barHeading: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  barLabel: { color: '#DCE6E0', fontSize: 12 },
  barValue: { color: '#F3F0E7', fontSize: 12, fontWeight: 'bold' },
  barPercent: { color: '#AFC4BA', fontWeight: 'normal' },
  barTrack: { height: 9, backgroundColor: '#294F44', borderRadius: 8, overflow: 'hidden', alignItems: 'flex-end' },
  barFill: { height: 9, borderRadius: 8 },
  emptyText: { color: '#AFC4BA', fontSize: 12, textAlign: 'center', paddingVertical: 12 },
  moduleGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  moduleCard: { width: '48.4%', minHeight: 135, backgroundColor: '#194A40', borderWidth: 1, borderColor: '#42665B', borderRadius: 15, padding: 13, alignItems: 'flex-end' },
  moduleIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#D5B979', alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  moduleIconText: { color: '#103D35', fontSize: 20, fontWeight: 'bold' },
  moduleTitle: { color: '#F3F0E7', fontSize: 14, fontWeight: 'bold', textAlign: 'right' },
  moduleSubtitle: { color: '#C5D1CB', fontSize: 10, marginTop: 5, textAlign: 'right' },
  moduleLink: { color: '#D5B979', fontSize: 10, marginTop: 10 },
  errorBox: { backgroundColor: '#512F2D', borderColor: '#A86C62', borderWidth: 1, borderRadius: 12, padding: 13, marginBottom: 14 },
  errorText: { color: '#F3D8D3', fontSize: 12, textAlign: 'right' },
  errorAction: { color: '#F2C77A', fontSize: 12, textAlign: 'right', marginTop: 8, fontWeight: 'bold' },
  outlineButton: { marginTop: 18, borderWidth: 1, borderColor: '#D5B979', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  outlineButtonText: { color: '#D5B979', fontSize: 13, fontWeight: '600' },
  footer: { borderTopWidth: 1, borderTopColor: '#315D51', marginTop: 25, paddingTop: 15, alignItems: 'center' },
  footerTitle: { color: '#D5B979', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  footerText: { color: '#91A99F', fontSize: 10, marginTop: 6, textAlign: 'center' },
});
