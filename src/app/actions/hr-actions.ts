'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase/server';

async function notifyAdminLiveFeed() {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ topic: 'admin-live-feed', event: 'refresh', payload: {} }],
      }),
    });
  } catch {}
}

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

  const { data: applicant } = await supabaseAdmin
    .from('employees')
    .select('full_name, reporting_manager_id')
    .eq('id', formData.userId)
    .single();

  const insertData: any = {
    user_id: formData.userId,
    type: formData.type,
    start_date: formData.startDate,
    end_date: formData.endDate || formData.startDate,
    days_count: formData.daysCount,
    reason: formData.reason,
    start_time: formData.startTime || null,
    end_time: formData.endTime || null,
    manager_id: applicant?.reporting_manager_id || null,
    manager_status: applicant?.reporting_manager_id ? 'pending' : 'not_required',
  };

  if (formData.attachmentUrl) {
    insertData.attachment_url = formData.attachmentUrl;
  }

  const { error } = await supabaseAdmin.from('leave_requests').insert(insertData);

  if (error) return { error: error.message };

  if (applicant?.reporting_manager_id) {
    await supabaseAdmin.from('notifications').insert({
      user_id: applicant.reporting_manager_id,
      title: '📋 Team Leave Approval Required',
      message: `${applicant.full_name} has requested ${formData.daysCount} day(s) leave (${formData.startDate}). Please review and take action.`,
    });
  }
  revalidatePath('/');
  revalidatePath('/dashboard');
  await notifyAdminLiveFeed();
  return { success: true };
}

