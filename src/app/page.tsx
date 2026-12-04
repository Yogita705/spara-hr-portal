import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseAdmin } from '@/lib/supabase/server';
import MobileStaffView from '@/components/MobileStaffView';

export default async function HomePage() {
  const cookieStore = await cookies();
  const userId = cookieStore.get('spara_user_id')?.value;
  if (!userId) redirect('/login');

  const { data: currentUser } = await supabaseAdmin
    .from('employees')
    .select('*')
    .eq('id', userId)
    .single();

  if (!currentUser) redirect('/login');

  // 👉 YEH LINE ADD KAREIN: Agar staff nahi hai, toh seedha Dashboard par bhejo
  if (currentUser.role !== 'staff') {
    redirect('/dashboard');
  }

  const [
    { data: employees },
    { data: allEmpNames },
    { data: activeLocks },
    { data: myLeaves },
    { data: myAdvances },
    { data: myStoreRequests },
    { data: guarantorRequests },
    { data: notifications },
    { data: teamLeaveRequests },
  ] = await Promise.all([
    supabaseAdmin.from('employees').select('id, full_name, emp_code, department').eq('is_active', true).order('full_name'),
    supabaseAdmin.from('employees').select('id, full_name'),
    supabaseAdmin.from('advance_guarantors').select('guarantor_user_id').eq('is_active_lock', true),
    supabaseAdmin.from('leave_requests').select('id, user_id, type, start_date, end_date, start_time, end_time, days_count, reason, remarks, status, reviewed_by, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
    supabaseAdmin.from('advance_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabaseAdmin.from('store_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabaseAdmin
      .from('advance_guarantors')
      .select('id, advance_id, advance:advance_requests!advance_guarantors_advance_id_fkey(amount, applicant:employees!advance_requests_user_id_fkey(full_name))')
      .eq('guarantor_user_id', userId)
      .eq('consent_status', 'pending')
      .eq('is_active_lock', true),
      supabaseAdmin.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
      supabaseAdmin
        .from('leave_requests')
        .select('id, user_id, type, start_date, end_date, days_count, reason, remarks, status, manager_id, manager_status, manager_reviewed_at, reviewed_by, created_at, applicant:employees!leave_requests_user_id_fkey(full_name, emp_code, department)')
        .eq('manager_id', userId)
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

  const empNameMap = new Map((allEmpNames || []).map((e) => [e.id, e.full_name]));

  const enrichedLeaves = (myLeaves || []).map((l) => ({
    ...l,
    approver: l.reviewed_by ? { full_name: empNameMap.get(l.reviewed_by) || '' } : null,
  }));

  const enrichedAdvances = (myAdvances || []).map((a) => {
    const bossName = a.boss_approved_by ? empNameMap.get(a.boss_approved_by) || '' : '';
    const accName = a.accounts_settled_by ? empNameMap.get(a.accounts_settled_by) || '' : '';
    const combined =
      bossName && accName && bossName !== accName ? `${bossName} · Paid: ${accName}` : accName || bossName;
    return {
      ...a,
      approver: combined ? { full_name: combined } : null,
    };
  });

  const enrichedStore = (myStoreRequests || []).map((s) => {
    const mdoName = s.mdo_reviewed_by ? empNameMap.get(s.mdo_reviewed_by) || '' : '';
    const storeName = s.store_completed_by ? empNameMap.get(s.store_completed_by) || '' : '';
    const combined =
      mdoName && storeName && mdoName !== storeName ? `${mdoName} · Issued: ${storeName}` : storeName || mdoName;
    return {
      ...s,
      approver: combined ? { full_name: combined } : null,
    };
  });

  const lockedSet = new Set((activeLocks || []).map((l) => l.guarantor_user_id));
  const formattedEmployees = (employees || []).map((e) => ({
    ...e,
    isLocked: lockedSet.has(e.id),
  }));

  return (
    <MobileStaffView
      currentUser={currentUser}
      allEmployees={formattedEmployees}
      myLeaves={enrichedLeaves}
      myAdvances={enrichedAdvances}
      myStoreRequests={enrichedStore}
      guarantorRequests={guarantorRequests || []}
      notifications={notifications || []}
      teamLeaveRequests={teamLeaveRequests || []}
    />
  );
}