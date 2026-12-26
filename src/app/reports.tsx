
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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

const BUCKET = 'maydan-report-photos';

type Report = {
  id: string;
  hotel_id: string;
  reported_by: string;
  task_id: string | null;
  company_name: string;
  category: string;
  description: string;
  severity: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  hotelName: string;
  workerName: string;
  taskTitle: string | null;
  photos: string[];
};

const severityLabels: Record<string, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'مرتفعة',
  critical: 'حرجة',
};

const statusLabels: Record<string, string> = {
  pending: 'بانتظار المراجعة',
  approved: 'معتمد',
  returned: 'معاد للعامل',
};

export default function ReportsScreen() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<
    'all' | 'pending' | 'approved' | 'returned'
  >('pending');
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [appRole, setAppRole] = useState<'management' | 'operations' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    const { data: rows, error } = await supabase
      .from('reports')
      .select(
        'id, hotel_id, reported_by, task_id, company_name, category, description, severity, status, latitude, longitude, created_at'
      )
      .order('created_at', { ascending: false });

    if (error) {
      Alert.alert('تعذر تحميل البلاغات', error.message);
      setReports([]);
      return;
    }

    const raw = rows ?? [];

    if (!raw.length) {
      setReports([]);
      return;
    }

    const hotelIds = [...new Set(raw.map((r: any) => r.hotel_id))];
    const workerIds = [...new Set(raw.map((r: any) => r.reported_by))];
    const taskIds = [
      ...new Set(raw.map((r: any) => r.task_id).filter(Boolean)),
    ] as string[];
    const reportIds = raw.map((r: any) => r.id);

    const [hotelRes, workerRes, taskRes, photoRes] = await Promise.all([
      supabase.from('hotels').select('id, name').in('id', hotelIds),
      supabase.from('profiles').select('id, full_name').in('id', workerIds),
      taskIds.length
        ? supabase.from('tasks').select('id, title').in('id', taskIds)
        : Promise.resolve({ data: [], error: null } as any),
      supabase
        .from('report_photos')
        .select('id, report_id, storage_path')
        .in('report_id', reportIds),
    ]);

    if (
      hotelRes.error ||
      workerRes.error ||
      taskRes.error ||
      photoRes.error
    ) {
      Alert.alert(
        'تعذر تحميل تفاصيل البلاغات',
        hotelRes.error?.message ||
          workerRes.error?.message ||
          taskRes.error?.message ||
          photoRes.error?.message ||
          'خطأ غير معروف'
      );
    }

    const hotels = new Map(
      (hotelRes.data ?? []).map((x: any) => [x.id, x.name])
    );
    const workers = new Map(
      (workerRes.data ?? []).map((x: any) => [x.id, x.full_name])
    );
    const tasks = new Map(
      (taskRes.data ?? []).map((x: any) => [x.id, x.title])
    );

    const photosByReport = new Map<string, string[]>();

    for (const photo of photoRes.data ?? []) {
      const { data } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(photo.storage_path, 60 * 60);

      if (data?.signedUrl) {
        const current = photosByReport.get(photo.report_id) ?? [];
        current.push(data.signedUrl);
        photosByReport.set(photo.report_id, current);
      }
    }

    setReports(
      raw.map((r: any) => ({
        ...r,
        company_name: r.company_name ?? '',
        hotelName: hotels.get(r.hotel_id) ?? 'فندق غير معروف',
        workerName: workers.get(r.reported_by) ?? 'عامل غير معروف',
        taskTitle: r.task_id
          ? tasks.get(r.task_id) ?? 'مهمة غير معروفة'
          : null,
        photos: photosByReport.get(r.id) ?? [],
      }))
    );
  }, []);

  useEffect(() => {
    let alive = true;

    const initialize = async () => {
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();

        if (authError || !authData.user) {
          router.replace('/login');
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('app_role, approval_status')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (
          profileError ||
          !profile ||
          profile.approval_status !== 'approved' ||
          !['management', 'operations'].includes(profile.app_role)
        ) {
          Alert.alert('غير مصرح', 'مراجعة البلاغات متاحة للإدارة والتشغيل فقط.');
          router.replace('/dashboard');
          return;
        }

        if (!alive) return;
        setAppRole(profile.app_role as 'management' | 'operations');
        await loadReports();
      } catch (error) {
        Alert.alert(
          'تعذر تحميل البلاغات',
          error instanceof Error ? error.message : 'حدث خطأ غير متوقع.'
        );
      } finally {
        if (alive) setLoading(false);
      }
    };

    void initialize();
    return () => {
      alive = false;
    };
  }, [loadReports]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadReports();
    setRefreshing(false);
  };

  const updateStatus = (
    reportId: string,
    nextStatus: 'approved' | 'returned'
  ) => {
    const heading =
      nextStatus === 'approved' ? 'اعتماد البلاغ' : 'إرجاع البلاغ';

    const message =
      nextStatus === 'approved'
        ? 'هل تريدين اعتماد هذا البلاغ؟'
        : 'هل تريدين إرجاع هذا البلاغ للعامل؟';

    Alert.alert(heading, message, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تأكيد',
        onPress: () => {
          void saveStatus(reportId, nextStatus);
        },
      },
    ]);
  };

  const saveStatus = async (
    reportId: string,
    nextStatus: 'approved' | 'returned'
  ) => {
    setBusyId(reportId);

    const { data: authData } = await supabase.auth.getUser();

    const { error } = await supabase
      .from('reports')
      .update({
        status: nextStatus,
        reviewed_by: authData.user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', reportId);

    setBusyId(null);

    if (error) {
      Alert.alert('تعذر تحديث البلاغ', error.message);
      return;
    }

    Alert.alert(
      'تم التحديث',
      nextStatus === 'approved'
        ? 'تم اعتماد البلاغ.'
        : 'تم إرجاع البلاغ للعامل.'
    );

    await loadReports();
  };

  const confirmDeleteReport = (report: Report) => {
    if (appRole !== 'management' || deletingId !== null) return;

    Alert.alert(
      'حذف نهائي للبلاغ',
      `هل أنتِ متأكدة من حذف بلاغ «${report.category}» نهائيًا؟\\n\\nسيتم حذف البلاغ وصوره المرفقة، ولا يمكن التراجع عن العملية.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف نهائي',
          style: 'destructive',
          onPress: () => {
            void deleteReport(report.id);
          },
        },
      ]
    );
  };

  const deleteReport = async (reportId: string) => {
    if (appRole !== 'management' || deletingId !== null) return;

    setDeletingId(reportId);
    try {
      const { data, error } = await supabase.functions.invoke('delete-report', {
        body: { reportId },
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'تعذر حذف البلاغ.');
      }

      setReports((current) => current.filter((report) => report.id !== reportId));
      Alert.alert('تم الحذف', 'تم حذف البلاغ وصوره نهائيًا.');
    } catch (error) {
      Alert.alert(
        'تعذر حذف البلاغ',
        error instanceof Error ? error.message : 'حدث خطأ أثناء حذف البلاغ.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const visibleReports = reports.filter(
    (r) => filter === 'all' || r.status === filter
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backText}>رجوع</Text>
        </Pressable>

        <View style={styles.headerTitle}>
          <Text style={styles.brand}>مَيدان</Text>
          <Text style={styles.title}>مراجعة البلاغات</Text>
        </View>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          إجمالي البلاغات: {reports.length}
        </Text>
        <Text style={styles.summaryText}>
          بانتظار المراجعة:{' '}
          {reports.filter((r) => r.status === 'pending').length}
        </Text>
      </View>

      <View style={styles.filters}>
        {(
          [
            ['pending', 'بانتظار المراجعة'],
            ['all', 'الكل'],
            ['approved', 'معتمد'],
            ['returned', 'معاد'],
          ] as const
        ).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => setFilter(value)}
            style={[
              styles.filterButton,
              filter === value && styles.filterSelected,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                filter === value && styles.filterTextSelected,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#D5B979" />
          <Text style={styles.muted}>جارٍ تحميل البلاغات...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#D5B979"
            />
          }
        >
          {visibleReports.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>لا توجد بلاغات هنا</Text>
              <Text style={styles.muted}>
                اسحبي الشاشة للأسفل لتحديث القائمة.
              </Text>
            </View>
          ) : (
            visibleReports.map((report) => (
              <View key={report.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.severity}>
                    {severityLabels[report.severity] ?? report.severity}
                  </Text>
                  <Text style={styles.status}>
                    {statusLabels[report.status] ?? report.status}
                  </Text>
                </View>

                <Text style={styles.category}>{report.category}</Text>

                <Text style={styles.detail}>
                  الفندق: {report.hotelName}
                </Text>

                <Text style={styles.detail}>
                  الشركة: {report.company_name || 'غير محدد'}
                </Text>

                <Text style={styles.detail}>
                  العامل: {report.workerName}
                </Text>

                <Text style={styles.detail}>
                  المهمة: {report.taskTitle ?? 'بلاغ استكشافي بدون مهمة'}
                </Text>

                <Text style={styles.detail}>
                  التاريخ:{' '}
                  {new Date(report.created_at).toLocaleString('ar-SA')}
                </Text>

                <Text style={styles.description}>
                  {report.description}
                </Text>

                {report.photos.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.photoRow}
                  >
                    {report.photos.map((uri, index) => (
                      <Pressable
                        key={`${report.id}-${index}`}
                        onPress={() => setSelectedPhoto(uri)}
                        accessibilityRole="button"
                        accessibilityLabel={`تكبير الصورة ${index + 1}`}
                      >
                        <Image source={{ uri }} style={styles.photo} />
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={styles.muted}>لا توجد صور مرفقة.</Text>
                )}

                {report.latitude != null &&
                report.longitude != null ? (
                  <Text style={styles.location}>
                    الموقع: {report.latitude.toFixed(5)},{' '}
                    {report.longitude.toFixed(5)}
                  </Text>
                ) : null}

                {report.status === 'pending' ? (
                  <View style={styles.actions}>
                    <Pressable
                      disabled={busyId === report.id}
                      onPress={() =>
                        updateStatus(report.id, 'returned')
                      }
                      style={[
                        styles.returnButton,
                        busyId === report.id && styles.disabled,
                      ]}
                    >
                      <Text style={styles.returnText}>
                        إرجاع للعامل
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={busyId === report.id}
                      onPress={() =>
                        updateStatus(report.id, 'approved')
                      }
                      style={[
                        styles.approveButton,
                        busyId === report.id && styles.disabled,
                      ]}
                    >
                      <Text style={styles.approveText}>
                        {busyId === report.id
                          ? 'جارٍ التحديث...'
                          : 'اعتماد البلاغ'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {appRole === 'management' ? (
                  <Pressable
                    disabled={deletingId === report.id || deletingId !== null}
                    onPress={() => confirmDeleteReport(report)}
                    style={[
                      styles.deleteButton,
                      deletingId !== null && styles.disabled,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="حذف البلاغ نهائيًا"
                  >
                    {deletingId === report.id ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.deleteText}>حذف البلاغ نهائيًا</Text>
                    )}
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      )}

      <Modal
        visible={selectedPhoto !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSelectedPhoto(null)}
      >
        <View style={styles.imageViewer}>
          <Pressable
            style={styles.imageViewerBackdrop}
            onPress={() => setSelectedPhoto(null)}
          />
          {selectedPhoto ? (
            <Image
              source={{ uri: selectedPhoto }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          ) : null}
          <Pressable
            onPress={() => setSelectedPhoto(null)}
            style={styles.closeImageButton}
            accessibilityRole="button"
            accessibilityLabel="إغلاق الصورة"
          >
            <Text style={styles.closeImageText}>إغلاق ✕</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  backButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  backText: { color: '#D5B979', fontSize: 13 },
  headerTitle: { alignItems: 'flex-end' },
  brand: { color: '#D5B979', fontSize: 13 },
  title: {
    color: '#F3F0E7',
    fontSize: 23,
    fontWeight: 'bold',
    marginTop: 4,
  },
  summary: {
    backgroundColor: '#194A40',
    borderRadius: 13,
    padding: 14,
    marginBottom: 12,
    gap: 6,
  },
  summaryText: {
    color: '#F3F0E7',
    textAlign: 'right',
    fontSize: 13,
  },
  filters: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 10,
  },
  filterButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  filterSelected: { backgroundColor: '#D5B979' },
  filterText: { color: '#D5B979', fontSize: 11 },
  filterTextSelected: {
    color: '#103D35',
    fontWeight: 'bold',
  },
  list: { paddingBottom: 35, gap: 12 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    backgroundColor: '#194A40',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: {
    color: '#F3F0E7',
    fontSize: 17,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  card: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 15,
    padding: 15,
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  severity: {
    color: '#D5B979',
    fontWeight: 'bold',
    fontSize: 12,
  },
  status: { color: '#F3F0E7', fontSize: 11 },
  category: {
    color: '#F3F0E7',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  detail: {
    color: '#C5D1CB',
    fontSize: 13,
    textAlign: 'right',
  },
  description: {
    color: '#F3F0E7',
    fontSize: 14,
    lineHeight: 23,
    textAlign: 'right',
    backgroundColor: '#123F36',
    borderRadius: 10,
    padding: 11,
  },
  muted: {
    color: '#A9BCB3',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
  photoRow: {
    flexDirection: 'row-reverse',
    gap: 8,
    paddingVertical: 5,
  },
  photo: {
    width: 116,
    height: 116,
    borderRadius: 10,
    backgroundColor: '#123F36',
  },
  imageViewer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageViewerBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.96)',
  },
  fullImage: {
    width: '100%',
    height: '82%',
  },
  closeImageButton: {
    position: 'absolute',
    top: 55,
    right: 22,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 22,
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#D5B979',
  },
  closeImageText: {
    color: '#F3F0E7',
    fontSize: 14,
    fontWeight: 'bold',
  },
  location: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row-reverse',
    gap: 8,
    marginTop: 8,
  },
  approveButton: {
    flex: 1,
    backgroundColor: '#D5B979',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  approveText: {
    color: '#103D35',
    fontWeight: 'bold',
    fontSize: 13,
  },
  returnButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  returnText: {
    color: '#D5B979',
    fontWeight: 'bold',
    fontSize: 13,
  },
  deleteButton: {
    marginTop: 5,
    borderWidth: 1,
    borderColor: '#D96C68',
    backgroundColor: 'rgba(217,108,104,0.12)',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  deleteText: {
    color: '#FF9A94',
    fontSize: 13,
    fontWeight: 'bold',
  },
  disabled: { opacity: 0.5 },
});
