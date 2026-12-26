
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Busy, C, Card, Empty, Page, Txt, s } from '../components/FieldWorkerUI';
import { supabase } from '../lib/supabase';

type Item = {
  id: string;
  title: string;
  detail: string;
  date: string;
  returned?: boolean;
};

const taskStatus: Record<string, string> = {
  pending: 'جديد',
  in_progress: 'قيد التنفيذ',
  submitted: 'بانتظار اعتماد الإدارة',
  approved: 'معتمد',
  cancelled: 'ملغاة',
};

const reportStatus: Record<string, string> = {
  pending: 'بانتظار المراجعة',
  submitted: 'مرفوع للمراجعة',
  approved: 'معتمد',
  returned: 'معاد للتعديل',
  rejected: 'مرفوض',
};

export default function FieldWorkerActivity() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: user } = await supabase.auth.getUser();

      if (!user.user) {
        setBusy(false);
        return;
      }

      const id = user.user.id;

      const [tasks, reports, shifts] = await Promise.all([
        supabase
          .from('tasks')
          .select('id,title,status,created_at')
          .eq('assigned_to', id)
          .order('created_at', { ascending: false })
          .limit(30),

        supabase
          .from('reports')
          .select('id,category,status,created_at')
          .eq('reported_by', id)
          .order('created_at', { ascending: false })
          .limit(30),

        supabase
          .from('shifts')
          .select('id,status,started_at,ended_at')
          .eq('worker_id', id)
          .order('started_at', { ascending: false })
          .limit(30),
      ]);

      const combined: Item[] = [
        ...(tasks.data ?? []).map(x => ({
          id: `t-${x.id}`,
          title: `مهمة: ${x.title}`,
          detail: `الحالة: ${taskStatus[x.status] ?? x.status}`,
          date: x.created_at,
        })),

        ...(reports.data ?? []).map(x => ({
          id: `r-${x.id}`,
          title: x.status === 'returned'
            ? `بلاغ معاد: ${x.category}`
            : `بلاغ: ${x.category}`,
          detail: `الحالة: ${reportStatus[x.status] ?? x.status}`,
          date: x.created_at,
          returned: x.status === 'returned',
        })),

        ...(shifts.data ?? []).map(x => ({
          id: `s-${x.id}`,
          title: 'مناوبة ميدانية',
          detail: `الحالة: ${
            x.status === 'completed'
              ? 'مكتملة'
              : x.status === 'on_break'
                ? 'استراحة'
                : 'نشطة'
          }${
            x.ended_at
              ? ` • انتهت ${new Date(x.ended_at).toLocaleString('ar-SA')}`
              : ''
          }`,
          date: x.started_at,
        })),
      ];

      combined.sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      setItems(combined);
      setBusy(false);
    };

    void load();
  }, []);

  if (busy) return <Page title="سجل نشاطي"><Busy /></Page>;

  return (
    <Page title="سجل نشاطي">
      <ScrollView contentContainerStyle={{ paddingBottom: 25 }}>
        {items.length === 0 ? (
          <Empty text="لا يوجد نشاط مسجل في حسابك حتى الآن." />
        ) : (
          items.map(item => (
            <Card key={item.id}>
              <Txt
                style={[
                  s.gold,
                  item.returned ? { color: C.red } : undefined,
                ]}
              >
                {item.title}
              </Txt>

              <Txt style={s.muted}>{item.detail}</Txt>

              <Txt style={s.muted}>
                {new Date(item.date).toLocaleString('ar-SA')}
              </Txt>
            </Card>
          ))
        )}
      </ScrollView>
    </Page>
  );
}
