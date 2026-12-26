
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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

type Worker = { id: string; full_name: string };
type Hotel = { id: string; name: string };
type Company = { id: string; name: string };

const priorities = [
  { value: 'low', label: 'منخفضة' },
  { value: 'normal', label: 'متوسطة' },
  { value: 'high', label: 'مرتفعة' },
  { value: 'urgent', label: 'عاجلة' },
] as const;

export default function AssignTaskScreen() {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [workerId, setWorkerId] = useState('');
  const [hotelId, setHotelId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [dueDate, setDueDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'worker' | 'hotel' | 'company' | null>(null);

  useEffect(() => {
    const loadOptions = async () => {
      const [workerResult, hotelResult, companyResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name')
          .eq('app_role', 'field_worker')
          .eq('approval_status', 'approved')
          .order('full_name'),
        supabase
          .from('hotels')
          .select('id, name')
          .eq('status', 'active')
          .order('name'),
        supabase
          .from('companies')
          .select('id, name')
          .eq('status', 'active')
          .order('name'),
      ]);

      if (workerResult.error || hotelResult.error || companyResult.error) {
        setLoadError(
          workerResult.error?.message ||
          hotelResult.error?.message ||
          companyResult.error?.message ||
          'تعذر تحميل البيانات.'
        );
      } else {
        setWorkers(workerResult.data ?? []);
        setHotels(hotelResult.data ?? []);
        setCompanies(companyResult.data ?? []);
      }

      setLoading(false);
    };

    void loadOptions();
  }, []);

  const handleAssign = async () => {
    if (!workerId || !hotelId || !companyId || !title.trim()) {
      Alert.alert(
        'بيانات ناقصة',
        'اختاري العامل والفندق والشركة، واكتبي عنوان المهمة.'
      );
      return;
    }

    let dueAt: string | null = null;

    if (dueDate.trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())) {
        Alert.alert(
          'صيغة التاريخ غير صحيحة',
          'اكتبي التاريخ بهذا الشكل: 2026-12-20'
        );
        return;
      }

      const parsedDate = new Date(`${dueDate.trim()}T23:59:59`);

      if (Number.isNaN(parsedDate.getTime())) {
        Alert.alert('تاريخ غير صحيح', 'راجعي التاريخ وأعيدي المحاولة.');
        return;
      }

      dueAt = parsedDate.toISOString();
    }

    setSaving(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        Alert.alert(
          'انتهت الجلسة',
          'سجّل الدخول مرة أخرى ثم أعيد المحاولة.'
        );
        return;
      }

      const { error } = await supabase.from('tasks').insert({
        hotel_id: hotelId,
        company_id: companyId,
        company_name: companies.find((company) => company.id === companyId)?.name ?? null,
        assigned_to: workerId,
        title: title.trim(),
        description: description.trim() || null,
        priority,
        status: 'pending',
        due_at: dueAt,
        created_by: authData.user.id,
      });

      if (error) {
        Alert.alert('تعذر إنشاء المهمة', error.message);
        return;
      }

      Alert.alert(
        'تم تكليف العامل بالمهمة',
        'حُفظت المهمة واسم الشركة، وستظهر في صفحة مهامي لدى العامل.',
        [{ text: 'حسنًا', onPress: () => router.back() }]
      );
    } catch (error) {
      Alert.alert(
        'حدث خطأ',
        error instanceof Error ? error.message : 'تعذر الاتصال بالخادم.'
      );
    } finally {
      setSaving(false);
    }
  };

  const renderDropdown = (
    kind: 'worker' | 'hotel' | 'company',
    items: { id: string; name?: string; full_name?: string }[],
    selected: string,
    onSelect: (id: string) => void,
    placeholder: string
  ) => {
    const isOpen = openDropdown === kind;
    const selectedItem = items.find((item) => item.id === selected);
    const getLabel = (item: { name?: string; full_name?: string }) => item.name ?? item.full_name ?? 'بدون اسم';

    return (
      <View style={styles.dropdownContainer}>
        <Pressable
          onPress={() => setOpenDropdown(isOpen ? null : kind)}
          style={styles.dropdownTrigger}
        >
          <Text style={styles.dropdownArrow}>{isOpen ? '⌃' : '⌄'}</Text>
          <Text style={[styles.dropdownValue, !selectedItem && styles.dropdownPlaceholder]}>
            {selectedItem ? getLabel(selectedItem) : placeholder}
          </Text>
        </Pressable>
        {isOpen && (
          <View style={styles.dropdownList}>
            <ScrollView nestedScrollEnabled style={styles.dropdownScroll} keyboardShouldPersistTaps="handled">
              {items.map((item) => {
                const active = selected === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      onSelect(item.id);
                      setOpenDropdown(null);
                    }}
                    style={[styles.dropdownItem, active && styles.dropdownItemSelected]}
                  >
                    <Text style={[styles.dropdownItemText, active && styles.dropdownItemTextSelected]}>
                      {getLabel(item)}{active ? '  ✓' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>
    );
  };



  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>رجوع</Text>
          </Pressable>

          <View style={styles.headerText}>
            <Text style={styles.brand}>مَيدان</Text>
            <Text style={styles.pageTitle}>تكليف بمهمة</Text>
          </View>
        </View>

        <Text style={styles.intro}>
          اختاري العامل والفندق، ثم أدخلي تفاصيل المهمة لإرسالها إلى العامل الميداني.
        </Text>

        {loading ? (
          <ActivityIndicator
            size="large"
            color="#D5B979"
            style={styles.loader}
          />
        ) : loadError ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{loadError}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.label}>العامل الميداني</Text>
            {workers.length ? (
              renderDropdown('worker', workers, workerId, setWorkerId, 'اختاري العامل')
            ) : (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>
                  لا يوجد عاملون ميدانيون معتمدون.
                </Text>
              </View>
            )}

            <Text style={styles.label}>الفندق</Text>
            {hotels.length ? (
              renderDropdown('hotel', hotels, hotelId, setHotelId, 'اختاري الفندق')
            ) : (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>
                  لا توجد فنادق نشطة مسجلة.
                </Text>
              </View>
            )}

            <Text style={styles.label}>الشركة *</Text>
            {companies.length ? (
              renderDropdown('company', companies, companyId, setCompanyId, 'اختاري الشركة')
            ) : (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>لا توجد شركات نشطة مسجلة.</Text>
              </View>
            )}

            <Text style={styles.label}>عنوان المهمة</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder=""
              placeholderTextColor="#82958C"
              textAlign="right"
            />

            <Text style={styles.label}>وصف المهمة (اختياري)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={description}
              onChangeText={setDescription}
              placeholder="اكتبي التعليمات والتفاصيل المطلوبة..."
              placeholderTextColor="#82958C"
              textAlign="right"
              multiline
              textAlignVertical="top"
            />

            <Text style={styles.label}>الأولوية</Text>
            <View style={styles.options}>
              {priorities.map((item) => (
                <Pressable
                  key={item.value}
                  onPress={() => setPriority(item.value)}
                  style={[
                    styles.option,
                    priority === item.value && styles.optionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      priority === item.value && styles.optionTextSelected,
                    ]}
                  >
                    {item.label}
                    {priority === item.value ? ' ✓' : ''}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>الموعد النهائي (اختياري)</Text>
            <TextInput
              style={styles.input}
              value={dueDate}
              onChangeText={setDueDate}
              placeholder="YYYY-MM-DD مثال: 2026-12-20"
              placeholderTextColor="#82958C"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              textAlign="right"
            />

            <Pressable
              onPress={handleAssign}
              disabled={saving || !workers.length || !hotels.length || !companies.length}
              style={[
                styles.submitButton,
                saving && styles.disabledButton,
              ]}
            >
              <Text style={styles.submitText}>
                {saving ? 'جارٍ حفظ المهمة...' : 'إرسال التكليف'}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#103D35' },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 18,
  },
  backButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  backText: { color: '#D5B979', fontSize: 13 },
  headerText: { alignItems: 'flex-end' },
  brand: { color: '#D5B979', fontSize: 13 },
  pageTitle: {
    color: '#F3F0E7',
    fontSize: 23,
    fontWeight: 'bold',
    marginTop: 4,
  },
  intro: {
    color: '#C5D1CB',
    fontSize: 13,
    lineHeight: 23,
    textAlign: 'right',
    marginTop: 10,
    marginBottom: 18,
  },
  label: {
    color: '#D5B979',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'right',
    marginTop: 18,
    marginBottom: 9,
  },
  options: { gap: 8 },
  dropdownContainer: { marginBottom: 2 },
  dropdownTrigger: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#194A40',
  },
  dropdownArrow: { color: '#D5B979', fontSize: 22, paddingHorizontal: 4 },
  dropdownValue: { color: '#F3F0E7', fontSize: 14, textAlign: 'right', flex: 1 },
  dropdownPlaceholder: { color: '#A9BDB4' },
  dropdownList: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 11,
    backgroundColor: '#194A40',
    overflow: 'hidden',
  },
  dropdownScroll: { maxHeight: 220 },
  dropdownItem: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#42665B' },
  dropdownItemSelected: { backgroundColor: '#D5B979' },
  dropdownItemText: { color: '#F3F0E7', fontSize: 14, textAlign: 'right' },
  dropdownItemTextSelected: { color: '#103D35', fontWeight: 'bold' },
  option: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  optionSelected: { backgroundColor: '#D5B979' },
  optionText: {
    color: '#D5B979',
    fontSize: 14,
    textAlign: 'right',
  },
  optionTextSelected: {
    color: '#103D35',
    fontWeight: 'bold',
  },
  input: {
    backgroundColor: '#F3F0E7',
    borderRadius: 11,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#103D35',
    fontSize: 14,
  },
  textArea: { minHeight: 110 },
  notice: {
    backgroundColor: '#194A40',
    borderColor: '#42665B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 15,
  },
  noticeText: {
    color: '#F3F0E7',
    textAlign: 'right',
    lineHeight: 22,
  },
  submitButton: {
    backgroundColor: '#D5B979',
    borderRadius: 13,
    paddingVertical: 17,
    alignItems: 'center',
    marginTop: 28,
  },
  disabledButton: { opacity: 0.55 },
  submitText: {
    color: '#103D35',
    fontSize: 16,
    fontWeight: 'bold',
  },
  loader: { marginTop: 35 },
});