export async function reviewLeaveAction(
  leaveId: string,
  reviewerId: string,
  decision: 'approved' | 'rejected',
  remarks?: string
) {
  const { data: reviewer } = await supabaseAdmin.from('employees').select('role, full_name').eq('id', reviewerId).single();
  if (!reviewer || !['hr_mdo', 'boss', 'accounts'].includes(reviewer.role)) {
    return { error: 'Only MDO or Boss can approve/reject leaves.' };
  }

  const { data: existingLeave } = await supabaseAdmin
    .from('leave_requests')
    .select('manager_status, applicant:employees!leave_requests_user_id_fkey(boss_approval_only, specific_approver_id)')
    .eq('id', leaveId)
    .single();

  const applicantMeta = Array.isArray(existingLeave?.applicant)
    ? existingLeave?.applicant[0]
    : existingLeave?.applicant;

  if (existingLeave?.manager_status === 'pending') {
    return { error: 'Waiting for Senior (Reporting Manager) Yes/No first.' };
  }
  if (applicantMeta?.specific_approver_id && applicantMeta.specific_approver_id !== reviewerId) {
    return { error: 'You are not authorized to approve this leave. It is designated to a specific approver.' };
  }
  if (applicantMeta?.boss_approval_only && reviewer.role !== 'boss') {
    return { error: 'Only Boss (Prabh Sir / Abhipriya Mam) can approve or reject this leave.' };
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
  await notifyAdminLiveFeed();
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
  await notifyAdminLiveFeed();
  return { success: true };
}

export async function bossReviewAdvanceAction(
  advanceId: string,
  bossId: string,
  approve: boolean,
  remarks?: string
) {
  const { data: reviewer } = await supabaseAdmin.from('employees').select('role, full_name').eq('id', bossId).single();
  if (!reviewer || !['boss', 'hr_mdo', 'accounts'].includes(reviewer.role)) {
    return { error: 'Only MD (Boss) or HR/MDO (Emergency) can review advances.' };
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

  const reviewerTitle = reviewer.full_name;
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
  if (!acc || !['accounts', 'boss', 'hr_mdo'].includes(acc.role)) {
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
  await notifyAdminLiveFeed();
  return { success: true };
}

export async function updateStoreStatusAction(
  requestId: string,
  actorId: string,
  nextStatus: 'approved_to_store' | 'rejected_by_mdo' | 'issued_completed'
) {
  const { data: actor } = await supabaseAdmin.from('employees').select('role').eq('id', actorId).single();
  const allowedRoles =
  nextStatus === 'issued_completed'
    ? ['store', 'boss', 'hr_mdo', 'accounts']
    : ['hr_mdo', 'boss', 'accounts'];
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

    if (!actor || !['boss', 'hr_mdo', 'accounts'].includes(actor.role)) {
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
  senderId: string,
  remark: string
) {
  if (!remark?.trim()) return { error: 'Please enter a message or note.' };

  const { data: sender } = await supabaseAdmin
    .from('employees')
    .select('id, full_name, role')
    .eq('id', senderId)
    .single();

  const { data: existingLeave } = await supabaseAdmin
    .from('leave_requests')
    .select('user_id, manager_id, remarks, start_date')
    .eq('id', leaveId)
    .single();

  if (!existingLeave) return { error: 'Leave request not found.' };

  const isApplicant = existingLeave.user_id === senderId;
  const isManager = existingLeave.manager_id === senderId;
  const isManagement = ['boss', 'hr_mdo', 'accounts'].includes(sender?.role || '');

  if (!isApplicant && !isManager && !isManagement) {
    return { error: 'You are not authorized to send notes for this leave.' };
  }

  // Pura historical thread parse karein
  let thread: Array<{ sender: string; sender_id: string; role?: string; text: string; at: string }> = [];
  if (existingLeave.remarks) {
    try {
      const parsed = JSON.parse(existingLeave.remarks);
      if (Array.isArray(parsed)) thread = parsed;
      else thread = [{ sender: 'Office', sender_id: '', text: String(existingLeave.remarks), at: new Date().toISOString() }];
    } catch {
      thread = [{ sender: 'Office', sender_id: '', text: String(existingLeave.remarks), at: new Date().toISOString() }];
    }
  }

  const roleLabel = sender?.role === 'boss' ? 'Boss' : sender?.role === 'hr_mdo' ? 'HR/MDO' : isManager ? 'Senior' : 'Staff';
  thread.push({
    sender: sender?.full_name || 'User',
    sender_id: sender?.id || senderId,
    role: roleLabel,
    text: remark.trim(),
    at: new Date().toISOString(),
  });

  const { error } = await supabaseAdmin
    .from('leave_requests')
    .update({ remarks: JSON.stringify(thread) })
    .eq('id', leaveId);

  if (error) return { error: error.message };

  // Multi-party smart notifications:
  // 1. Agar message Applicant (Lovelesh) ne nahi bheja, toh Lovelesh ko notify karein
  if (!isApplicant) {
    await supabaseAdmin.from('notifications').insert({
      user_id: existingLeave.user_id,
      title: `💬 Leave Note (${sender?.full_name || 'Office'})`,
      message: `${sender?.full_name}: "${remark.trim()}"`,
    });
  }

  // 2. Agar Senior Manager (Kiran Bhatt) assigned hai aur message unhone nahi bheja, toh Senior ko notify karein
  if (existingLeave.manager_id && existingLeave.manager_id !== senderId) {
    await supabaseAdmin.from('notifications').insert({
      user_id: existingLeave.manager_id,
      title: `💬 Leave Update (${sender?.full_name})`,
      message: `${sender?.full_name} ne note add kiya: "${remark.trim()}"`,
    });
  }

  revalidatePath('/dashboard');
  revalidatePath('/');
  await notifyAdminLiveFeed();
  return { success: true };
}

export async function replyLeaveRemarkAction(
  leaveId: string,
  userId: string,
  replyText: string
) {
  if (!replyText?.trim()) return { error: 'Kripya apna jawab likhein.' };

  const { data: sender } = await supabaseAdmin
    .from('employees')
    .select('full_name')
    .eq('id', userId)
    .single();

  const { data: leave } = await supabaseAdmin
    .from('leave_requests')
    .select('user_id, manager_id, remarks, start_date')
    .eq('id', leaveId)
    .single();

  if (!leave) return { error: 'Leave request nahi mili.' };
  if (leave.user_id !== userId) {
    return { error: 'Aap sirf apni leave par hi reply kar sakte hain.' };
  }

  let thread: Array<{ sender: string; text: string; at?: string }> = [];
  if (leave.remarks) {
    try {
      const p = JSON.parse(leave.remarks);
      if (Array.isArray(p)) thread = p;
      else thread = [{ sender: 'Office', text: String(leave.remarks), at: new Date().toISOString() }];
    } catch {
      thread = [{ sender: 'Office', text: String(leave.remarks), at: new Date().toISOString() }];
    }
  }

  thread.push({
    sender: sender?.full_name || 'Staff',
    text: replyText.trim(),
    at: new Date().toISOString(),
  });

  const { error } = await supabaseAdmin
    .from('leave_requests')
    .update({ remarks: JSON.stringify(thread) })
    .eq('id', leaveId);

  if (error) return { error: error.message };

  // Agar reporting manager hai toh unko notification bhejein
  if (leave.manager_id) {
    await supabaseAdmin.from('notifications').insert({
      user_id: leave.manager_id,
      title: `💬 Leave Query Ka Jawab Aaya: ${sender?.full_name || 'Staff'}`,
      message: `${sender?.full_name} ne leave (${leave.start_date}) par jawab diya: "${replyText.trim()}"`,
    });
  }

  revalidatePath('/');
  revalidatePath('/dashboard');
  await notifyAdminLiveFeed();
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

    if (!actor || !['hr_mdo', 'boss', 'accounts'].includes(actor.role)) {
    return { error: 'Only MDO or Boss can revoke approvals.' };
  }

  const { data: existingLeave } = await supabaseAdmin
    .from('leave_requests')
    .select('applicant:employees!leave_requests_user_id_fkey(boss_approval_only, specific_approver_id)')
    .eq('id', leaveId)
    .single();

  const applicantMeta = Array.isArray(existingLeave?.applicant)
    ? existingLeave?.applicant[0]
    : existingLeave?.applicant;

    if (applicantMeta?.specific_approver_id && applicantMeta.specific_approver_id !== actorId) {
      return { error: 'Only the designated specific approver can revoke this approval.' };
    }
    if (applicantMeta?.boss_approval_only && actor.role !== 'boss') {
      return { error: 'Only Boss can revoke this approval.' };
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

export async function managerReviewLeaveAction(
  leaveId: string,
  managerId: string,
  approve: boolean,
  remarks?: string
) {
  const { data: manager } = await supabaseAdmin
    .from('employees')
    .select('full_name')
    .eq('id', managerId)
    .single();

  const updatePayload = approve
    ? {
        manager_status: 'approved',
        manager_reviewed_at: new Date().toISOString(),
      }
    : {
        manager_status: 'rejected',
        status: 'rejected',
        reviewed_by: managerId,
        reviewed_at: new Date().toISOString(),
        manager_reviewed_at: new Date().toISOString(),
        remarks: remarks?.trim() || `Declined by Senior (${manager?.full_name || 'Manager'})`,
      };

  const { data: leave, error } = await supabaseAdmin
    .from('leave_requests')
    .update(updatePayload)
    .eq('id', leaveId)
    .eq('manager_id', managerId)
    .eq('manager_status', 'pending')
    .eq('status', 'pending')
    .select('user_id, start_date')
    .maybeSingle();

  if (error) return { error: error.message };
  if (!leave) return { error: 'Leave request not found or already reviewed.' };

  await supabaseAdmin.from('notifications').insert({
    user_id: leave.user_id,
    title: approve ? '➡️ Senior Approved — Sent to MDO' : '❌ Leave Declined by Senior',
    message: approve
      ? `${manager?.full_name || 'Senior'} ne aapki ${leave.start_date} ki leave MDO approval ke liye aage bhej di hai.`
      : `${manager?.full_name || 'Senior'} ne aapki ${leave.start_date} ki leave request mana kar di hai.`,
  });

  revalidatePath('/');
  revalidatePath('/dashboard');
  await notifyAdminLiveFeed();
  return { success: true };
}

export async function undoManagerLeaveReviewAction(
  leaveId: string,
  managerId: string,
  reason?: string
) {
  const { data: manager } = await supabaseAdmin
    .from('employees')
    .select('full_name')
    .eq('id', managerId)
    .single();

  // 1. Check current status & authority
  const { data: leave } = await supabaseAdmin
    .from('leave_requests')
    .select('id, status, reviewed_by, user_id, start_date')
    .eq('id', leaveId)
    .eq('manager_id', managerId)
    .single();

  if (!leave) {
    return { error: 'Leave request nahi mili ya aap authorized nahi hain.' };
  }

  // 2. Strict Check: Agar MDO/Boss ne already finalize kar diya hai to block karein
  if (leave.status === 'approved') {
    return { error: 'MDO/Boss ne finalize (Approve) kar diya hai. Ab direct undo nahi ho sakta.' };
  }
  if (leave.status === 'rejected' && leave.reviewed_by && leave.reviewed_by !== managerId) {
    return { error: 'MDO/Boss ne reject kiya hai. Aap undo nahi kar sakte.' };
  }

  // 3. Status wapas Senior Pending par revert karein
  const { error: updateErr } = await supabaseAdmin
    .from('leave_requests')
    .update({
      manager_status: 'pending',
      status: 'pending',
      manager_reviewed_at: null,
      reviewed_by: null,
      reviewed_at: null,
      remarks: reason ? `[Review Undone]: ${reason}` : null,
    })
    .eq('id', leaveId)
    .eq('manager_id', managerId);

  if (updateErr) return { error: updateErr.message };

  // 4. Employee ko update bhejein
  await supabaseAdmin.from('notifications').insert({
    user_id: leave.user_id,
    title: '⏳ Senior Decision Undone / Reverted',
    message: `${manager?.full_name || 'Senior'} ne aapki ${leave.start_date} ki leave ka decision undo kar diya hai. Ab yeh dobara pending hai.`,
  });

  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true };
}
export async function managerRevokeAndRejectLeaveAction(
  leaveId: string,
  managerId: string,
  rejectReason: string
) {
  if (!rejectReason?.trim()) {
    return { error: 'Reject karne ki wajah (Note) likhna zaroori hai.' };
  }

  const { data: manager } = await supabaseAdmin
    .from('employees')
    .select('full_name')
    .eq('id', managerId)
    .single();

  // 1. Leave check karein
  const { data: leave } = await supabaseAdmin
    .from('leave_requests')
    .select('id, status, manager_status, user_id, days_count, start_date')
    .eq('id', leaveId)
    .eq('manager_id', managerId)
    .single();

  if (!leave) {
    return { error: 'Leave request nahi mili ya aap authorized nahi hain.' };
  }

  // 2. Agar quota kat chuka tha (final approved tha), toh quota wapas refund karein
  if (leave.status === 'approved') {
    const { data: emp } = await supabaseAdmin
      .from('employees')
      .select('leaves_used')
      .eq('id', leave.user_id)
      .single();

    if (emp) {
      const newUsed = Math.max(0, Number(emp.leaves_used || 0) - Number(leave.days_count || 1));
      await supabaseAdmin
        .from('employees')
        .update({ leaves_used: newUsed })
        .eq('id', leave.user_id);
    }
  }

  // 3. Status ko Rejected karein aur Senior ka Note daalein
  const { error: updateErr } = await supabaseAdmin
    .from('leave_requests')
    .update({
      manager_status: 'rejected',
      status: 'rejected',
      reviewed_by: managerId,
      reviewed_at: new Date().toISOString(),
      manager_reviewed_at: new Date().toISOString(),
      remarks: `[Senior Ne Approval Wapas Liya]: ${rejectReason.trim()}`,
    })
    .eq('id', leaveId);

  if (updateErr) return { error: updateErr.message };

  // 4. Employee ko alert bhejein
  await supabaseAdmin.from('notifications').insert({
    user_id: leave.user_id,
    title: '❌ Leave Approval Cancelled & Rejected',
    message: `${manager?.full_name || 'Senior'} ne aapki ${leave.start_date} ki leave approval wapas lekar use Reject kar diya hai. Wajah: "${rejectReason.trim()}".`,
  });

  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true };
}
export async function getLeaveAttachmentAction(leaveId: string) {
  const { data, error } = await supabaseAdmin
    .from('leave_requests')
    .select('attachment_url')
    .eq('id', leaveId)
    .single();
  if (error) return { error: error.message };
  return { attachmentUrl: data?.attachment_url || null };
}