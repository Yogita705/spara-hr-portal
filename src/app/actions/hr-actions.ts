'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase/server';

export async function applyLeaveAction(formData: {
  userId: string;
  type: 'full_day' | 'half_day' | 'short_leave';
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  attachmentUrl?: string;
  startTime?: string;
  endTime?: string;
}) {
  if (!formData.startDate) return { error: 'Please select a date.' };
  if (formData.type === 'short_leave' && (!formData.startTime || !formData.endTime)) {
    return { error: 'Short leave ke liye Start Time aur End Time select karein.' };
  }

  const insertData: any = {
    user_id: formData.userId,
    type: formData.type,
    start_date: formData.startDate,
    end_date: formData.endDate || formData.startDate,
    days_count: formData.daysCount,
    reason: formData.reason,
    start_time: formData.startTime || null,
    end_time: formData.endTime || null,
  };

  if (formData.attachmentUrl) {
    insertData.attachment_url = formData.attachmentUrl;
  }

  const { error } = await supabaseAdmin.from('leave_requests').insert(insertData);

  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function reviewLeaveAction(
  leaveId: string,
  reviewerId: string,
  decision: 'approved' | 'rejected',
  remarks?: string
) {
  const { data: reviewer } = await supabaseAdmin.from('employees').select('role, full_name').eq('id', reviewerId).single();
  if (!reviewer || !['hr_mdo', 'boss'].includes(reviewer.role)) {
    return { error: 'Only MDO or Boss can approve/reject leaves.' };
  }

  // 1. Atomically claim & update ONLY if status is still 'pending' (prevents double-tap / concurrent double quota cut)
  const { data: leave, error } = await supabaseAdmin
    .from('leave_requests')
    .update({
      status: decision,
      remarks: remarks || null,
      reviewed_by: reviewerId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', leaveId)
    .eq('status', 'pending')
    .select('id, user_id, days_count')
    .maybeSingle();

  if (error) return { error: error.message };
  if (!leave) return { error: 'Leave request not found or already reviewed.' };

  // 2. ONLY cut leaves quota if decision is APPROVED
  if (decision === 'approved') {
    const { data: emp } = await supabaseAdmin
      .from('employees')
      .select('leaves_used')
      .eq('id', leave.user_id)
      .single();

    if (emp) {
      const newUsed = Number(emp.leaves_used || 0) + Number(leave.days_count || 1);
      await supabaseAdmin
        .from('employees')
        .update({ leaves_used: newUsed })
        .eq('id', leave.user_id);
    }
  }

  // 4. Send clear notification to employee
  await supabaseAdmin.from('notifications').insert({
    user_id: leave.user_id,
    title: decision === 'approved' ? '✅ Leave Manzoor Ho Gayi Hai' : '❌ Leave Mana Kar Di Gayi Hai',
    message: decision === 'approved' 
      ? `${reviewer.full_name} ne aapki ${leave.days_count || 1} din ki leave approve kar di hai. Quota update ho gaya hai.` 
      : `${reviewer.full_name} dwara aapki leave ki request mana kar di gayi hai.${remarks ? ` Wajah: "${remarks}"` : ' Kripya HR/MDO se milein.'}`,
  });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}

export async function applyAdvanceAction(formData: {
  userId: string;
  amount: number;
  reason: string;
  installments?: number;
  guarantorIds: string[];
}) {
  if (!formData.amount || formData.amount <= 0) return { error: 'Enter valid amount.' };

  const emiMonths = formData.installments && formData.installments <= 3 ? formData.installments : 3;
  const fullReasonWithEmi = `[EMI: ${emiMonths} Mahine] ${formData.reason || ''}`.trim();

  const { data, error } = await supabaseAdmin.rpc('create_advance_with_guarantors', {
    p_user_id: formData.userId,
    p_amount: formData.amount,
    p_reason: fullReasonWithEmi,
    p_guarantor_ids: formData.guarantorIds,
  });

  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true, advanceId: data };
}

export async function respondGuarantorAction(
  advanceId: string,
  guarantorId: string,
  accept: boolean
) {
  const { error } = await supabaseAdmin.rpc('respond_guarantor_consent', {
    p_advance_id: advanceId,
    p_guarantor_id: guarantorId,
    p_accept: accept,
  });

  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function bossReviewAdvanceAction(
  advanceId: string,
  bossId: string,
  approve: boolean,
  remarks?: string
) {
  const { data: reviewer } = await supabaseAdmin.from('employees').select('role, full_name').eq('id', bossId).single();
  if (!reviewer || !['boss', 'hr_mdo'].includes(reviewer.role)) {
    return { error: 'Only Channi Sir (Boss) or HR/MDO (Emergency) can review advances.' };
  }

  const newStatus = approve ? 'approved_for_accounts' : 'rejected_by_boss';

  const { data: adv, error } = await supabaseAdmin
    .from('advance_requests')
    .update({
      status: newStatus,
      boss_approved_by: bossId,
      boss_approved_at: new Date().toISOString(),
      remarks: remarks || null,
    })
    .eq('id', advanceId)
    .neq('status', 'paid_settled')
    .select('user_id, amount')
    .maybeSingle();

  if (error) return { error: error.message };
  if (!adv) return { error: 'Advance not found or already settled.' };

  if (!approve) {
    await supabaseAdmin
      .from('advance_guarantors')
      .update({ is_active_lock: false })
      .eq('advance_id', advanceId);
  }

  const reviewerTitle = reviewer.role === 'boss' ? 'Channi Sir' : `${reviewer.full_name} (HR/MDO Emergency)`;
  await supabaseAdmin.from('notifications').insert({
    user_id: adv.user_id,
    title: approve ? '✅ Advance Sanctioned (Approved)' : '❌ Advance Mana Kar Diya Gaya Hai',
    message: approve
      ? `${reviewerTitle} ne aapka ₹${Number(adv.amount).toLocaleString('en-IN')} advance approve kar diya hai. Kripya Accounts Department (Gaurav Sir) se jakar cash receive karein.`
      : `Aapka ₹${Number(adv.amount).toLocaleString('en-IN')} advance mana ho gaya hai.${remarks ? ` Wajah: "${remarks}"` : ''} Sabhi guarantors unlock kar diye gaye hain.`,
  });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}

export async function accountsSettleAdvanceAction(advanceId: string, accountsUserId: string) {
  const { data: acc } = await supabaseAdmin.from('employees').select('role').eq('id', accountsUserId).single();
  if (!acc || !['accounts', 'boss'].includes(acc.role)) {
    return { error: 'Only Accounts or Boss can settle advances.' };
  }

  const { data: adv, error } = await supabaseAdmin
    .from('advance_requests')
    .update({
      status: 'paid_settled',
      accounts_settled_by: accountsUserId,
      accounts_settled_at: new Date().toISOString(),
    })
    .eq('id', advanceId)
    .eq('status', 'approved_for_accounts')
    .select('user_id, amount')
    .maybeSingle();

  if (error) return { error: error.message };
  if (!adv) return { error: 'Advance must be approved by Boss/HR before settlement.' };

  await supabaseAdmin
    .from('advance_guarantors')
    .update({ is_active_lock: false })
    .eq('advance_id', advanceId);

    await supabaseAdmin.from('notifications').insert({
      user_id: adv.user_id,
      title: '💰 Advance Ke Paise Release Ho Gaye',
      message: `Accounts ne aapka ₹${Number(adv.amount).toLocaleString('en-IN')} advance cash/account me release kar diya hai. Sabhi 4 guarantors free ho gaye hain.`,
    });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}

export async function createStoreRequestAction(formData: {
  userId: string;
  category: 'uniform' | 'stationery' | 'laptop_repair' | 'tools_other';
  title: string;
  description: string;
}) {
  if (!formData.title.trim()) return { error: 'Please enter what you need.' };

  const { error } = await supabaseAdmin.from('store_requests').insert({
    user_id: formData.userId,
    category: formData.category,
    title: formData.title,
    description: formData.description,
  });

  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function updateStoreStatusAction(
  requestId: string,
  actorId: string,
  nextStatus: 'approved_to_store' | 'rejected_by_mdo' | 'issued_completed'
) {
  const { data: actor } = await supabaseAdmin.from('employees').select('role').eq('id', actorId).single();
  const allowedRoles = nextStatus === 'issued_completed' ? ['store', 'boss'] : ['hr_mdo', 'boss'];
  if (!actor || !allowedRoles.includes(actor.role)) {
    return { error: 'You are not authorized for this store action.' };
  }

  const payload =
    nextStatus === 'issued_completed'
      ? { status: nextStatus, store_completed_by: actorId, store_completed_at: new Date().toISOString() }
      : { status: nextStatus, mdo_reviewed_by: actorId, mdo_reviewed_at: new Date().toISOString() };

      let query = supabaseAdmin
      .from('store_requests')
      .update(payload)
      .eq('id', requestId);
  
    if (nextStatus === 'issued_completed') {
      query = query.eq('status', 'approved_to_store');
    } else {
      query = query.neq('status', 'issued_completed');
    }
  
    const { data: req, error } = await query
      .select('user_id, title')
      .maybeSingle();
  
    if (error) return { error: error.message };
    if (!req) return { error: 'Invalid store request state transition.' };

  const titleMap = {
    approved_to_store: '📦 Request Approved - Store Dispatch',
    rejected_by_mdo: '❌ Request Mana Ho Gayi Hai',
    issued_completed: '✅ Samaan Issue Ho Gaya',
  };

  const msgMap = {
    approved_to_store: `MDO Office se "${req.title}" approve ho gayi hai. Samaan lene ke liye Sarabjot (Store / Stationery) se contact karein.`,
    rejected_by_mdo: `Aapki request "${req.title}" MDO dwara mana kar di gayi hai.`,
    issued_completed: `Store (Sarabjot) ne aapka samaan "${req.title}" issue kar diya hai. Collect kar lein!`,
  };

  await supabaseAdmin.from('notifications').insert({
    user_id: req.user_id,
    title: titleMap[nextStatus],
    message: msgMap[nextStatus],
  });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}

export async function markNotificationsReadAction(userId: string) {
  await supabaseAdmin
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  revalidatePath('/');
  revalidatePath('/dashboard');
}
export async function updateEmployeeRoleAction(
  targetUserId: string,
  actorId: string,
  newRole: 'staff' | 'hr_mdo' | 'boss' | 'store' | 'accounts'
) {
  const { data: actor } = await supabaseAdmin
    .from('employees')
    .select('role')
    .eq('id', actorId)
    .single();

  if (!actor || actor.role !== 'boss') {
    return { error: 'Only MD can change authority roles.' };
  }

  const { error } = await supabaseAdmin
    .from('employees')
    .update({ role: newRole })
    .eq('id', targetUserId);

  if (error) return { error: error.message };
  revalidatePath('/dashboard');
  return { success: true };
}
export async function sendLeaveRemarkAction(
  leaveId: string,
  reviewerId: string,
  remark: string
) {
  if (!remark?.trim()) return { error: 'Please enter a remark/message.' };

  const { data: reviewer } = await supabaseAdmin
    .from('employees')
    .select('full_name, role')
    .eq('id', reviewerId)
    .single();

  if (!reviewer || !['hr_mdo', 'boss'].includes(reviewer.role)) {
    return { error: 'Only MDO or Boss can add remarks.' };
  }

  // Update remarks column
  const { data: leave, error } = await supabaseAdmin
    .from('leave_requests')
    .update({ remarks: remark })
    .eq('id', leaveId)
    .select('user_id')
    .single();

  if (error) return { error: error.message };

  // Send direct alert to employee mobile view
  await supabaseAdmin.from('notifications').insert({
    user_id: leave.user_id,
    title: `💬 Office Se Message Aaya Hai (${reviewer.full_name})`,
    message: `Aapki leave ke baare me: "${remark}"`,
  });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}
export async function revertLeaveApprovalAction(
  leaveId: string,
  actorId: string,
  reason: string = 'Approval revoked by management by mistake'
) {
  // 1. Check authority
  const { data: actor } = await supabaseAdmin
    .from('employees')
    .select('full_name, role')
    .eq('id', actorId)
    .single();

  if (!actor || !['hr_mdo', 'boss'].includes(actor.role)) {
    return { error: 'Only MDO or Boss can revoke approvals.' };
  }

  // 2. Atomically revert ONLY if currently 'approved' (prevents double quota refund)
  const { data: leave, error: revertErr } = await supabaseAdmin
    .from('leave_requests')
    .update({
      status: 'pending',
      remarks: reason ? `[Revoked: ${reason}]` : null,
      reviewed_by: null,
      reviewed_at: null,
    })
    .eq('id', leaveId)
    .eq('status', 'approved')
    .select('id, user_id, days_count, start_date')
    .maybeSingle();

  if (revertErr) return { error: revertErr.message };
  if (!leave) return { error: 'Leave request not found or no longer approved.' };

  // 3. Refund used quota back to the employee
  const { data: emp } = await supabaseAdmin
    .from('employees')
    .select('leaves_used')
    .eq('id', leave.user_id)
    .single();

  if (emp) {
    const daysToRefund = Number(leave.days_count || 1);
    const newUsed = Math.max(0, Number(emp.leaves_used || 0) - daysToRefund);
    await supabaseAdmin
      .from('employees')
      .update({ leaves_used: newUsed })
      .eq('id', leave.user_id);
  }

// Alert employee
await supabaseAdmin.from('notifications').insert({
  user_id: leave.user_id,
  title: '⏳ Leave Dobara Review Me Hai',
  message: `${actor.full_name} ne aapki ${leave.start_date} ki leave ko dobara Pending/Review me daal diya hai. Aapka leave quota wapas add ho gaya hai.`,
  });

  revalidatePath('/dashboard');
  revalidatePath('/');
  return { success: true };
}