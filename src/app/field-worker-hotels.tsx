import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, TextInput } from 'react-native';
import { supabase } from '../lib/supabase';
import { Action, Busy, Card, Empty, Page, Txt, C, s } from '../components/FieldWorkerUI';

type Hotel = { id: string; name: string; address: string | null; city: string; maps_url: string | null };

export default function FieldWorkerHotels() {
  const [rows, setRows] = useState<Hotel[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    const { data, error } = await supabase.from('hotels')
      .select('id,name,address,city,maps_url').eq('status', 'active').order('name');
    if (error) { setRows([]); }
    else setRows((data ?? []) as Hotel[]);
    setBusy(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = rows.filter(h => `${h.name} ${h.address ?? ''} ${h.city}`.toLowerCase().includes(query.trim().toLowerCase()));

  if (busy) return <Page title="استكشاف الفنادق"><Busy /></Page>;

  return (
    <Page title="استكشاف الفنادق">
      <TextInput value={query} onChangeText={setQuery} placeholder="ابحثي باسم الفندق أو العنوان" placeholderTextColor="#55736A" style={s.input} />
      <ScrollView contentContainerStyle={{ paddingTop: 14, paddingBottom: 25 }}>
        {filtered.length === 0 ? <Empty text={rows.length ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد فنادق نشطة مسجلة حاليًا.'} /> : filtered.map(h => (
          <Card key={h.id}>
            <Txt style={s.gold}>{h.name}</Txt>
            <Txt style={s.muted}>{h.address || h.city}</Txt>
            {h.maps_url ? <Action title="فتح الموقع في الخرائط" onPress={() => void Linking.openURL(h.maps_url!)} /> : null}
          </Card>
        ))}
        <Action title="تحديث الفنادق" secondary onPress={() => void load()} />
      </ScrollView>
    </Page>
  );
}
