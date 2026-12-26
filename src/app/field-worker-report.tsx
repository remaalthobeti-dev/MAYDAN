
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, TextInput, View } from 'react-native';
import { Action, Busy, C, Card, Empty, Page, s, Txt } from '../components/FieldWorkerUI';
import { supabase } from '../lib/supabase';

type Hotel = { id: string; name: string };
type Task = { id: string; title: string };
type Company = { id: string; name: string };
type SelectedPhoto = { uri: string; mimeType: string; fileName: string };

const BUCKET = 'maydan-report-photos';
const MAX_PHOTOS = 5;
const MAX_SIZE_MB = 5;

export default function FieldWorkerReport() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [hotelId, setHotelId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [taskId, setTaskId] = useState<string | null>(null);
  const [category, setCategory] = useState('ملاحظة عامة');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'hotel' | 'company' | null>(null);

  useEffect(() => {
    const load = async () => {
      const [{ data: hs }, { data: user }, { data: cs, error: companyError }] = await Promise.all([
        supabase.from('hotels').select('id,name').eq('status', 'active').order('name'),
        supabase.auth.getUser(),
        supabase.from('companies').select('id,name').eq('status', 'active').order('name'),
      ]);
      setHotels((hs ?? []) as Hotel[]);
      if (companyError) Alert.alert('تعذر تحميل الشركات', companyError.message);
      setCompanies((cs ?? []) as Company[]);
      if (user.user) {
        const { data: ts } = await supabase.from('tasks').select('id,title')
          .eq('assigned_to', user.user.id).in('status', ['pending', 'in_progress', 'returned']).order('created_at', { ascending: false });
        setTasks((ts ?? []) as Task[]);
      }
      setBusy(false);
    };
    void load();
  }, []);

  const renderDropdown = (
    kind: 'hotel' | 'company',
    items: { id: string; name: string }[],
    selected: string,
    onSelect: (id: string) => void,
    placeholder: string
  ) => {
    const isOpen = openDropdown === kind;
    const selectedItem = items.find((item) => item.id === selected);

    return (
      <View style={{ gap: 6 }}>
        <Action
          title={`${selectedItem?.name ?? placeholder}  ${isOpen ? '⌃' : '⌄'}`}
          secondary={!selectedItem}
          onPress={() => setOpenDropdown(isOpen ? null : kind)}
          disabled={saving}
        />
        {isOpen && (
          <Card>
            <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
              {items.map((item) => {
                const active = selected === item.id;
                return (
                  <Action
                    key={item.id}
                    title={`${active ? '✓ ' : ''}${item.name}`}
                    secondary={!active}
                    onPress={() => {
                      onSelect(item.id);
                      setOpenDropdown(null);
                    }}
                    disabled={saving}
                  />
                );
              })}
            </ScrollView>
          </Card>
        )}
      </View>
    );
  };

  const choosePhotos = async () => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('وصلتِ للحد الأعلى', `يمكن إرفاق ${MAX_PHOTOS} صور كحد أقصى للبلاغ.`);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('إذن الصور مطلوب', 'اسمحي للتطبيق بالوصول إلى الصور لاختيار صور البلاغ.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      quality: 0.8,
    });
    if (result.canceled) return;
    const picked: SelectedPhoto[] = result.assets.map((asset, index) => ({
      uri: asset.uri,
      mimeType: asset.mimeType || 'image/jpeg',
      fileName: asset.fileName || `report-photo-${Date.now()}-${index}.jpg`,
    }));
    setPhotos(current => [...current, ...picked].slice(0, MAX_PHOTOS));
  };

  const takePhoto = async () => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('وصلتِ للحد الأعلى', `يمكن إرفاق ${MAX_PHOTOS} صور كحد أقصى للبلاغ.`);
      return;
    }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('إذن الكاميرا مطلوب', 'اسمحي للتطبيق باستخدام الكاميرا لتصوير الملاحظة.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset) {
      setPhotos(current => [...current, {
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || `report-camera-${Date.now()}.jpg`,
      }].slice(0, MAX_PHOTOS));
    }
  };

  const uploadPhotos = async (reportId: string, userId: string) => {
    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index];
      const response = await fetch(photo.uri);
      const fileBuffer = await response.arrayBuffer();
      if (fileBuffer.byteLength > MAX_SIZE_MB * 1024 * 1024) {
        throw new Error(`الصورة رقم ${index + 1} أكبر من ${MAX_SIZE_MB} ميجابايت.`);
      }
      const extension = photo.fileName.split('.').pop()?.toLowerCase() || 'jpg';
      const safeExtension = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(extension) ? extension : 'jpg';
      const path = `${userId}/${reportId}/${Date.now()}-${index}.${safeExtension}`;
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, fileBuffer, {
        contentType: photo.mimeType,
        upsert: false,
      });
      if (uploadError) throw uploadError;
      const { error: photoRowError } = await supabase.from('report_photos').insert({
        report_id: reportId,
        storage_path: path,
      });
      if (photoRowError) throw photoRowError;
    }
  };

  const submit = async () => {
    if (!hotelId || !companyId || !category.trim() || !description.trim()) {
      Alert.alert('بيانات ناقصة', 'اختاري الفندق والشركة والتصنيف واكتبي وصف البلاغ.');
      return;
    }

    setSaving(true);
    try {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');

      let latitude: number | null = null;
      let longitude: number | null = null;
      const permission = await Location.getForegroundPermissionsAsync();

      if (permission.status === 'granted') {
        try {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          latitude = pos.coords.latitude;
          longitude = pos.coords.longitude;
        } catch { /* البلاغ النصي يظل ممكنًا عند تعذر GPS */ }
      }

      const { data: report, error } = await supabase.from('reports').insert({
        hotel_id: hotelId,
        company_id: companyId,
        company_name: companies.find((company) => company.id === companyId)?.name ?? null,
        reported_by: user.user.id,
        task_id: taskId,
        category: category.trim(),
        description: description.trim(),
        severity,
        latitude,
        longitude,
      }).select('id').single();

      if (error) throw error;

      if (photos.length > 0) {
        try {
          await uploadPhotos(report.id, user.user.id);
        } catch (photoError) {
          Alert.alert('تم حفظ البلاغ مع مشكلة في الصور', `تم تسجيل البلاغ، لكن تعذّر رفع جميع الصور. يمكنك إعادة إرسال البلاغ مع الصور بعد التحقق من الاتصال.\n${photoError instanceof Error ? photoError.message : ''}`);
          setDescription('');
          setCompanyId('');
          setTaskId(null);
          setCategory('ملاحظة عامة');
          setSeverity('medium');
          setPhotos([]);
          return;
        }
      }

      Alert.alert('تم إرسال البلاغ', photos.length ? `تم تسجيل البلاغ وإرفاق ${photos.length} صور.` : 'تم تسجيل البلاغ بنجاح.');
      setDescription('');
      setCompanyId('');
      setTaskId(null);
      setCategory('ملاحظة عامة');
      setSeverity('medium');
      setPhotos([]);
    } catch (e) {
      Alert.alert('تعذر إرسال البلاغ', e instanceof Error ? e.message : 'حدث خطأ غير متوقع.');
    } finally {
      setSaving(false);
    }
  };

  if (busy) return <Page title="تسجيل بلاغ"><Busy /></Page>;

  return (
    <Page title="تسجيل بلاغ">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {hotels.length === 0 ? <Empty text="لا توجد فنادق نشطة. لا يمكن تسجيل بلاغ قبل إضافة فندق من الإدارة أو التشغيل." /> : (
          <>
            <Txt style={s.label}>الفندق محل البلاغ</Txt>
            {renderDropdown('hotel', hotels, hotelId, setHotelId, 'اختاري الفندق')}

            <Txt style={s.label}>الشركة *</Txt>
            {companies.length === 0 ? (
              <Empty text="لا توجد شركات نشطة مسجلة." />
            ) : (
              renderDropdown('company', companies, companyId, setCompanyId, 'اختاري الشركة')
            )}

            <Txt style={s.label}>ربط البلاغ بمهمة (اختياري)</Txt>
            <Action title={taskId === null ? '✓ بلاغ استكشافي بدون مهمة' : 'بلاغ استكشافي بدون مهمة'} secondary={taskId !== null} onPress={() => setTaskId(null)} />
            {tasks.map(t => <Action key={t.id} title={`${taskId === t.id ? '✓ ' : ''}${t.title}`} secondary={taskId !== t.id} onPress={() => setTaskId(t.id)} />)}

            <Txt style={s.label}>تصنيف البلاغ</Txt>
            <TextInput value={category} onChangeText={setCategory} placeholder="مثال: نظافة، سلامة، صيانة" placeholderTextColor="#55736A" style={s.input} />

            <Txt style={s.label}>درجة الأهمية</Txt>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>
              {([{ v: 'low', t: 'منخفض' }, { v: 'medium', t: 'متوسط' }, { v: 'high', t: 'مرتفع' }, { v: 'critical', t: 'حرج' }] as const).map(x =>
                <Action key={x.v} title={`${severity === x.v ? '✓ ' : ''}${x.t}`} secondary={severity !== x.v} onPress={() => setSeverity(x.v)} />
              )}
            </View>

            <Txt style={s.label}>وصف البلاغ</Txt>
            <TextInput value={description} onChangeText={setDescription} multiline numberOfLines={5} textAlignVertical="top" placeholder="اكتبي تفاصيل الملاحظة ومكانها داخل الفندق..." placeholderTextColor="#55736A" style={[s.input, { minHeight: 120 }]} />

            <Txt style={s.label}>صور البلاغ (اختياري)</Txt>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              <Action title="اختيار من الألبوم" onPress={() => void choosePhotos()} disabled={saving || photos.length >= MAX_PHOTOS} />
              <Action title="التقاط صورة بالكاميرا" secondary onPress={() => void takePhoto()} disabled={saving || photos.length >= MAX_PHOTOS} />
            </View>
            <Txt style={s.muted}>يمكن إرفاق حتى {MAX_PHOTOS} صور، بحد أقصى {MAX_SIZE_MB} ميجابايت للصورة.</Txt>

            {photos.length > 0 && (
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                {photos.map((photo, index) => (
                  <View key={`${photo.uri}-${index}`} style={{ width: 104, gap: 5 }}>
                    <Image source={{ uri: photo.uri }} style={{ width: 104, height: 104, borderRadius: 12, backgroundColor: C.card }} />
                    <Action title="حذف الصورة" secondary onPress={() => setPhotos(current => current.filter((_, i) => i !== index))} disabled={saving} />
                  </View>
                ))}
              </View>
            )}

            <Card>
              <Txt style={s.muted}>سيتم إرفاق إحداثيات GPS تلقائيًا إذا كان إذن الموقع متاحًا. البلاغات الاستكشافية تُسجّل دون رقم مهمة.</Txt>
            </Card>

            <Action title={saving ? 'جارٍ إرسال البلاغ والصور...' : 'إرسال البلاغ'} onPress={() => void submit()} disabled={saving} />
          </>
        )}
      </ScrollView>
    </Page>
  );
}