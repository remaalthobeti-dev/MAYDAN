
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Task = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  due_at: string | null;
  hotel_id: string | null;
  assigned_to: string | null;
  company_name: string | null;
};

type Hotel = {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
};

type Worker = { id: string; full_name: string | null };

type LocationUpdate = {
  worker_id: string;
  latitude: number;
  longitude: number;
  recorded_at: string;
};

type TaskView = Task & {
  hotelName: string;
  workerName: string;
  distanceKm: number | null;
  locationAgeMinutes: number | null;
  arrived: boolean;
  routeEtaMinutes: number | null;
  routeDistanceKm: number | null;
};

const CLOSED_STATUSES = ['approved', 'cancelled'];

function distanceInMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters: number) {
  return meters < 1000
    ? `${Math.round(meters)} متر`
    : `${(meters / 1000).toFixed(1)} كم`;
}

function formatDate(value: string | null) {
  if (!value) return 'غير محدد';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'غير محدد';
  return date.toLocaleString('ar-SA', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TasksScreen() {
  const [tasks, setTasks] = useState<TaskView[]>([]);
  const [filter, setFilter] = useState<'active' | 'closed'>('active');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadTasks = useCallback(async () => {
    setError('');
    try {
      const [taskResult, hotelResult, workerResult, locationResult] =
        await Promise.all([
          supabase
            .from('tasks')
            .select('id, title, description, status, due_at, hotel_id, assigned_to, company_name')
            .order('created_at', { ascending: false }),
          supabase
            .from('hotels')
            .select('id, name, latitude, longitude'),
          supabase
            .from('profiles')
            .select('id, full_name')
            .eq('app_role', 'field_worker'),
          supabase
            .from('location_updates')
            .select('worker_id, latitude, longitude, recorded_at')
            .order('recorded_at', { ascending: false }),
        ]);

      const firstError =
        taskResult.error ||
        hotelResult.error ||
        workerResult.error ||
        locationResult.error;

      if (firstError) throw firstError;

      const hotels = new Map<string, Hotel>(
        (hotelResult.data ?? []).map((hotel) => [hotel.id, hotel as Hotel])
      );

      const workers = new Map<string, Worker>(
        (workerResult.data ?? []).map((worker) => [worker.id, worker as Worker])
      );

      // نتائج المواقع مرتبة من الأحدث إلى الأقدم.
      const latestLocations = new Map<string, LocationUpdate>();

      for (const item of (locationResult.data ?? []) as LocationUpdate[]) {
        if (!latestLocations.has(item.worker_id)) {
          latestLocations.set(item.worker_id, item);
        }
      }

      const now = Date.now();

      const mapped: TaskView[] = (taskResult.data ?? []).map((task) => {
        const hotel = task.hotel_id ? hotels.get(task.hotel_id) : undefined;
        const location = task.assigned_to
          ? latestLocations.get(task.assigned_to)
          : undefined;

        let distanceKm: number | null = null;
        let locationAgeMinutes: number | null = null;
        let arrived = false;

        if (
          hotel?.latitude !== null &&
          hotel?.latitude !== undefined &&
          hotel?.longitude !== null &&
          hotel?.longitude !== undefined &&
          location
        ) {
          const meters = distanceInMeters(
            Number(location.latitude),
            Number(location.longitude),
            Number(hotel.latitude),
            Number(hotel.longitude)
          );

          distanceKm = meters / 1000;

          locationAgeMinutes = Math.max(
            0,
            Math.round((now - new Date(location.recorded_at).getTime()) / 60000)
          );

          // لا نؤكد الوصول إلا إذا كان الموقع حديثًا (آخر 15 دقيقة).
          arrived = meters <= 100 && locationAgeMinutes <= 15;
        }

        return {
          ...task,
          company_name: task.company_name ?? null,
          hotelName: hotel?.name ?? 'لم يُحدد فندق',
          workerName: task.assigned_to
            ? workers.get(task.assigned_to)?.full_name || 'عامل غير معروف'
            : 'غير مسندة',
          distanceKm,
          locationAgeMinutes,
          arrived,
          routeEtaMinutes: null,
          routeDistanceKm: null,
        };
      });

      // احسب مسار القيادة مرة واحدة لكل عامل/فندق لتجنب تكرار الطلبات.
      const routePairs = new Map<
        string,
        {
          origin: { latitude: number; longitude: number };
          destination: { latitude: number; longitude: number };
        }
      >();

      for (const task of mapped) {
        const hotel = task.hotel_id ? hotels.get(task.hotel_id) : undefined;
        const location = task.assigned_to
          ? latestLocations.get(task.assigned_to)
          : undefined;

        if (
          !task.arrived &&
          task.locationAgeMinutes !== null &&
          task.locationAgeMinutes <= 15 &&
          hotel?.latitude !== null &&
          hotel?.latitude !== undefined &&
          hotel?.longitude !== null &&
          hotel?.longitude !== undefined &&
          location
        ) {
          const key = `${task.assigned_to}:${task.hotel_id}`;

          if (!routePairs.has(key)) {
            routePairs.set(key, {
              origin: {
                latitude: Number(location.latitude),
                longitude: Number(location.longitude),
              },
              destination: {
                latitude: Number(hotel.latitude),
                longitude: Number(hotel.longitude),
              },
            });
          }
        }
      }

      const routeResults = new Map<
        string,
        { etaMinutes: number; distanceKm: number }
      >();

      await Promise.all(
        Array.from(routePairs.entries()).map(async ([key, points]) => {
          const { data, error } = await supabase.functions.invoke(
            'estimate-route-eta',
            { body: points }
          );

          if (
            !error &&
            data &&
            Number.isFinite(data.duration_minutes) &&
            Number.isFinite(data.distance_km)
          ) {
            routeResults.set(key, {
              etaMinutes: data.duration_minutes,
              distanceKm: data.distance_km,
            });
          } else if (error) {
            console.warn('تعذر حساب وقت الوصول:', error.message);
          } else if (data?.error) {
            console.warn('تعذر حساب وقت الوصول:', data.error);
          }
        })
      );

      const tasksWithRoutes = mapped.map((task) => {
        const key = `${task.assigned_to}:${task.hotel_id}`;
        const route = routeResults.get(key);

        return {
          ...task,
          routeEtaMinutes: route?.etaMinutes ?? null,
          routeDistanceKm: route?.distanceKm ?? null,
        };
      });

      setTasks(tasksWithRoutes);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'تعذر تحميل المهام حاليًا.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTasks();
    }, [loadTasks])
  );

  const visibleTasks = tasks.filter((task) =>
    filter === 'closed'
      ? CLOSED_STATUSES.includes(task.status)
      : !CLOSED_STATUSES.includes(task.status)
  );

  const getStatusLabel = (status: string) => {
    if (status === 'approved') return 'مغلقة ومعتمدة';
    if (status === 'cancelled') return 'ملغاة';
    if (status === 'in_progress') return 'قيد التنفيذ';
    if (status === 'submitted') return 'بانتظار المراجعة';
    if (status === 'returned') return 'معادة للعامل';
    return 'بانتظار التنفيذ';
  };

  const refresh = () => {
    setRefreshing(true);
    void loadTasks();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>رجوع</Text>
        </Pressable>

        <View style={styles.headerTitle}>
          <Text style={styles.brand}>مَيدان</Text>
          <Text style={styles.pageTitle}>المهام</Text>
        </View>
      </View>

      <Pressable
        style={styles.assignButton}
        onPress={() => router.push('/assign-task')}
      >
        <Text style={styles.assignButtonText}>＋ تكليف بمهمة</Text>
      </Pressable>

      <View style={styles.filters}>
        <Pressable
          onPress={() => setFilter('active')}
          style={[styles.filterButton, filter === 'active' && styles.filterActive]}
        >
          <Text style={[styles.filterText, filter === 'active' && styles.filterTextActive]}>
            فعّالة ({tasks.filter((task) => !CLOSED_STATUSES.includes(task.status)).length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setFilter('closed')}
          style={[styles.filterButton, filter === 'closed' && styles.filterActive]}
        >
          <Text style={[styles.filterText, filter === 'closed' && styles.filterTextActive]}>
            مغلقة ({tasks.filter((task) => CLOSED_STATUSES.includes(task.status)).length})
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor="#D5B979"
          />
        }
      >
        {loading ? (
          <ActivityIndicator size="large" color="#D5B979" style={styles.loader} />
        ) : error ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable onPress={loadTasks} style={styles.retryButton}>
              <Text style={styles.retryText}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        ) : visibleTasks.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {filter === 'active'
                ? 'لا توجد مهام فعّالة حاليًا.'
                : 'لا توجد مهام مغلقة حتى الآن.'}
            </Text>
          </View>
        ) : (
          visibleTasks.map((task) => (
            <View key={task.id} style={styles.taskCard}>
              <View style={styles.taskTop}>
                <Text style={styles.taskTitle}>{task.title}</Text>

                <View
                  style={[
                    styles.statusPill,
                    CLOSED_STATUSES.includes(task.status)
                      ? styles.closedPill
                      : styles.activePill,
                  ]}
                >
                  <Text style={styles.statusText}>
                    {getStatusLabel(task.status)}
                  </Text>
                </View>
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.detailValue}>{task.hotelName}</Text>
                <Text style={styles.detailLabel}>الفندق</Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.detailValue}>
                  {task.company_name?.trim() || 'غير محدد'}
                </Text>
                <Text style={styles.detailLabel}>الشركة</Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.detailValue}>{task.workerName}</Text>
                <Text style={styles.detailLabel}>العامل المكلّف</Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.detailValue}>{formatDate(task.due_at)}</Text>
                <Text style={styles.detailLabel}>الموعد النهائي</Text>
              </View>

              {task.arrived ? (
                <View style={styles.arrivalBox}>
                  <Text style={styles.arrivalText}>✓ تم الوصول إلى موقع المهمة</Text>
                </View>
              ) : task.distanceKm !== null ? (
                <View style={styles.locationBox}>
                  <Text style={styles.locationTitle}>
                    يبعد العامل عن الفندق {formatDistance(task.distanceKm * 1000)}
                  </Text>

                  <Text style={styles.locationHint}>
                    آخر تحديث للموقع منذ {task.locationAgeMinutes ?? '—'} دقيقة
                  </Text>

                  {task.routeEtaMinutes !== null ? (
                    <>
                      <Text style={styles.routeEta}>
                        وقت الوصول المتوقع: {task.routeEtaMinutes} دقيقة
                      </Text>
                      <Text style={styles.locationHint}>
                        مسافة الطريق: {formatDistance(task.routeDistanceKm! * 1000)}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.locationDisclaimer}>
                      تعذر حساب وقت الطريق الآن. تأكدي من إعداد مفتاح خدمة الطرق وتوفّر الموقع الحديث.
                    </Text>
                  )}
                </View>
              ) : (
                <View style={styles.locationBox}>
                  <Text style={styles.locationHint}>
                    لا تتوفر إحداثيات حديثة للعامل أو موقع الفندق.
                  </Text>
                </View>
              )}

              {task.description ? (
                <Text style={styles.description}>{task.description}</Text>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#103D35', paddingHorizontal: 18 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
  },
  headerTitle: { alignItems: 'flex-end' },
  brand: { color: '#D5B979', fontSize: 13 },
  pageTitle: { color: '#F3F0E7', fontSize: 23, fontWeight: 'bold', marginTop: 4 },
  backButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  backText: { color: '#D5B979', fontSize: 13 },
  assignButton: {
    backgroundColor: '#D5B979',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 13,
  },
  assignButtonText: { color: '#103D35', fontSize: 15, fontWeight: 'bold' },
  filters: { flexDirection: 'row-reverse', gap: 9, marginBottom: 12 },
  filterButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#547267',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  filterActive: { backgroundColor: '#D5B979', borderColor: '#D5B979' },
  filterText: { color: '#D5B979', fontSize: 13, fontWeight: '600' },
  filterTextActive: { color: '#103D35' },
  content: { paddingBottom: 35 },
  taskCard: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 15,
    padding: 15,
    marginBottom: 12,
  },
  taskTop: { gap: 10, alignItems: 'flex-end', marginBottom: 13 },
  taskTitle: { color: '#F3F0E7', fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  statusPill: { borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 },
  activePill: { backgroundColor: '#365F50' },
  closedPill: { backgroundColor: '#6B674A' },
  statusText: { color: '#F3F0E7', fontSize: 11, fontWeight: '600' },
  detailRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: '#315D51',
  },
  detailLabel: { color: '#AFC4BA', fontSize: 12 },
  detailValue: { color: '#F3F0E7', fontSize: 12, textAlign: 'left', flex: 1 },
  arrivalBox: {
    backgroundColor: '#1D5A45',
    borderRadius: 10,
    padding: 11,
    marginTop: 10,
  },
  arrivalText: { color: '#A8E0BD', textAlign: 'right', fontWeight: 'bold', fontSize: 13 },
  locationBox: {
    backgroundColor: '#123A32',
    borderRadius: 10,
    padding: 11,
    marginTop: 10,
  },
  locationTitle: { color: '#E8D7A9', fontSize: 12, textAlign: 'right', fontWeight: '600' },
  locationHint: { color: '#AFC4BA', fontSize: 11, textAlign: 'right', marginTop: 5 },
  locationDisclaimer: { color: '#91A99F', fontSize: 10, textAlign: 'right', marginTop: 5, lineHeight: 17 },
  routeEta: { color: '#A8E0BD', fontSize: 14, textAlign: 'right', fontWeight: 'bold', marginTop: 8 },
  description: { color: '#C5D1CB', fontSize: 12, lineHeight: 20, textAlign: 'right', marginTop: 12 },
  emptyCard: {
    backgroundColor: '#194A40',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#42665B',
    padding: 20,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyText: { color: '#C5D1CB', textAlign: 'center', fontSize: 13, lineHeight: 22 },
  retryButton: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 9,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  retryText: { color: '#D5B979', fontSize: 12 },
  loader: { marginTop: 30 },
});
