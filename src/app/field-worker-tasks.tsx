
import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import {
  Action,
  Busy,
  C,
  Card,
  Empty,
  Page,
  s,
  Txt,
} from '../components/FieldWorkerUI';
import { supabase } from '../lib/supabase';

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_at: string | null;
  hotel_id: string | null;
  company_name: string;
  hotels?: { name: string } | null;
};

const statusLabel: Record<string, string> = {
  pending: 'بانتظار التنفيذ',
  in_progress: 'قيد التنفيذ',
  submitted: 'مرفوعة للمراجعة',
  approved: 'معتمدة',
  returned: 'معادة للتعديل',
  cancelled: 'ملغاة',
};

const priorityLabel: Record<string, string> = {
  low: 'منخفضة',
  normal: 'عادية',
  high: 'عالية',
  urgent: 'عاجلة',
};

export default function FieldWorkerTasks() {
  const [rows, setRows] = useState<TaskRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [workerId, setWorkerId] = useState('');

  const load = useCallback(async () => {
    setBusy(true);

    const { data: user } = await supabase.auth.getUser();

    if (!user.user) {
      setBusy(false);
      return;
    }

    setWorkerId(user.user.id);

    const { data, error } = await supabase
      .from('tasks')
      .select(
        'id,title,description,status,priority,due_at,hotel_id,company_name,hotels(name)'
      )
      .eq('assigned_to', user.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      Alert.alert('تعذر تحميل المهام', error.message);
    }

    setRows((data ?? []) as unknown as TaskRow[]);
    setBusy(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (
    task: TaskRow,
    status: 'in_progress' | 'submitted'
  ) => {
    const { error } = await supabase
      .from('tasks')
      .update({ status })
      .eq('id', task.id)
      .eq('assigned_to', workerId);

    if (error) {
      Alert.alert('تعذر تحديث المهمة', error.message);
      return;
    }

    Alert.alert(
      'تم التحديث',
      status === 'in_progress'
        ? 'بدأت تنفيذ المهمة.'
        : 'تم رفع المهمة للمراجعة.'
    );

    void load();
  };

  if (busy) {
    return (
      <Page title="مهامي">
        <Busy />
      </Page>
    );
  }

  return (
    <Page title="مهامي">
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        <Txt style={{ color: C.muted, marginBottom: 12 }}>
          المهام المسندة إلى حسابك فقط.
        </Txt>

        {rows.length === 0 ? (
          <Empty text="لا توجد مهام مسندة إليك حاليًا." />
        ) : (
          rows.map((task) => (
            <Card key={task.id}>
              <Txt style={s.gold}>{task.title}</Txt>

              <Txt style={s.muted}>
                الفندق: {task.hotels?.name ?? 'غير محدد'}
              </Txt>

              <Txt style={s.muted}>
                الشركة: {task.company_name || 'غير محدد'}
              </Txt>

              {!!task.description && (
                <Txt style={s.muted}>{task.description}</Txt>
              )}

              <Txt style={s.muted}>
                الحالة: {statusLabel[task.status] ?? task.status}
              </Txt>

              <Txt style={s.muted}>
                الأولوية: {priorityLabel[task.priority] ?? task.priority}
              </Txt>

              {!!task.due_at && (
                <Txt style={s.muted}>
                  موعد الاستحقاق:{' '}
                  {new Date(task.due_at).toLocaleString('ar-SA')}
                </Txt>
              )}

              {task.status === 'pending' || task.status === 'returned' ? (
                <Action
                  title="بدء تنفيذ المهمة"
                  onPress={() =>
                    void updateStatus(task, 'in_progress')
                  }
                />
              ) : null}

              {task.status === 'in_progress' ? (
                <Action
                  title="إنهاء ورفع للمراجعة"
                  onPress={() =>
                    Alert.alert(
                      'تأكيد',
                      'هل أنهيت المهمة وتريد رفعها للمراجعة؟',
                      [
                        { text: 'إلغاء', style: 'cancel' },
                        {
                          text: 'رفع للمراجعة',
                          onPress: () =>
                            void updateStatus(task, 'submitted'),
                        },
                      ]
                    )
                  }
                />
              ) : null}
            </Card>
          ))
        )}

        <Action
          title="تحديث القائمة"
          secondary
          onPress={() => void load()}
        />
      </ScrollView>
    </Page>
  );
}