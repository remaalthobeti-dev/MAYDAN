import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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

type Company = { id: string; name: string };
type ReportRow = {
  id: string;
  company_id: string | null;
  company_name: string | null;
  category: string;
  severity: string;
  status: string;
  created_at: string;
};
type ShiftRow = { worker_id: string; started_at: string; ended_at: string | null };
type Worker = { id: string; full_name: string };
type CompanySummary = { id: string; name: string; count: number; share: number };

const COLORS = {
  bg: '#0D302A',
  card: '#194A40',
  card2: '#153F36',
  border: '#315D51',
  gold: '#D5B979',
  cream: '#F3F0E7',
  muted: '#AFC4BA',
  green: '#78B69D',
  red: '#D98282',
};

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (key: string) => new Date(`${key}T00:00:00`);
const nextDay = (key: string) => {
  const d = startOfDay(key);
  d.setDate(d.getDate() + 1);
  return d;
};
const formatDate = (key: string) => {
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
};
const dateLabel = (d: Date) => `${d.toLocaleDateString('ar-SA', { month: 'long', year: 'numeric' })}`;

export default function OperationalReportsScreen() {
  const [roleChecked, setRoleChecked] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState('all');
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [showCompanyPicker, setShowCompanyPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [previousReports, setPreviousReports] = useState<ReportRow[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [exporting, setExporting] = useState<'pptx' | 'pdf' | null>(null);

  const selectedCompany = companies.find((c) => c.id === selectedCompanyId);
  const selectedCompanyName = selectedCompany?.name ?? 'كل الشركات';

  const loadCompanies = useCallback(async () => {
    const { data, error } = await supabase
      .from('companies')
      .select('id, name')
      .eq('status', 'active')
      .order('name', { ascending: true });
    if (error) throw error;
    setCompanies((data ?? []) as Company[]);
  }, []);

  const loadReportData = useCallback(async () => {
    setErrorMessage('');
    const start = startOfDay(selectedDate);
    const end = nextDay(selectedDate);
    const previousStart = new Date(start);
    previousStart.setDate(previousStart.getDate() - 1);
    const previousEnd = new Date(start);

    const [todayResult, previousResult, shiftsResult] = await Promise.all([
      supabase
        .from('reports')
        .select('id, company_id, company_name, category, severity, status, created_at')
        .gte('created_at', start.toISOString())
        .lt('created_at', end.toISOString())
        .order('created_at', { ascending: false }),
      supabase
        .from('reports')
        .select('id, company_id, company_name, category, severity, status, created_at')
        .gte('created_at', previousStart.toISOString())
        .lt('created_at', previousEnd.toISOString()),
      supabase
        .from('shifts')
        .select('worker_id, started_at, ended_at')
        .lt('started_at', end.toISOString())
        .or(`ended_at.is.null,ended_at.gte.${start.toISOString()}`),
    ]);

    if (todayResult.error) throw todayResult.error;
    if (previousResult.error) throw previousResult.error;
    if (shiftsResult.error) throw shiftsResult.error;

    const allToday = (todayResult.data ?? []) as ReportRow[];
    const allPrevious = (previousResult.data ?? []) as ReportRow[];
    const selectedToday = selectedCompanyId === 'all'
      ? allToday
      : allToday.filter((r) => r.company_id === selectedCompanyId ||
          (!r.company_id && r.company_name === selectedCompanyName));
    const selectedPrevious = selectedCompanyId === 'all'
      ? allPrevious
      : allPrevious.filter((r) => r.company_id === selectedCompanyId ||
          (!r.company_id && r.company_name === selectedCompanyName));

    setReports(selectedToday);
    setPreviousReports(selectedPrevious);

    const shiftRows = (shiftsResult.data ?? []) as ShiftRow[];
    const workerIds = [...new Set(shiftRows.map((s) => s.worker_id))];
    if (!workerIds.length) {
      setWorkers([]);
      return;
    }
    const { data: workerData, error: workerError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', workerIds)
      .order('full_name', { ascending: true });
    if (workerError) throw workerError;
    setWorkers((workerData ?? []) as Worker[]);
  }, [selectedDate, selectedCompanyId, selectedCompanyName]);

  useEffect(() => {
    let alive = true;
    const verify = async () => {
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) {
          router.replace('/login');
          return;
        }
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('app_role, approval_status')
          .eq('id', authData.user.id)
          .maybeSingle();
        if (error || !profile || profile.approval_status !== 'approved' ||
          !['management', 'operations'].includes(profile.app_role)) {
          Alert.alert('غير مصرح', 'صفحة التقارير متاحة للإدارة والتشغيل فقط.');
          router.replace('/dashboard');
          return;
        }
        if (alive) setRoleChecked(true);
      } catch (e) {
        Alert.alert('تعذر التحقق من الصلاحية', e instanceof Error ? e.message : 'حدث خطأ غير متوقع.');
        router.replace('/dashboard');
      }
    };
    void verify();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!roleChecked) return;
    let alive = true;
    const run = async () => {
      setLoading(true);
      try {
        await loadCompanies();
      } catch (e) {
        if (alive) setErrorMessage(e instanceof Error ? e.message : 'تعذر تحميل الشركات.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => { alive = false; };
  }, [roleChecked, loadCompanies]);

  useEffect(() => {
    if (!roleChecked) return;
    let alive = true;
    const run = async () => {
      setLoading(true);
      try {
        await loadReportData();
      } catch (e) {
        if (alive) setErrorMessage(e instanceof Error ? e.message : 'تعذر تحميل بيانات التقرير.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => { alive = false; };
  }, [roleChecked, loadReportData]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await loadCompanies();
      await loadReportData();
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'تعذر تحديث التقرير.');
    } finally {
      setRefreshing(false);
    }
  };

  const exportReport = async (format: 'pptx' | 'pdf') => {
    if (exporting !== null) return;

    setExporting(format);

    try {
      const { data, error } = await supabase.functions.invoke(
        'generate-operational-report',
        {
          body: {
            date: selectedDate,
            companyId: selectedCompanyId,
          },
        }
      );

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر إنشاء التقرير.');
      }

      const base64 =
        format === 'pptx' ? data.pptxBase64 : data.pdfBase64;

      const fallbackName =
        format === 'pptx'
          ? `Maydan-Report-${selectedDate}.pptx`
          : `Maydan-Report-${selectedDate}.pdf`;

      const fileName =
        (format === 'pptx' ? data.pptxFileName : data.pdfFileName) ||
        fallbackName;

      if (typeof base64 !== 'string' || base64.length === 0) {
        throw new Error('لم يصل ملف التقرير من الخادم.');
      }

      const directory = FileSystem.cacheDirectory;
      if (!directory) {
        throw new Error('مساحة حفظ الملفات غير متاحة على الجهاز.');
      }

      const safeFileName = String(fileName).replace(/[\\/:*?"<>|]/g, '-');
      const fileUri = `${directory}${safeFileName}`;

      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error('مشاركة الملفات غير متاحة على هذا الجهاز.');
      }

      await Sharing.shareAsync(fileUri, {
        mimeType:
          format === 'pptx'
            ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            : 'application/pdf',
        dialogTitle: 'تصدير تقرير ميدان',
        UTI:
          format === 'pptx'
            ? 'org.openxmlformats.presentationml.presentation'
            : 'com.adobe.pdf',
      });
    } catch (error) {
      Alert.alert(
        'تعذر تصدير التقرير',
        error instanceof Error
          ? error.message
          : 'حدث خطأ أثناء إنشاء ملف التقرير.'
      );
    } finally {
      setExporting(null);
    }
  };

  const total = reports.length;
  const previousTotal = previousReports.length;
  const change = previousTotal === 0
    ? (total === 0 ? 0 : null)
    : ((total - previousTotal) / previousTotal) * 100;

  const summaries: CompanySummary[] = useMemo(() => {
    const list = selectedCompanyId === 'all'
      ? companies
      : companies.filter((c) => c.id === selectedCompanyId);
    return list.map((company) => {
      const count = reports.filter((r) =>
        r.company_id === company.id || (!r.company_id && r.company_name === company.name)
      ).length;
      return { id: company.id, name: company.name, count, share: total ? (count / total) * 100 : 0 };
    }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
  }, [companies, reports, selectedCompanyId, total]);

  const calendarCells = useMemo(() => {
    const first = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  }, [calendarMonth]);

  if (!roleChecked || (loading && !reports.length && !companies.length)) {
    return (
      <SafeAreaView style={styles.loading}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color={COLORS.gold} />
        <Text style={styles.loadingText}>جارٍ تجهيز تقرير ميدان...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={COLORS.gold} />}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>رجوع</Text>
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.brand}>مَيدان</Text>
            <Text style={styles.eyebrow}>OPERATIONAL REPORTS</Text>
          </View>
        </View>

        <View style={styles.intro}>
          <Text style={styles.title}>تقرير ميدان</Text>
          <Text style={styles.subtitle}>تحليل البلاغات حسب الشركة والتاريخ</Text>
        </View>

        <View style={styles.filterCard}>
          <Text style={styles.fieldLabel}>الشركة</Text>
          <Pressable style={styles.selector} onPress={() => setShowCompanyPicker(true)}>
            <Text style={styles.selectorValue}>{selectedCompanyName}</Text>
            <Text style={styles.chevron}>⌄</Text>
          </Pressable>

          <Text style={[styles.fieldLabel, { marginTop: 17 }]}>التاريخ</Text>
          <Pressable
            style={styles.selector}
            onPress={() => {
              setCalendarMonth(startOfDay(selectedDate));
              setShowDatePicker(true);
            }}
          >
            <Text style={styles.selectorValue}>{formatDate(selectedDate)}</Text>
            <Text style={styles.calendarIcon}>▦</Text>
          </Pressable>

          <Text style={styles.filterHint}>
            {selectedCompanyId === 'all'
              ? 'سيتم إنشاء تقرير جماعي لجميع الشركات في اليوم المحدد.'
              : `سيتم عرض بيانات ${selectedCompanyName} في اليوم المحدد.`}
          </Text>
        </View>

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>تعذر تحميل بعض البيانات: {errorMessage}</Text>
            <Pressable onPress={refresh}><Text style={styles.retryText}>إعادة المحاولة</Text></Pressable>
          </View>
        ) : null}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>ملخص التقرير</Text>
          <Text style={styles.sectionDate}>{formatDate(selectedDate)}</Text>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiNumber}>{total.toLocaleString('en-US')}</Text>
            <Text style={styles.kpiLabel}>إجمالي البلاغات</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiNumber}>{workers.length.toLocaleString('en-US')}</Text>
            <Text style={styles.kpiLabel}>العاملون في الورديات</Text>
          </View>
        </View>

        <View style={styles.comparisonCard}>
          <Text style={styles.comparisonTitle}>مقارنة باليوم السابق</Text>
          <Text style={styles.comparisonValue}>
            {change === null ? 'لا توجد بيانات مقارنة' : `${change > 0 ? '+' : ''}${change.toFixed(1)}٪`}
          </Text>
          <Text style={styles.comparisonNote}>
            {previousTotal} بلاغ في {formatDate(dateKey(new Date(startOfDay(selectedDate).getTime() - 86400000)))}
            {' • '}
            {total > previousTotal ? 'ارتفاع في عدد البلاغات' : total < previousTotal ? 'انخفاض في عدد البلاغات' : 'دون تغيير'}
          </Text>
          <Text style={styles.disclaimer}>هذه مقارنة في عدد البلاغات المسجلة، وليست معدل أخطاء لكل عملية تفتيش.</Text>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>{selectedCompanyId === 'all' ? 'توزيع البلاغات على الشركات' : 'ملخص الشركة'}</Text>
          <Text style={styles.sectionDate}>{summaries.length} شركة</Text>
        </View>

        <View style={styles.listCard}>
          {summaries.length === 0 ? (
            <Text style={styles.emptyText}>لا توجد شركات نشطة مسجلة.</Text>
          ) : summaries.map((item) => (
            <View key={item.id} style={styles.companyRow}>
              <View style={styles.companyTop}>
                <Text style={styles.companyCount}>{item.count} بلاغ</Text>
                <Text style={styles.companyName}>{item.name}</Text>
              </View>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${item.share}%` }]} />
              </View>
              <Text style={styles.shareText}>{item.share.toFixed(1)}٪ من إجمالي البلاغات</Text>
            </View>
          ))}
          {selectedCompanyId === 'all' && reports.some((r) => !r.company_id && !companies.some((c) => c.name === r.company_name)) ? (
            <View style={styles.unassignedNote}>
              <Text style={styles.unassignedText}>توجد بلاغات قديمة غير مرتبطة بشركة من القائمة، وتم احتسابها ضمن الإجمالي.</Text>
            </View>
          ) : null}
          {total === 0 ? <Text style={styles.emptyText}>لا توجد بلاغات مسجلة في هذا اليوم حسب الاختيار.</Text> : null}
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>العاملون في الورديات</Text>
          <Text style={styles.sectionDate}>{workers.length} عامل</Text>
        </View>
        <View style={styles.listCard}>
          {workers.length === 0 ? (
            <Text style={styles.emptyText}>لا توجد ورديات مسجلة في هذا التاريخ.</Text>
          ) : workers.map((worker) => (
            <View key={worker.id} style={styles.workerRow}>
              <Text style={styles.workerName}>{worker.full_name || 'اسم غير متوفر'}</Text>
              <Text style={styles.workerDot}>●</Text>
            </View>
          ))}
        </View>

        <View style={styles.exportNotice}>
          <Text style={styles.exportTitle}>تصدير التقرير</Text>
          <Text style={styles.exportText}>
            إنشاء تقرير ميدان للبيانات المحددة ومشاركته كملف.
          </Text>

          <Pressable
            style={[
              styles.exportButton,
              exporting !== null && styles.exportDisabled,
            ]}
            disabled={exporting !== null}
            onPress={() => void exportReport('pptx')}
          >
            {exporting === 'pptx' ? (
              <ActivityIndicator color={COLORS.bg} />
            ) : (
              <Text style={styles.exportButtonText}>تصدير PowerPoint</Text>
            )}
          </Pressable>

          <Pressable
            style={[
              styles.exportButton,
              styles.pdfButton,
              exporting !== null && styles.exportDisabled,
            ]}
            disabled={exporting !== null}
            onPress={() => void exportReport('pdf')}
          >
            {exporting === 'pdf' ? (
              <ActivityIndicator color={COLORS.cream} />
            ) : (
              <Text style={styles.pdfButtonText}>تصدير PDF</Text>
            )}
          </Pressable>
        </View>

        <Text style={styles.footer}>ميدان • كفاءة في الميدان، تميز في الإنجاز</Text>
      </ScrollView>

      <Modal visible={showCompanyPicker} transparent animationType="fade" onRequestClose={() => setShowCompanyPicker(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setShowCompanyPicker(false)}>
          <Pressable style={styles.modalCard} onPress={() => undefined}>
            <Text style={styles.modalTitle}>اختيار الشركة</Text>
            <ScrollView style={{ maxHeight: 430 }}>
              <Pressable
                style={styles.optionRow}
                onPress={() => { setSelectedCompanyId('all'); setShowCompanyPicker(false); }}
              >
                <Text style={styles.optionText}>كل الشركات</Text>
                <Text style={styles.optionCheck}>{selectedCompanyId === 'all' ? '✓' : ''}</Text>
              </Pressable>
              {companies.map((company) => (
                <Pressable
                  key={company.id}
                  style={styles.optionRow}
                  onPress={() => { setSelectedCompanyId(company.id); setShowCompanyPicker(false); }}
                >
                  <Text style={styles.optionText}>{company.name}</Text>
                  <Text style={styles.optionCheck}>{selectedCompanyId === company.id ? '✓' : ''}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.closeButton} onPress={() => setShowCompanyPicker(false)}>
              <Text style={styles.closeButtonText}>إغلاق</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={showDatePicker} transparent animationType="fade" onRequestClose={() => setShowDatePicker(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setShowDatePicker(false)}>
          <Pressable style={styles.calendarCard} onPress={() => undefined}>
            <View style={styles.calendarHeader}>
              <Pressable onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}>
                <Text style={styles.monthArrow}>‹</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{dateLabel(calendarMonth)}</Text>
              <Pressable onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}>
                <Text style={styles.monthArrow}>›</Text>
              </Pressable>
            </View>
            <View style={styles.calendarGrid}>
              {['اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت', 'أحد'].map((day) => (
                <Text key={day} style={styles.weekDay}>{day}</Text>
              ))}
              {calendarCells.map((day, index) => {
                if (!day) return <View key={`blank-${index}`} style={styles.dayCell} />;
                const cellDate = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
                const key = dateKey(cellDate);
                const selected = key === selectedDate;
                const future = cellDate > new Date(new Date().setHours(23, 59, 59, 999));
                return (
                  <Pressable
                    key={key}
                    disabled={future}
                    style={[styles.dayCell, selected && styles.selectedDay, future && styles.disabledDay]}
                    onPress={() => { setSelectedDate(key); setShowDatePicker(false); }}
                  >
                    <Text style={[styles.dayText, selected && styles.selectedDayText, future && styles.disabledDayText]}>{day}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.closeButton} onPress={() => setShowDatePicker(false)}>
              <Text style={styles.closeButtonText}>إغلاق</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  loading: { flex: 1, backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: COLORS.cream, marginTop: 14, fontSize: 14 },
  content: { paddingHorizontal: 18, paddingBottom: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, paddingBottom: 20 },
  backButton: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  backText: { color: COLORS.gold, fontSize: 12 },
  headerText: { alignItems: 'flex-end' },
  brand: { color: COLORS.cream, fontSize: 25, fontWeight: 'bold' },
  eyebrow: { color: COLORS.gold, fontSize: 8, letterSpacing: 2, marginTop: 3 },
  intro: { alignItems: 'flex-end', marginBottom: 18 },
  title: { color: COLORS.cream, fontSize: 25, fontWeight: 'bold' },
  subtitle: { color: COLORS.muted, fontSize: 12, marginTop: 5 },
  filterCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 18 },
  fieldLabel: { color: COLORS.gold, fontSize: 12, fontWeight: 'bold', textAlign: 'right', marginBottom: 8 },
  selector: { backgroundColor: COLORS.card2, borderColor: COLORS.border, borderWidth: 1, borderRadius: 11, minHeight: 48, paddingHorizontal: 13, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  selectorValue: { color: COLORS.cream, fontSize: 13, textAlign: 'right', flex: 1 },
  chevron: { color: COLORS.gold, fontSize: 22, marginLeft: 8 },
  calendarIcon: { color: COLORS.gold, fontSize: 18, marginLeft: 8 },
  filterHint: { color: COLORS.muted, fontSize: 10, textAlign: 'right', marginTop: 12, lineHeight: 17 },
  errorCard: { backgroundColor: '#512F2D', borderColor: COLORS.red, borderWidth: 1, borderRadius: 12, padding: 13, marginBottom: 14 },
  errorText: { color: '#F3D8D3', fontSize: 12, textAlign: 'right' },
  retryText: { color: COLORS.gold, textAlign: 'right', marginTop: 8, fontWeight: 'bold' },
  sectionHeading: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, marginBottom: 10 },
  sectionTitle: { color: COLORS.cream, fontSize: 16, fontWeight: 'bold' },
  sectionDate: { color: COLORS.muted, fontSize: 10 },
  kpiRow: { flexDirection: 'row-reverse', gap: 10, marginBottom: 12 },
  kpiCard: { flex: 1, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 90 },
  kpiNumber: { color: COLORS.cream, fontSize: 25, fontWeight: 'bold', textAlign: 'right' },
  kpiLabel: { color: COLORS.muted, fontSize: 11, textAlign: 'right', marginTop: 6 },
  comparisonCard: { backgroundColor: COLORS.card2, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 15, marginBottom: 14 },
  comparisonTitle: { color: COLORS.cream, fontSize: 13, fontWeight: 'bold', textAlign: 'right' },
  comparisonValue: { color: COLORS.gold, fontSize: 24, fontWeight: 'bold', textAlign: 'right', marginTop: 8 },
  comparisonNote: { color: COLORS.muted, fontSize: 11, textAlign: 'right', marginTop: 4 },
  disclaimer: { color: COLORS.muted, fontSize: 9, textAlign: 'right', marginTop: 9 },
  listCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  companyRow: { marginBottom: 17 },
  companyTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  companyName: { color: COLORS.cream, fontSize: 12, fontWeight: 'bold', flex: 1, textAlign: 'right' },
  companyCount: { color: COLORS.gold, fontSize: 11, marginLeft: 8 },
  barTrack: { height: 8, backgroundColor: '#294F44', borderRadius: 8, overflow: 'hidden', alignItems: 'flex-end' },
  barFill: { height: 8, borderRadius: 8, backgroundColor: COLORS.gold },
  shareText: { color: COLORS.muted, fontSize: 9, textAlign: 'right', marginTop: 5 },
  emptyText: { color: COLORS.muted, fontSize: 12, textAlign: 'center', paddingVertical: 12 },
  unassignedNote: { backgroundColor: COLORS.card2, borderRadius: 9, padding: 10, marginTop: 3 },
  unassignedText: { color: COLORS.muted, fontSize: 10, textAlign: 'right', lineHeight: 16 },
  workerRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  workerName: { color: COLORS.cream, fontSize: 12 },
  workerDot: { color: COLORS.green, fontSize: 10 },
  exportNotice: { backgroundColor: COLORS.card2, borderColor: COLORS.gold, borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 5 },
  exportTitle: { color: COLORS.gold, fontSize: 13, fontWeight: 'bold', textAlign: 'right' },
  exportText: { color: COLORS.muted, fontSize: 10, textAlign: 'right', marginTop: 6, lineHeight: 17 },
  exportButton: { backgroundColor: COLORS.gold, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 13 },
  exportButtonText: { color: COLORS.bg, fontSize: 12, fontWeight: 'bold' },
  pdfButton: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.gold },
  pdfButtonText: { color: COLORS.cream, fontSize: 12, fontWeight: 'bold' },
  exportDisabled: { opacity: 0.55 },
  footer: { color: COLORS.gold, fontSize: 10, textAlign: 'center', marginTop: 22 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: COLORS.bg, borderColor: COLORS.border, borderWidth: 1, borderRadius: 18, padding: 16 },
  calendarCard: { backgroundColor: COLORS.bg, borderColor: COLORS.border, borderWidth: 1, borderRadius: 18, padding: 16 },
  modalTitle: { color: COLORS.cream, fontSize: 16, fontWeight: 'bold', textAlign: 'center', marginBottom: 12 },
  optionRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  optionText: { color: COLORS.cream, fontSize: 12, textAlign: 'right', flex: 1 },
  optionCheck: { color: COLORS.gold, fontSize: 16, marginLeft: 10 },
  closeButton: { backgroundColor: COLORS.card, borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 14 },
  closeButtonText: { color: COLORS.gold, fontWeight: 'bold', fontSize: 12 },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthArrow: { color: COLORS.gold, fontSize: 28, paddingHorizontal: 12 },
  calendarGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between' },
  weekDay: { width: '13.5%', color: COLORS.muted, textAlign: 'center', fontSize: 10, paddingVertical: 8 },
  dayCell: { width: '13.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 20, marginBottom: 4 },
  dayText: { color: COLORS.cream, fontSize: 12 },
  selectedDay: { backgroundColor: COLORS.gold },
  selectedDayText: { color: COLORS.bg, fontWeight: 'bold' },
  disabledDay: { opacity: 0.25 },
  disabledDayText: { color: COLORS.muted },
});
