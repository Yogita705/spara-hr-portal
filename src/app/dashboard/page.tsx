import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseAdmin } from '@/lib/supabase/server';
import AdminDashboard from '@/components/AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const userId = cookieStore.get('spara_user_id')?.value;
  if (!userId) redirect('/login');

  const { data: currentUser } = await supabaseAdmin
    .from('employees')
    .select('id, full_name, emp_code, role, annual_leave_quota, leaves_used, is_active')
    .eq('id', userId)
    .single();

  if (!currentUser || currentUser.is_active === false || currentUser.role === 'staff') {
    redirect('/');
  }

  const LEAVE_COLS =
    'id, user_id, type, start_date, end_date, start_time, end_time, days_count, reason, remarks, status, manager_id, manager_status, manager_reviewed_at, reviewed_by, reviewed_at, created_at';

  const [
    { data: pendingLeaves },
    { data: recentResolvedLeaves },
    { data: allAdvances },
    { data: allStore },
    { data: staffList },
    { data: activeLocks },
    { data: myLeaves },
    { data: myStore },
    { data: guarantorRequests },
    { data: teamLeaveRequests },
  ] = await Promise.all([
    supabaseAdmin
      .from('leave_requests')
      .select(`${LEAVE_COLS}, applicant:employees!leave_requests_user_id_fkey(full_name, emp_code, department, annual_leave_quota, leaves_used, boss_approval_only, specific_approver_id)`)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('leave_requests')
      .select(`${LEAVE_COLS}, applicant:employees!leave_requests_user_id_fkey(full_name, emp_code, department, annual_leave_quota, leaves_used, boss_approval_only, specific_approver_id)`)
      .neq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(40),
    supabaseAdmin
      .from('advance_requests')
      .select('id, user_id, amount, reason, status, remarks, boss_approved_by, accounts_settled_by, created_at, applicant:employees!advance_requests_user_id_fkey(full_name, emp_code, department), guarantors:advance_guarantors(consent_status, guarantor:employees(id, full_name, emp_code))')
      .order('created_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('store_requests')
      .select('id, user_id, category, title, description, status, mdo_reviewed_by, store_completed_by, created_at, applicant:employees!store_requests_user_id_fkey(full_name, emp_code, department)')
      .order('created_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('employees')
      .select('id, full_name, emp_code, department, unit_name, role, annual_leave_quota, leaves_used, is_active')
      .eq('is_active', true)
      .order('emp_code'),
    supabaseAdmin.from('advance_guarantors').select('guarantor_user_id').eq('is_active_lock', true),
    supabaseAdmin.from('leave_requests').select(LEAVE_COLS).eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
    supabaseAdmin.from('store_requests').select('id, user_id, category, title, description, status, mdo_reviewed_by, store_completed_by, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
    supabaseAdmin
      .from('advance_guarantors')
      .select('id, advance_id, advance:advance_requests(id, amount, reason, applicant:employees!advance_requests_user_id_fkey(full_name, emp_code))')
      .eq('guarantor_user_id', userId)
      .eq('consent_status', 'pending'),
    supabaseAdmin
      .from('leave_requests')
      .select(`${LEAVE_COLS}, applicant:employees!leave_requests_user_id_fkey(full_name, emp_code, department)`)
      .eq('manager_id', userId)
      .eq('manager_status', 'pending')
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  ]);

  const combinedLeaves = [...(pendingLeaves || []), ...(recentResolvedLeaves || [])];
  const leaveIds = combinedLeaves.map((l) => l.id);
  const { data: leavesWithFiles } = leaveIds.length
    ? await supabaseAdmin.from('leave_requests').select('id').in('id', leaveIds).not('attachment_url', 'is', null)
    : { data: [] };
  const fileIdSet = new Set((leavesWithFiles || []).map((x) => x.id));
  const allLeaves = combinedLeaves.map((l) => ({
    ...l,
    attachment_url: fileIdSet.has(l.id) ? '__LAZY__' : null,
  }));

  const lockedSet = new Set((activeLocks || []).map((l) => l.guarantor_user_id));
  const staffDirectory = (staffList || []).map((s) => ({ ...s, isLocked: lockedSet.has(s.id) }));

  return (
    <AdminDashboard
      currentUser={currentUser}
      allLeaves={allLeaves || []}
      allAdvances={allAdvances || []}
      allStore={allStore || []}
      staffDirectory={staffDirectory}
      myLeaves={myLeaves || []}
      myStore={myStore || []}
      guarantorRequests={guarantorRequests || []}
      teamLeaveRequests={teamLeaveRequests || []}
    />
  );
}