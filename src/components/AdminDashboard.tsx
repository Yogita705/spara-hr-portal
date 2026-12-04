'use client';

import { useState, useEffect, useRef, Fragment } from 'react';
import { useRouter } from 'next/navigation';
import {
  LogOut,
  Search,
  Bell,
  Calendar,
  IndianRupee,
  Package,
  Users,
  UserCheck,
  ShieldCheck,
  Check,
  X,
  Building2,
  FileText,
  AlertTriangle,
  MessageSquareText,
  ChevronRight,
  Clock,
  Menu,
  ArrowLeft,
  LayoutDashboard,
  ArrowUpRight,
  History,
} from 'lucide-react';
import {
  reviewLeaveAction,
  sendLeaveRemarkAction,
  revertLeaveApprovalAction,
  bossReviewAdvanceAction,
  accountsSettleAdvanceAction,
  updateStoreStatusAction,
  updateEmployeeRoleAction,
  applyLeaveAction,
  applyAdvanceAction,
  createStoreRequestAction,
  respondGuarantorAction,
  managerReviewLeaveAction,
  getLeaveAttachmentAction,
} from '@/app/actions/hr-actions';
import { createClient } from '@/lib/supabase/client';
import { RotateCcw } from 'lucide-react';
import { logoutAction } from '@/app/actions/auth-actions';

export default function AdminDashboard({
  currentUser,
  allLeaves = [],
  allAdvances = [],
  allStore = [],
  staffDirectory = [],
  myLeaves = [],
  myStore = [],
  guarantorRequests = [],
  teamLeaveRequests = [],
}: {
  currentUser: {
    id: string;
    full_name: string;
    emp_code: string;
    role: 'hr_mdo' | 'boss' | 'store' | 'accounts';
    annual_leave_quota: number;
    leaves_used: number;
  };
  allLeaves: any[];
  allAdvances: any[];
  allStore: any[];
  staffDirectory: any[];
  myLeaves: any[];
  myStore: any[];
  guarantorRequests: any[];
  teamLeaveRequests?: any[];
}) {
  const [tab, setTab] = useState<'overview' | 'leaves' | 'advances' | 'store' | 'history' | 'staff' | 'my'>('overview');

  const hasMdoAccess = ['boss', 'hr_mdo', 'accounts'].includes(currentUser.role);

  const canSeeLeaves = hasMdoAccess;
  const canSeeAdvances = hasMdoAccess;
  const canSeeStore = hasMdoAccess || currentUser.role === 'store';
  const canSeeStaff = hasMdoAccess;

  const [staffSearch, setStaffSearch] = useState('');
  const [leaveSearch, setLeaveSearch] = useState('');
  const [leaveDateFilter, setLeaveDateFilter] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'resolved'>('pending');
  const [queueFilter, setQueueFilter] = useState<'all' | 'leave' | 'store' | 'advance'>(
    currentUser.role === 'store' ? 'store' : 'leave'
  );
  const [advanceSearch, setAdvanceSearch] = useState('');
  const [advanceFilter, setAdvanceFilter] = useState<'all' | 'action' | 'done'>('action');
  const [storeSearch, setStoreSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState<'all' | 'action' | 'done'>('action');
  const [historyType, setHistoryType] = useState<'leaves' | 'advances' | 'store'>(
    canSeeLeaves ? 'leaves' : canSeeAdvances ? 'advances' : 'store'
  );
  const [historySearch, setHistorySearch] = useState('');
  const [historyOutcome, setHistoryOutcome] = useState<'all' | 'approved' | 'rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [msgIsError, setMsgIsError] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true); // Desktop hide/show
  const [mobileOpen, setMobileOpen] = useState(false);  // Mobile hide/show

  // Active dialog popup state
  const [activeAction, setActiveAction] = useState<{ id: string; type: 'remark' | 'reject' | 'revoke' | 'approve'; applicantName: string; module?: 'leave' | 'advance' | 'store'; detail?: string } | null>(null);
  const [actionInput, setActionInput] = useState('');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showResolvedLeaves, setShowResolvedLeaves] = useState(false);
  const [expandedMobileIds, setExpandedMobileIds] = useState<Record<string, boolean>>({});
  const toggleMobileExpand = (id: string) =>
    setExpandedMobileIds((prev) => ({ ...prev, [id]: !prev[id] }));

  // Employee 360° Complete History Drawer & Global Quick Search
  const [selectedEmployee, setSelectedEmployee] = useState<any | null>(null);
  const [empHistoryTab, setEmpHistoryTab] = useState<'all' | 'leaves' | 'advances' | 'store' | 'guarantor'>('all');
  const [globalEmpQuery, setGlobalEmpQuery] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);

  const openEmployeeHistory = (empOrPartial: any, fallbackUserId?: string) => {
    const targetId = empOrPartial?.id || fallbackUserId;
    const fullRecord =
      staffDirectory.find((s) => s.id === targetId) ||
      staffDirectory.find((s) => empOrPartial?.emp_code && s.emp_code === empOrPartial.emp_code) ||
      (empOrPartial ? { ...empOrPartial, id: targetId } : null);
    if (!fullRecord) return;
    setSelectedEmployee(fullRecord);
    setEmpHistoryTab('all');
    setGlobalSearchOpen(false);
    setGlobalEmpQuery('');
  };

  const globalEmpMatches = globalEmpQuery.trim()
    ? staffDirectory
        .filter((s) => {
          const q = globalEmpQuery.toLowerCase();
          return (
            s.full_name?.toLowerCase().includes(q) ||
            s.emp_code?.toLowerCase().includes(q) ||
            s.department?.toLowerCase().includes(q)
          );
        })
        .slice(0, 7)
    : [];

    const router = useRouter();

    useEffect(() => {
      const supabase = createClient();
      let timer: ReturnType<typeof setTimeout> | null = null;
      const triggerRefresh = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 800);
      };
      const channel = supabase
      .channel('admin-live-feed')
      .on('broadcast', { event: 'refresh' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, triggerRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'advance_requests' }, triggerRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'store_requests' }, triggerRefresh)
        .subscribe();
      return () => {
        if (timer) clearTimeout(timer);
        supabase.removeChannel(channel);
      };
    }, [router]);
  
    const openLeaveAttachment = async (leaveId: string, initialRaw?: string | null) => {
      try {
        let raw = initialRaw;
        if (raw === '__LAZY__') {
          const res = await getLeaveAttachmentAction(leaveId);
          if (res?.error || !res?.attachmentUrl) {
            alert(res?.error || 'Attachment not found.');
            return;
          }
          raw = res.attachmentUrl;
        }
        if (!raw) {
          alert('No attachment uploaded.');
          return;
        }

        let targetUrl = raw;
        if (!raw.startsWith('data:') && !raw.startsWith('http://') && !raw.startsWith('https://')) {
          targetUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/leave-attachments/${raw.replace(/^\/+/, '')}`;
        }

        const isImage =
          raw.startsWith('data:image/') ||
          /\.(jpg|jpeg|png|webp|gif)($|\?)/i.test(raw);

        // Convert base64 data URL to native Blob URL for 100% smooth, unblocked viewing
        if (targetUrl.startsWith('data:')) {
          try {
            const [meta, b64Data] = targetUrl.split(',');
            const mime = meta.match(/:(.*?);/)?.[1] || (isImage ? 'image/jpeg' : 'application/pdf');
            const binary = atob(b64Data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: mime });
            targetUrl = URL.createObjectURL(blob);
          } catch {}
        }

        setPreviewAttachment({ url: targetUrl, isImage });
      } catch {
        alert('Unable to open attachment.');
      }
    };

  const showFeedback = (text: string, isError = false) => {
    setMsgIsError(isError);
    setMsg(text);
  };

  const runRowAction = async (
    rowId: string,
    fn: () => Promise<{ success?: boolean; error?: string } | undefined>,
    successMsg?: string
  ) => {
    if (busyId) return false;
    setBusyId(rowId);
    try {
      const res = await fn();
      if (res?.error) {
        showFeedback(res.error, true);
        return false;
      }
      if (successMsg) showFeedback(successMsg, false);
      router.refresh();
      return true;
    } catch {
      showFeedback('Network error. Please try again.', true);
      return false;
    } finally {
      setBusyId(null);
    }
  };
// In-App Attachment Viewer State (Bypasses iOS/Safari popup restrictions)
const [previewAttachment, setPreviewAttachment] = useState<{ url: string; isImage: boolean } | null>(null);
  // Real-time toast state with distinct alert categories
  const [liveToast, setLiveToast] = useState<{
    type: 'leave' | 'advance' | 'store';
    title: string;
    desc: string;
    targetTab: 'leaves' | 'advances' | 'store';
  } | null>(null);

  // Track previous counts to detect fresh arrivals
  const prevLeavesCount = useRef(allLeaves.length);
  const prevAdvancesCount = useRef(allAdvances.length);
  const prevStoreCount = useRef(allStore.length);

  // High-End Loud Chime + Professional AI Voice Announcement
  const playVoiceAlert = (kind: 'leave' | 'advance' | 'store', detail?: string) => {
    try {
      // 1. Loud Executive Chime (Volume boosted to 0.75)
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880.00, ctx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.75, ctx.currentTime); // LOUD volume
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      setTimeout(() => { ctx.close().catch(() => {}); }, 600);

      // 2. High-End Spoken Voice Alert
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel(); // Clear any previous queue
        
        let spokenText = '';
        if (kind === 'leave') {
          spokenText = `Attention! You have received a new leave request ${detail ? `from ${detail}` : ''}.`;
        } else if (kind === 'advance') {
          spokenText = `Alert! You have received a new salary advance request ${detail ? `for ${detail}` : ''}.`;
        } else {
          spokenText = `Notification! New request received.`;
        }

        const utterance = new SpeechSynthesisUtterance(spokenText);
        utterance.volume = 1.0; // Max Loudness (100%)
        utterance.rate = 0.95;  // Clear, crisp enterprise delivery speed
        utterance.pitch = 1.05; // Natural vocal tone

        // Pick clear English female/assistant voice if available
        const voices = window.speechSynthesis.getVoices();
        const preferredVoice = voices.find(
          (v) =>
            v.lang.startsWith('en') &&
            (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Zira') || v.name.includes('Samantha'))
        );
        if (preferredVoice) utterance.voice = preferredVoice;

        // Speak right after chime
        setTimeout(() => {
          window.speechSynthesis.speak(utterance);
        }, 200);
      }
    } catch {}
  };

  // Request browser desktop notification permission on first load
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    }
  }, []);

  // Personal Desk state (Matches Mobile Staff View Flow)
  const [mySubTab, setMySubTab] = useState<'home' | 'leave' | 'advance' | 'store'>('home');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Leave Form
  const [leaveType, setLeaveType] = useState<'full_day' | 'half_day' | 'short_leave'>('full_day');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [leaveReasonCategory, setLeaveReasonCategory] = useState('');
  const [leaveCustomReason, setLeaveCustomReason] = useState('');
  const [leaveAttachment, setLeaveAttachment] = useState<string | null>(null);
  const [leaveAttachmentName, setLeaveAttachmentName] = useState('');

  const myComputedDays = () => {
    if (leaveType === 'half_day' || leaveType === 'short_leave') return 0.5;
    if (!startDate) return 1;
    const s = new Date(startDate);
    const e = new Date(endDate || startDate);
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 1;
  };

  const isMyMarriage = leaveReasonCategory.includes('Marriage') || leaveReasonCategory.includes('Shaadi');
  const isMySick = (leaveReasonCategory.includes('Sick') || leaveReasonCategory.includes('Doctor') || leaveReasonCategory.includes('Bimari')) && myComputedDays() > 2;
  const isMyAttachmentRequired = isMyMarriage || isMySick;

  const myRemainingLeaves = Math.max(0, Number(currentUser.annual_leave_quota) - Number(currentUser.leaves_used));

  // Advance Form
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceEmi, setAdvanceEmi] = useState<1 | 2 | 3>(3);
  const [advanceReason, setAdvanceReason] = useState('');
  const [selectedGuarantors, setSelectedGuarantors] = useState<string[]>([]);
  const [guarantorSearch, setGuarantorSearch] = useState('');

  const myFilteredGuarantors = staffDirectory.filter(
    (e) =>
      e.id !== currentUser.id &&
      (e.full_name?.toLowerCase().includes(guarantorSearch.toLowerCase()) ||
        e.emp_code?.toLowerCase().includes(guarantorSearch.toLowerCase()) ||
        e.department?.toLowerCase().includes(guarantorSearch.toLowerCase()))
  );

  const toggleMyGuarantor = (id: string) => {
    if (selectedGuarantors.includes(id)) {
      setSelectedGuarantors(selectedGuarantors.filter((g) => g !== id));
    } else if (selectedGuarantors.length < 4) {
      setSelectedGuarantors([...selectedGuarantors, id]);
    }
  };

  // Store Form
  const [storeTitle, setStoreTitle] = useState('');
  const [storeDesc, setStoreDesc] = useState('');
  const [storeCat, setStoreCat] = useState<'uniform' | 'stationery' | 'laptop_repair' | 'tools_other'>('uniform');

  const isAccounts = !hasMdoAccess;
  const isStore = currentUser.role === 'store';
  const isPrabhSir = currentUser.role === 'boss' || ['MD-001', 'MD-002'].includes(currentUser.emp_code);

  const visibleAdvances = isAccounts
    ? allAdvances.filter((a) => ['approved_for_accounts', 'paid_settled'].includes(a.status))
    : allAdvances;
  const visibleStore = isStore
    ? allStore.filter((s) => ['approved_to_store', 'issued_completed'].includes(s.status))
    : allStore;

    const advPriority: Record<string, number> = {
      pending_boss: 0,
      approved_for_accounts: 1,
      waiting_guarantors: 2,
      paid_settled: 3,
      rejected_by_boss: 4,
      guarantor_rejected: 5,
    };
  
    const filteredAdvances = visibleAdvances
      .filter((a) => {
        const q = advanceSearch.toLowerCase();
        const matchesSearch =
          !q ||
          a.applicant?.full_name?.toLowerCase().includes(q) ||
          a.applicant?.emp_code?.toLowerCase().includes(q) ||
          a.reason?.toLowerCase().includes(q);
        if (!matchesSearch) return false;
        const isDone = ['paid_settled', 'rejected_by_boss', 'guarantor_rejected'].includes(a.status);
        if (advanceFilter === 'action') return !isDone;
        if (advanceFilter === 'done') return isDone;
        return true;
      })
      .sort((a, b) => (advPriority[a.status] ?? 9) - (advPriority[b.status] ?? 9));
  
    const storePriority: Record<string, number> = {
      pending_mdo: 0,
      approved_to_store: 1,
      issued_completed: 2,
      rejected_by_mdo: 3,
    };
  
    const filteredStore = visibleStore
      .filter((s) => {
        const q = storeSearch.toLowerCase();
        const matchesSearch =
          !q ||
          s.title?.toLowerCase().includes(q) ||
          s.applicant?.full_name?.toLowerCase().includes(q) ||
          s.applicant?.emp_code?.toLowerCase().includes(q) ||
          s.category?.toLowerCase().includes(q);
        if (!matchesSearch) return false;
        const isDone = ['issued_completed', 'rejected_by_mdo'].includes(s.status);
        if (storeFilter === 'action') return !isDone;
        if (storeFilter === 'done') return isDone;
        return true;
      })
      .sort((a, b) => (storePriority[a.status] ?? 9) - (storePriority[b.status] ?? 9));

  const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const formatDate = (d?: string | null) => {
    if (!d) return '';
    const [y, m, day] = d.slice(0, 10).split('-');
    return y && m && day ? `${day}/${m}/${y}` : d;
  };

  const formatAppliedAt = (ts?: string | null) => {
    if (!ts) return '';
    const dt = new Date(ts);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(dt);
  };

  const formatLeaveDuration = (l: any) => {
    if (l.type === 'full_day') {
      const d = Number(l.days_count || 1);
      return `${d} ${d === 1 ? 'Day' : 'Days'}`;
    }
    if (l.type === 'half_day') return 'Half Day';
    if (l.type === 'short_leave') return 'Short Leave';
    return `${l.type?.replace('_', ' ') || 'Leave'} (${l.days_count || 1}d)`;
  };

  const parseLeaveNotes = (raw?: string | null): Array<{ sender: string; role?: string; text: string; at?: string }> => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
    return [{ sender: 'Management', text: String(raw), at: '' }];
  };

  const formatReason = (raw?: string | null) => {
    if (!raw) return '—';
    return (
      raw
        .trim()
        .replace(/^Bimari \(Sick\)/i, 'Sick')
        .replace(/^Shaadi \(Marriage\)/i, 'Marriage')
        .replace(/^Gharelu Kaam \(Personal\)/i, 'Personal Work')
        .replace(/^Gaon Jaana \(Native\)/i, 'Native Visit')
        .replace(/^शादी\s*[:\-]\s*/i, 'Marriage: ')
        .replace(/^शादी$/i, 'Marriage')
        .replace(/^घरेलू काम\s*[:\-]\s*/i, 'Personal: ')
        .replace(/^घरेलू काम$/i, 'Personal Work')
        .replace(/^Other:\s*/i, '') || '—'
    );
  };

  const canActOnLeave = (l: any) =>
    l.status === 'pending' &&
    l.manager_status !== 'pending' &&
    (!l.applicant?.specific_approver_id || l.applicant?.specific_approver_id === currentUser.id) &&
    (!l.applicant?.specific_approver_id || l.applicant?.specific_approver_id === currentUser.id) && (!l.applicant?.boss_approval_only || currentUser.role === 'boss');

    const pendingLeavesCount = allLeaves.filter((l) => canActOnLeave(l)).length;
    const workforceStaff = staffDirectory.filter((s) => s.role !== 'boss');
    const workforceIds = new Set(workforceStaff.map((s) => s.id));
    const onLeaveTodayList = allLeaves.filter((l) => {
      if (l.status !== 'approved') return false;
      const s = String(l.start_date || '').slice(0, 10);
      const e = String(l.end_date || l.start_date || '').slice(0, 10);
      return s <= todayIST && e >= todayIST && (!workforceIds.size || workforceIds.has(l.user_id));
    });
    const onLeaveTodayCount = new Set(onLeaveTodayList.map((l) => l.user_id).filter(Boolean)).size;

  const bossPendingAdvances = allAdvances.filter((a) => a.status === 'pending_boss');
  const accountsPayableAdvances = allAdvances.filter((a) => a.status === 'approved_for_accounts');
  const settledAdvances = allAdvances.filter((a) => a.status === 'paid_settled');

  const bossPendingAmount = bossPendingAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const accountsPayableAmount = accountsPayableAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const settledAdvancesAmount = settledAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const totalExposureAmount = bossPendingAmount + accountsPayableAmount;

  const pendingMdoStoreCount = allStore.filter((s) => s.status === 'pending_mdo').length;
  const readyToIssueStoreCount = allStore.filter((s) => s.status === 'approved_to_store').length;
  const issuedStoreCount = allStore.filter((s) => s.status === 'issued_completed').length;
  const lockedStaffCount = staffDirectory.filter((s) => s.isLocked).length;

  const bossMyActionCount = pendingLeavesCount + bossPendingAdvances.length + pendingMdoStoreCount;

  const actionAdvancesCount = isAccounts
    ? accountsPayableAdvances.length
    : allAdvances.filter((a) => ['waiting_guarantors', 'pending_boss', 'approved_for_accounts'].includes(a.status)).length;
  const actionStoreCount = isStore
    ? readyToIssueStoreCount
    : pendingMdoStoreCount + readyToIssueStoreCount;

  const filteredStaff = staffDirectory.filter(
    (s) =>
      s.full_name?.toLowerCase().includes(staffSearch.toLowerCase()) ||
      s.emp_code?.toLowerCase().includes(staffSearch.toLowerCase()) ||
      s.department?.toLowerCase().includes(staffSearch.toLowerCase())
  );

  const leavePriority: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };

  const filteredLeaves = allLeaves
    .filter((l) => {
      const matchesSearch =
        l.applicant?.full_name?.toLowerCase().includes(leaveSearch.toLowerCase()) ||
        l.applicant?.emp_code?.toLowerCase().includes(leaveSearch.toLowerCase()) ||
        l.applicant?.department?.toLowerCase().includes(leaveSearch.toLowerCase());
      if (!matchesSearch) return false;
      if (leaveDateFilter) {
        const overlapsDate =
          l.start_date <= leaveDateFilter && (l.end_date || l.start_date) >= leaveDateFilter;
        if (!overlapsDate) return false;
      }
      if (filterStatus === 'pending') return l.status === 'pending';
      if (filterStatus === 'resolved') return l.status !== 'pending';
      return true;
    })
    .sort((a, b) => (leavePriority[a.status] ?? 9) - (leavePriority[b.status] ?? 9));

  // Tab Title Alert
  const totalPending = pendingLeavesCount + actionAdvancesCount + actionStoreCount;
  useEffect(() => {
    if (totalPending > 0) {
      document.title = `(${totalPending}) 🔔 New Requests - SPARA Authority`;
    } else {
      document.title = `SPARA Corporation - Authority Portal`;
    }
  }, [totalPending]);

  // Detect new arrivals & trigger distinct toast, sound, and OS desktop notification
  useEffect(() => {
    if (allLeaves.length > prevLeavesCount.current) {
      const latest = allLeaves[0];
      playVoiceAlert('leave', latest?.applicant?.full_name);
      setLiveToast({
        type: 'leave',
        title: 'NEW LEAVE REQUEST',
        desc: `${latest?.applicant?.full_name || 'Staff'} (${latest?.applicant?.emp_code || 'EMP'}) scheduled ${formatLeaveDuration(latest)} starting ${formatDate(latest?.start_date)}.`,
        targetTab: 'leaves',
      });
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const notif = new Notification(`[ACTION REQUIRED] Leave: ${latest?.applicant?.full_name || 'Staff'}`, {
          body: `📅 Period: ${formatDate(latest?.start_date)} (${latest?.days_count || 1}d) • Dept: ${latest?.applicant?.department || 'Operations'}`,
          tag: 'spara-leave-inbound',
        } as NotificationOptions);
        notif.onclick = () => { window.focus(); setTab('leaves'); };
      }
    } else if (allAdvances.length > prevAdvancesCount.current) {
      const latest = allAdvances[0];
      playVoiceAlert('advance', `rupees ${Number(latest?.amount || 0).toLocaleString('en-IN')}`);
      setLiveToast({
        type: 'advance',
        title: 'NEW SALARY ADVANCE REQUEST',
        desc: `${latest?.applicant?.full_name || 'Staff'} (${latest?.applicant?.emp_code || 'EMP'}) filed advance ₹${Number(latest?.amount || 0).toLocaleString('en-IN')}. Guarantor pipeline active.`,
        targetTab: 'advances',
      });
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const notif = new Notification(`⚡ Advance Request: ₹${Number(latest?.amount || 0).toLocaleString('en-IN')}`, {
          body: `Applicant: ${latest?.applicant?.full_name} (${latest?.applicant?.emp_code})\nGuarantor Pipeline: Active • Action Needed`,
          tag: 'spara-advance-inbound',
        } as NotificationOptions);
        notif.onclick = () => { window.focus(); setTab('advances'); };
      }
    } else if (allStore.length > prevStoreCount.current) {
      const latest = allStore[0];
      playVoiceAlert('store', latest?.title);
      setLiveToast({
        type: 'store',
        title: 'LOGISTICS INDENT • MDO APPROVAL REQUIRED',
        desc: `New store ticket: "${latest?.title || 'Item'}" logged under [${(latest?.category || 'general').toUpperCase()}] by ${latest?.applicant?.full_name || 'Staff'}.`,
        targetTab: 'store',
      });
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const notif = new Notification(`📦 Store Indent: [${(latest?.category || 'general').toUpperCase()}]`, {
          body: `Item: ${latest?.title}\nRequested by: ${latest?.applicant?.full_name} (${latest?.applicant?.emp_code})`,
          tag: 'spara-store-inbound',
        } as NotificationOptions);
      }
    }

    prevLeavesCount.current = allLeaves.length;
    prevAdvancesCount.current = allAdvances.length;
    prevStoreCount.current = allStore.length;
  }, [allLeaves.length, allAdvances.length, allStore.length]);

  const getInitials = (name?: string) => {
    if (!name) return 'SP';
    return name
      .replace(/^(Mr\.|Mrs\.|Ms\.|Dr\.)\s+/i, '')
      .split(' ')
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const getApproverName = (item: any) => {
    const directName =
      item?.approver?.full_name ||
      item?.reviewer?.full_name ||
      item?.actioned_by_user?.full_name ||
      item?.reviewed_by_user?.full_name ||
      item?.approved_by_user?.full_name ||
      item?.mdo_reviewer?.full_name ||
      item?.boss_reviewer?.full_name ||
      item?.settler?.full_name;
    if (directName) return directName;

    const actorId =
      item?.approved_by ||
      item?.reviewed_by ||
      item?.actioned_by ||
      item?.rejected_by ||
      item?.settled_by ||
      item?.boss_id ||
      item?.mdo_id ||
      item?.updated_by;
    if (!actorId) return '';

    if (actorId === currentUser.id) return currentUser.full_name;
    const found = staffDirectory.find((s) => s.id === actorId);
    if (found?.full_name) return found.full_name;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(actorId)) ? '' : String(actorId);
  };

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; style: string; dot: string }> = {
      approved: { label: 'Approved', style: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
      paid_settled: { label: 'Settled', style: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
      issued_completed: { label: 'Issued', style: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
      approved_for_accounts: { label: 'At Accounts', style: 'border-sky-200 bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
      approved_to_store: { label: 'At Store', style: 'border-purple-200 bg-purple-50 text-purple-700', dot: 'bg-purple-500' },
      pending_boss: { label: 'Boss Review', style: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
      waiting_guarantors: { label: '4 Guarantors', style: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
      pending_mdo: { label: 'MDO Review', style: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
      rejected: { label: 'Rejected', style: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
      rejected_by_boss: { label: 'Rejected', style: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
      rejected_by_mdo: { label: 'Rejected', style: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
      guarantor_rejected: { label: 'Declined', style: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
    };
    const cfg = map[status] || {
      label: 'Pending',
      style: 'border-amber-200 bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
    };
    return (
      <span className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.style}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
        {cfg.label}
      </span>
    );
  };

  const getLeaveStatusBadge = (l: any) => {
    if (l.status === 'approved') {
      return (
        <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Approved
        </span>
      );
    }
    if (l.status === 'rejected') {
      return (
        <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          Rejected
        </span>
      );
    }
    if (l.manager_status === 'approved') {
      return (
        <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
          MDO Review
        </span>
      );
    }
    if (l.manager_id && l.manager_status === 'pending') {
      return (
        <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
          Mgr Review
        </span>
      );
    }
    if (l.applicant?.boss_approval_only) {
      return (
        <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
          <span className="h-1.5 w-1.5 rounded-full bg-purple-500 animate-pulse" />
          Boss Review
        </span>
      );
    }

    return (
      <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Pending
      </span>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F4F6F9] text-slate-900 font-sans antialiased selection:bg-slate-900 selection:text-white">
      {/* Mobile Dark Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm md:hidden transition-opacity"
        />
      )}

      {/* ================= 1. COLLAPSIBLE NAVIGATION SIDEBAR ================= */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-56 flex-col justify-between border-r border-zinc-800/80 bg-[#090D16] text-zinc-300 transition-all duration-300 ease-in-out ${
          sidebarOpen ? 'md:translate-x-0' : 'md:-translate-x-full'
        } ${mobileOpen ? 'translate-x-0 shadow-2xl ring-1 ring-white/10' : '-translate-x-full'}`}
      >
        <div>
          {/* Brand Header with subtle glow */}
          <div className="flex h-14 items-center justify-between border-b border-zinc-800/70 px-4">
          <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 font-bold text-slate-950 text-xs">
                S
              </div>
              <div>
                <div className="text-xs font-semibold tracking-tight text-zinc-100">SPARA HR</div>
                <div className="text-[10px] text-zinc-400">People Operations</div>
              </div>
            </div>
            <button
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMobileOpen(false);
                } else {
                  setSidebarOpen(false);
                }
              }}
              title="Hide Sidebar"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Nav Links */}
          <div className="p-3 space-y-1">
            <div className="px-3 py-2 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              Management Modules
            </div>

            <button
              onClick={() => { setTab('overview'); setMobileOpen(false); }}
              className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                tab === 'overview'
                  ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                  : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <LayoutDashboard className={`h-4 w-4 transition-colors ${tab === 'overview' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                <span className="tracking-tight">Dashboard</span>
              </div>
              {totalPending > 0 && (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 tabular-nums">
                  {totalPending}
                </span>
              )}
            </button>

            {canSeeLeaves && (
              <button
                onClick={() => { setTab('leaves'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'leaves'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className={`h-4 w-4 transition-colors ${tab === 'leaves' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Leave Requests</span>
                </div>
                {pendingLeavesCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 tabular-nums">
                    {pendingLeavesCount}
                  </span>
                )}
              </button>
            )}

{canSeeAdvances && (
              <button
                onClick={() => { setTab('advances'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'advances'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <IndianRupee className={`h-4 w-4 transition-colors ${tab === 'advances' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Salary Advances</span>
                </div>
                {actionAdvancesCount > 0 && (
                  <span className="font-mono text-[10px] font-semibold text-zinc-200 bg-zinc-800 border border-zinc-700 px-1.5 py-0.2 rounded">
                    {actionAdvancesCount}
                  </span>
                )}
              </button>
            )}

            {canSeeStore && (
              <button
                onClick={() => { setTab('store'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'store'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Package className={`h-4 w-4 transition-colors ${tab === 'store' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Store &amp; Repairs</span>
                </div>
                {actionStoreCount > 0 && (
                  <span className="font-mono text-[10px] font-semibold text-zinc-200 bg-zinc-800 border border-zinc-700 px-1.5 py-0.2 rounded">
                    {actionStoreCount}
                  </span>
                )}
              </button>
            )}

{canSeeStaff && (
              <button
                onClick={() => { setTab('staff'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'staff'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className={`h-4 w-4 transition-colors ${tab === 'staff' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Staff Directory</span>
                </div>
                <span className="text-[10px] font-mono text-zinc-500">{staffDirectory.length}</span>
              </button>
            )}

            {!isPrabhSir && (
              <button
                onClick={() => { setTab('my'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'my'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <UserCheck className={`h-4 w-4 transition-colors ${tab === 'my' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Personal Desk</span>
                </div>
                <span className="text-[10px] font-mono text-zinc-400">
                  {myRemainingLeaves}d
                </span>
              </button>
            )}

            {(canSeeLeaves || canSeeAdvances || canSeeStore) && (
              <button
                onClick={() => { setTab('history'); setMobileOpen(false); }}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  tab === 'history'
                    ? 'bg-zinc-800/90 font-semibold text-white ring-1 ring-white/10 shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <History className={`h-4 w-4 transition-colors ${tab === 'history' ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} />
                  <span className="tracking-tight">Action History</span>
                </div>
                <span className="text-[10px] font-mono text-zinc-500">
                  {(canSeeLeaves ? allLeaves.filter((l) => l.status !== 'pending').length : 0) +
                    (canSeeAdvances ? visibleAdvances.filter((a) => ['paid_settled', 'rejected_by_boss', 'guarantor_rejected'].includes(a.status)).length : 0) +
                    (canSeeStore ? visibleStore.filter((s) => ['issued_completed', 'rejected_by_mdo'].includes(s.status)).length : 0)}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* User Card at bottom of sidebar */}
        <div className="border-t border-zinc-800/80 p-3">
          <div className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/80 p-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 font-bold text-emerald-400 border border-emerald-500/30 text-xs">
                {getInitials(currentUser.full_name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-100">{currentUser.full_name}</p>
                <p className="text-[10px] text-zinc-400 font-mono">
                  {currentUser.emp_code} · <span className="uppercase text-emerald-400 font-semibold">{currentUser.role === 'hr_mdo' ? 'HR / MDO' : currentUser.role === 'accounts' ? 'Accounts' : currentUser.role === 'store' ? 'Store' : 'Management'}</span>
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowLogoutConfirm(true)}
              title="Logout"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ================= 2. MAIN WORKSPACE WITH GRIDS & SOFTWARE AESTHETICS ================= */}
      <div className={`flex-1 min-w-0 flex flex-col h-[100dvh] overflow-hidden transition-all duration-300 ${sidebarOpen ? 'md:ml-56' : 'md:ml-0'} ml-0`}>
        {/* Top Breadcrumb, Employee Lookup & Status Bar */}
        <header className="shrink-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl px-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMobileOpen(!mobileOpen);
                } else {
                  setSidebarOpen(!sidebarOpen);
                }
              }}
              className="rounded-lg border border-slate-200/90 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition active:scale-95 shadow-2xs"
              title={sidebarOpen ? 'Hide Sidebar (Full Width)' : 'Show Sidebar'}
              aria-label="Toggle Sidebar"
            >
              <Menu className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="hidden sm:inline font-mono text-[11px] text-slate-400 uppercase tracking-wider">spara</span>
              <ChevronRight className="hidden sm:inline h-3 w-3 text-slate-300" />
              <span className="rounded-md bg-slate-100/90 px-2 py-0.5 font-semibold text-slate-900 capitalize tracking-tight">
                {tab === 'overview' ? 'Dashboard' : tab.replace('_', ' ')}
              </span>
            </div>
          </div>

          {/* Global Employee 360° Quick Search */}
          <div className="relative flex-1 max-w-xs sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Find employee history (name / code)..."
              value={globalEmpQuery}
              onFocus={() => setGlobalSearchOpen(true)}
              onChange={(e) => {
                setGlobalEmpQuery(e.target.value);
                setGlobalSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setGlobalSearchOpen(false);
                } else if (e.key === 'Enter' && globalEmpMatches.length > 0) {
                  openEmployeeHistory(globalEmpMatches[0]);
                }
              }}
              className="h-8 w-full rounded-lg border border-slate-200/90 bg-slate-50/70 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:bg-white transition"
            />
            {globalEmpQuery && (
              <button
                type="button"
                onClick={() => {
                  setGlobalEmpQuery('');
                  setGlobalSearchOpen(false);
                }}
                className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"
                aria-label="Clear employee search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {globalSearchOpen && globalEmpQuery.trim() && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setGlobalSearchOpen(false)}
                />
                <div className="absolute left-0 right-0 top-10 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-slate-950/5">
                  {globalEmpMatches.length > 0 ? (
                    <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {globalEmpMatches.map((emp) => {
                        const left = Math.max(0, Number(emp.annual_leave_quota || 0) - Number(emp.leaves_used || 0));
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => openEmployeeHistory(emp)}
                            className="flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left hover:bg-slate-50 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[10px] font-bold text-white">
                                {getInitials(emp.full_name)}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900">{emp.full_name}</p>
                                <p className="truncate font-mono text-[10px] text-slate-500">
                                  {emp.emp_code} · {emp.department || 'Staff'}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                              {left}d left
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-3 py-4 text-center text-xs text-slate-400">
                      No employee matching &ldquo;{globalEmpQuery}&rdquo;
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Synced</span>
            </div>
            <button
              onClick={() => {
                if (pendingLeavesCount > 0) setTab('leaves');
                else if (actionAdvancesCount > 0) setTab('advances');
                else if (actionStoreCount > 0) setTab('store');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition shadow-2xs"
            >
              <Bell className={`h-3.5 w-3.5 shrink-0 ${totalPending > 0 ? 'text-slate-700' : 'text-slate-400'}`} />
              <span className="hidden sm:inline text-[11px] font-medium tabular-nums">
                {totalPending > 0 ? `${totalPending} Pending` : 'All Clear'}
              </span>
              {totalPending > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
            </button>
          </div>
        </header>

        {/* Content View */}
        <main className="flex-1 overflow-y-auto overscroll-contain px-3.5 pt-4 pb-24 sm:px-5 sm:pt-4 sm:pb-6">
        <div className="w-full space-y-4 sm:space-y-5">
        {msg && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold shadow-2xs ${
                msgIsError
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{msg}</span>
              <button
                onClick={() => { setMsg(''); setMsgIsError(false); }}
                className={msgIsError ? 'text-rose-700 hover:text-rose-900' : 'text-emerald-700 hover:text-emerald-900'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Team Leave Approval Banner (if this authority is a reporting senior for anyone) */}
          {teamLeaveRequests.length > 0 && (
            <div className="rounded-xl border border-sky-300 bg-sky-50/80 p-3.5 sm:p-4 shadow-2xs">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-950 uppercase tracking-wide">
                <Calendar className="h-4 w-4 text-sky-700" />
                Team Leave Approval Needed ({teamLeaveRequests.length})
              </div>
              <div className="mt-2 space-y-2">
                {teamLeaveRequests.map((tl) => {
                  const app = Array.isArray(tl.applicant) ? tl.applicant[0] : tl.applicant;
                  const isBusy = busyId === tl.id;
                  return (
                    <div
                      key={tl.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-sky-200 bg-white p-3 text-xs"
                    >
                      <span className="text-slate-800 leading-relaxed">
                        <strong>{app?.full_name}</strong> ({app?.emp_code}) applied for{' '}
                        <strong>{formatLeaveDuration(tl)}</strong> on{' '}
                        <strong>{formatDate(tl.start_date)}</strong>
                        {tl.reason ? ` — ${formatReason(tl.reason)}` : ''}
                      </span>
                      <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                        <button
                          disabled={isBusy}
                          onClick={() => runRowAction(tl.id, () => managerReviewLeaveAction(tl.id, currentUser.id, true), `Forwarded ${app?.full_name}'s leave to MDO.`)}
                          className="rounded-lg bg-emerald-600 px-3 py-2 sm:py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Yes · Forward to MDO'}
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={() => runRowAction(tl.id, () => managerReviewLeaveAction(tl.id, currentUser.id, false), `Declined ${app?.full_name}'s leave.`)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 sm:py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          No · Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Guarantor Permission Banner if needed */}
          {guarantorRequests.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 sm:p-4 shadow-2xs">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900 uppercase tracking-wide">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                Guarantor Consent Action Pending
              </div>
              <div className="mt-2 space-y-2">
                {guarantorRequests.map((gr) => {
                  const adv = Array.isArray(gr.advance) ? gr.advance[0] : gr.advance;
                  const app = Array.isArray(adv?.applicant) ? adv.applicant[0] : adv?.applicant;
                  const isBusy = busyId === gr.advance_id;
                  return (
                    <div
                      key={gr.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-amber-200 bg-white p-3 text-xs"
                    >
                      <span className="text-slate-800 leading-relaxed">
                        <strong>{app?.full_name}</strong> requested ₹<strong>{Number(adv?.amount).toLocaleString('en-IN')}</strong> advance and nominated you as Guarantor.
                      </span>
                      <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                        <button
                          disabled={isBusy}
                          onClick={() => runRowAction(gr.advance_id, () => respondGuarantorAction(gr.advance_id, currentUser.id, true), 'Guarantor consent accepted.')}
                          className="rounded-lg bg-emerald-600 px-3 py-2 sm:py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Accept'}
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={() => runRowAction(gr.advance_id, () => respondGuarantorAction(gr.advance_id, currentUser.id, false), 'Guarantor consent declined.')}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 sm:py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= FULL-PAGE DASHBOARD OVERVIEW (LINEAR / STRIPE PRECISION) ================= */}
          {tab === 'overview' && (() => {
            const readableDate = new Intl.DateTimeFormat('en-IN', {
              timeZone: 'Asia/Kolkata',
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }).format(new Date());

            const kpis =
              hasMdoAccess
                ? [
                    {
                      label: 'Pending Approvals',
                      value: String(bossMyActionCount),
                      sub: `${pendingLeavesCount} Leave · ${bossPendingAdvances.length} Advance · ${pendingMdoStoreCount} Store`,
                      icon: Clock,
                      iconClass: bossMyActionCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab(pendingLeavesCount > 0 ? 'leaves' : bossPendingAdvances.length > 0 ? 'advances' : 'store'),
                    },
                    {
                      label: 'Staff Present Today',
                      value: `${Math.max(0, workforceStaff.length - onLeaveTodayCount)} / ${workforceStaff.length}`,
                      sub: onLeaveTodayCount > 0 ? `${onLeaveTodayCount} on leave today` : 'Everyone is present',
                      icon: Users,
                      iconClass: onLeaveTodayCount > 0 ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('leaves'),
                    },
                    {
                      label: 'Pending Advances',
                      value: `₹${totalExposureAmount.toLocaleString('en-IN')}`,
                      sub: `${bossPendingAdvances.length} with Boss · ${accountsPayableAdvances.length} to pay`,
                      icon: IndianRupee,
                      iconClass: 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('advances'),
                    },
                    {
                      label: 'Guarantors Busy',
                      value: String(lockedStaffCount),
                      sub: `${Math.max(0, staffDirectory.length - lockedStaffCount)} staff free to guarantee`,
                      icon: ShieldCheck,
                      iconClass: lockedStaffCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('staff'),
                    },
                  ]
                : currentUser.role === 'hr_mdo'
                ? [
                    {
                      label: 'Pending Leaves',
                      value: String(pendingLeavesCount),
                      sub: pendingLeavesCount > 0 ? 'Waiting for your review' : 'All requests cleared',
                      icon: Calendar,
                      iconClass: pendingLeavesCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('leaves'),
                    },
                    {
                      label: 'Staff Present Today',
                      value: `${Math.max(0, workforceStaff.length - onLeaveTodayCount)} / ${workforceStaff.length}`,
                      sub: onLeaveTodayCount > 0 ? `${onLeaveTodayCount} on leave today` : 'Everyone is present',
                      icon: Users,
                      iconClass: onLeaveTodayCount > 0 ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('leaves'),
                    },
                    {
                      label: 'Store Requests',
                      value: String(pendingMdoStoreCount),
                      sub: `${readyToIssueStoreCount} ready at store`,
                      icon: Package,
                      iconClass: pendingMdoStoreCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('store'),
                    },
                    {
                      label: 'Guarantors Busy',
                      value: String(lockedStaffCount),
                      sub: `of ${staffDirectory.length} total staff`,
                      icon: ShieldCheck,
                      iconClass: lockedStaffCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('staff'),
                    },
                  ]
                : currentUser.role === 'accounts'
                ? [
                    {
                      label: 'To Pay Now',
                      value: `₹${accountsPayableAmount.toLocaleString('en-IN')}`,
                      sub: `${accountsPayableAdvances.length} approved requests`,
                      icon: IndianRupee,
                      iconClass: accountsPayableAmount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('advances'),
                    },
                    {
                      label: 'Total Paid',
                      value: `₹${settledAdvancesAmount.toLocaleString('en-IN')}`,
                      sub: `${settledAdvances.length} payments done`,
                      icon: Check,
                      iconClass: 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('advances'),
                    },
                    {
                      label: 'With Boss',
                      value: String(bossPendingAdvances.length),
                      sub: `₹${bossPendingAmount.toLocaleString('en-IN')} waiting approval`,
                      icon: Clock,
                      iconClass: 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('advances'),
                    },
                    {
                      label: 'My Leave Left',
                      value: `${myRemainingLeaves} days`,
                      sub: guarantorRequests.length > 0 ? `${guarantorRequests.length} guarantor request` : 'Available balance',
                      icon: Calendar,
                      iconClass: 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('my'),
                    },
                  ]
                : [
                    {
                      label: 'Ready to Give',
                      value: String(readyToIssueStoreCount),
                      sub: 'Approved by HR / Boss',
                      icon: Package,
                      iconClass: readyToIssueStoreCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('store'),
                    },
                    {
                      label: 'Waiting Approval',
                      value: String(pendingMdoStoreCount),
                      sub: 'With HR / Boss',
                      icon: Clock,
                      iconClass: 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('store'),
                    },
                    {
                      label: 'Given So Far',
                      value: String(issuedStoreCount),
                      sub: 'Completed items',
                      icon: Check,
                      iconClass: 'bg-emerald-50 text-emerald-600',
                      onClick: () => setTab('store'),
                    },
                    {
                      label: 'My Leave Left',
                      value: `${myRemainingLeaves} days`,
                      sub: guarantorRequests.length > 0 ? `${guarantorRequests.length} guarantor request` : 'Available balance',
                      icon: Calendar,
                      iconClass: 'bg-slate-100 text-slate-600',
                      onClick: () => setTab('my'),
                    },
                  ];

                  const queueLeaves = canSeeLeaves ? allLeaves.filter((l) => canActOnLeave(l) && l.user_id !== currentUser.id) : [];
            const queueAdvances = canSeeAdvances
              ? isAccounts
                ? accountsPayableAdvances
                : [...bossPendingAdvances, ...accountsPayableAdvances]
              : [];
            const queueStore = canSeeStore
              ? isStore
                ? allStore.filter((s) => s.status === 'approved_to_store')
                : allStore.filter((s) => s.status === 'pending_mdo' || (hasMdoAccess && s.status === 'approved_to_store'))
              : [];

              const totalQueue = queueLeaves.length + queueAdvances.length + queueStore.length;

              return (
                <div className="space-y-4">
                {/* Compact Inline Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h1 className="text-sm font-semibold tracking-tight text-slate-950">
                      Operations Overview
                    </h1>
                    <span className="text-[11px] text-slate-400">· {readableDate}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => router.refresh()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition"
                  >
                    <RotateCcw className="h-3 w-3 text-slate-400" />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Modern Software-Grade Metric Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {kpis.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <button
                        key={kpi.label}
                        type="button"
                        onClick={kpi.onClick}
                        className="group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-2.5 sm:p-3 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className="text-[11px] font-medium text-slate-500 leading-tight truncate">
                            {kpi.label}
                          </span>
                          <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${kpi.iconClass}`}>
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                        </div>
                        <div className="text-base sm:text-lg font-bold tracking-tight text-slate-950 tabular-nums">
                          {kpi.value}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400 line-clamp-1">
                          {kpi.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Unified Switchable Queue Panel (Leave Requests, Store, Advances) */}
                <section className="flex flex-col rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
                  {/* DESKTOP HEADER (Single Sleek Toolbar with Inline Tabs) */}
                  <div className="hidden sm:flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-3.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-2">
                        Queue:
                      </span>

                      {canSeeLeaves && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('leave')}
                          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            queueFilter === 'leave'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                          }`}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          <span>Leave Requests</span>
                          <span
                            className={`rounded-md px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                              queueFilter === 'leave' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {queueLeaves.length}
                          </span>
                        </button>
                      )}

                      {canSeeStore && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('store')}
                          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            queueFilter === 'store'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                          }`}
                        >
                          <Package className="h-3.5 w-3.5" />
                          <span>Store &amp; Repairs</span>
                          <span
                            className={`rounded-md px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                              queueFilter === 'store' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {queueStore.length}
                          </span>
                        </button>
                      )}

                      {canSeeAdvances && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('advance')}
                          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            queueFilter === 'advance'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                          }`}
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          <span>Salary Advances</span>
                          <span
                            className={`rounded-md px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                              queueFilter === 'advance' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {queueAdvances.length}
                          </span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setTab(
                          queueFilter === 'leave'
                            ? 'leaves'
                            : queueFilter === 'store'
                            ? 'store'
                            : 'advances'
                        )
                      }
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 transition"
                    >
                      View all in module →
                    </button>
                  </div>

                  {/* MOBILE HEADER (Clean 3-Button Card Grid) */}
                  <div className="sm:hidden border-b border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="font-mono text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        Action Queue
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTab(
                            queueFilter === 'leave'
                              ? 'leaves'
                              : queueFilter === 'store'
                              ? 'store'
                              : 'advances'
                          )
                        }
                        className="text-[11px] font-semibold text-slate-600 hover:text-slate-950 transition"
                      >
                        View all →
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {canSeeLeaves && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('leave')}
                          className={`flex flex-col items-center justify-between rounded-lg p-2 text-center transition ${
                            queueFilter === 'leave'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-white border border-slate-200/80 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span className={`text-[10px] font-medium leading-tight truncate w-full ${queueFilter === 'leave' ? 'text-slate-300' : 'text-slate-500'}`}>
                            Leaves
                          </span>
                          <span className={`mt-0.5 font-mono text-sm font-bold ${queueFilter === 'leave' ? 'text-white' : 'text-slate-950'}`}>
                            {queueLeaves.length}
                          </span>
                        </button>
                      )}

                      {canSeeStore && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('store')}
                          className={`flex flex-col items-center justify-between rounded-lg p-2 text-center transition ${
                            queueFilter === 'store'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-white border border-slate-200/80 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span className={`text-[10px] font-medium leading-tight truncate w-full ${queueFilter === 'store' ? 'text-slate-300' : 'text-slate-500'}`}>
                            Store
                          </span>
                          <span className={`mt-0.5 font-mono text-sm font-bold ${queueFilter === 'store' ? 'text-white' : 'text-slate-950'}`}>
                            {queueStore.length}
                          </span>
                        </button>
                      )}

                      {canSeeAdvances && (
                        <button
                          type="button"
                          onClick={() => setQueueFilter('advance')}
                          className={`flex flex-col items-center justify-between rounded-lg p-2 text-center transition ${
                            queueFilter === 'advance'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-white border border-slate-200/80 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span className={`text-[10px] font-medium leading-tight truncate w-full ${queueFilter === 'advance' ? 'text-slate-300' : 'text-slate-500'}`}>
                            Advances
                          </span>
                          <span className={`mt-0.5 font-mono text-sm font-bold ${queueFilter === 'advance' ? 'text-white' : 'text-slate-950'}`}>
                            {queueAdvances.length}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* TAB 1: LEAVE REQUESTS */}
                  {queueFilter === 'leave' && canSeeLeaves && (
                    <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                      {queueLeaves.map((l) => {
                        const isOpen = !!expandedMobileIds[`ql-${l.id}`];
                        const notes = parseLeaveNotes(l.remarks);
                        const latestNote = notes[notes.length - 1];
                        return (
                          <div
                            key={`ql-${l.id}`}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                                title="View employee history"
                                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80 hover:ring-slate-300 transition"
                              >
                                {getInitials(l.applicant?.full_name)}
                              </button>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                                    className="text-xs font-semibold text-slate-900 hover:text-emerald-700 hover:underline underline-offset-2 truncate text-left"
                                  >
                                    {l.applicant?.full_name}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleMobileExpand(`ql-${l.id}`)}
                                    className="p-0.5 sm:hidden"
                                    aria-label="Toggle details"
                                  >
                                    <ChevronRight
                                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                                        isOpen ? 'rotate-90 text-slate-700' : ''
                                      }`}
                                    />
                                  </button>
                                </div>
                                <p className={`${isOpen ? 'block whitespace-normal break-words mt-1' : 'hidden sm:block truncate'} text-xs text-slate-600`}>
                                  <span className="font-medium text-slate-900 tabular-nums">
                                    {formatDate(l.start_date)}
                                    {l.end_date && l.end_date !== l.start_date ? ` – ${formatDate(l.end_date)}` : ''}
                                  </span>
                                  <span className="mx-1.5 text-slate-300">·</span>
                                  <span className="font-semibold text-slate-800">{formatLeaveDuration(l)}</span>
                                  {l.reason ? ` — ${formatReason(l.reason)}` : ''}
                                </p>
                                {latestNote && (
                                  <p className={`${isOpen ? 'whitespace-normal break-words mt-1' : 'truncate'} text-[11px] text-amber-800 font-medium bg-amber-50 rounded px-1.5 py-0.5 inline-block`}>
                                    Note: {latestNote.text}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className={`${isOpen ? 'grid grid-cols-3 gap-2 w-full pt-2 border-t border-slate-100 sm:flex sm:w-auto sm:border-0 sm:pt-0' : 'hidden sm:flex'} items-center gap-1.5 shrink-0 pl-11 sm:pl-0`}>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveAction({ id: l.id, type: 'remark', applicantName: l.applicant?.full_name });
                                  setActionInput('');
                                }}
                                title={notes.length > 0 ? `View notes (${notes.length})` : 'Add note'}
                                className={`inline-flex h-7 items-center justify-center rounded-md px-2 text-xs font-medium transition ${
                                  notes.length > 0
                                    ? 'bg-slate-100 text-slate-700'
                                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                                }`}
                              >
                                <MessageSquareText className="h-3.5 w-3.5 mr-1" />
                                <span>Note</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveAction({ id: l.id, type: 'reject', applicantName: l.applicant?.full_name });
                                  setActionInput('');
                                }}
                                className="h-7 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={busyId === l.id}
                                onClick={() =>
                                  setActiveAction({
                                    id: l.id,
                                    type: 'approve',
                                    applicantName: l.applicant?.full_name,
                                    module: 'leave',
                                    detail: `${formatDate(l.start_date)} (${formatLeaveDuration(l)})`,
                                  })
                                }
                                className="h-7 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs disabled:opacity-50 transition"
                              >
                                {busyId === l.id ? '...' : 'Approve'}
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {queueLeaves.length === 0 && (
                        <div className="px-4 py-16 text-center">
                          <Calendar className="mx-auto h-7 w-7 text-slate-300" />
                          <p className="mt-2 text-xs font-medium text-slate-700">No pending leave requests</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">All leave applications have been reviewed.</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: STORE & REPAIRS */}
                  {queueFilter === 'store' && canSeeStore && (
                    <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                      {queueStore.map((s) => {
                        const isBusy = busyId === s.id;
                        return (
                          <div
                            key={`qs-${s.id}`}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                                <Package className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-slate-900 truncate">{s.title}</span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 capitalize shrink-0">
                                    {s.category.replace('_', ' ')}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 truncate">
                                  <button
                                    type="button"
                                    onClick={() => openEmployeeHistory(s.applicant, s.user_id)}
                                    className="font-medium text-slate-700 hover:text-emerald-700 hover:underline underline-offset-2"
                                  >
                                    {s.applicant?.full_name}
                                  </button>
                                  {s.description ? ` · ${s.description}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 pl-11 sm:pl-0">
                              {s.status === 'pending_mdo' &&
                              (currentUser.role === 'hr_mdo' || currentUser.role === 'boss') ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      runRowAction(
                                        s.id,
                                        () => updateStoreStatusAction(s.id, currentUser.id, 'rejected_by_mdo'),
                                        `Store request "${s.title}" rejected.`
                                      )
                                    }
                                    className="h-7 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setActiveAction({
                                        id: s.id,
                                        type: 'approve',
                                        applicantName: s.applicant?.full_name,
                                        module: 'store',
                                        detail: s.title,
                                      })
                                    }
                                    className="h-7 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs transition disabled:opacity-50"
                                  >
                                    {isBusy ? '...' : 'Approve'}
                                  </button>
                                </>
                              ) : s.status === 'approved_to_store' &&
                                (currentUser.role === 'store' || hasMdoAccess) ? (
                                <>
                                  {statusBadge(s.status)}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      runRowAction(
                                        s.id,
                                        () => updateStoreStatusAction(s.id, currentUser.id, 'issued_completed'),
                                        `Marked "${s.title}" as issued.`
                                      )
                                    }
                                    className="h-7 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 transition disabled:opacity-50"
                                  >
                                    {isBusy ? '...' : 'Mark Issued'}
                                  </button>
                                </>
                              ) : (
                                <>
                                  {statusBadge(s.status)}
                                  <button
                                    type="button"
                                    onClick={() => setTab('store')}
                                    className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                                  >
                                    Open
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {queueStore.length === 0 && (
                        <div className="px-4 py-16 text-center">
                          <Package className="mx-auto h-7 w-7 text-slate-300" />
                          <p className="mt-2 text-xs font-medium text-slate-700">No pending store requests</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">All store &amp; repair tickets are cleared.</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: SALARY ADVANCES */}
                  {queueFilter === 'advance' && canSeeAdvances && (
                    <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                      {queueAdvances.map((a) => {
                        const isBusy = busyId === a.id;
                        return (
                          <div
                            key={`qa-${a.id}`}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-bold text-emerald-800 border border-emerald-200/60">
                                ₹
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEmployeeHistory(a.applicant, a.user_id)}
                                    className="text-xs font-semibold text-slate-900 hover:text-emerald-700 hover:underline underline-offset-2 truncate"
                                  >
                                    {a.applicant?.full_name}
                                  </button>
                                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                                    ₹{Number(a.amount).toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 truncate">
                                  {(typeof a.reason === 'string'
                                    ? a.reason.replace(/^\[EMI:\s*[^\]]+\]\s*/i, '')
                                    : a.reason) || 'Salary Advance'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 pl-11 sm:pl-0">
                              {statusBadge(a.status)}
                              {a.status === 'pending_boss' && hasMdoAccess && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setActiveAction({
                                      id: a.id,
                                      type: 'approve',
                                      applicantName: a.applicant?.full_name,
                                      module: 'advance',
                                      detail: `₹${Number(a.amount).toLocaleString('en-IN')}`,
                                    })
                                  }
                                  className="h-7 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs transition disabled:opacity-50"
                                >
                                  {isBusy ? '...' : 'Approve'}
                                </button>
                              )}
                              {a.status === 'approved_for_accounts' && hasMdoAccess && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowAction(
                                      a.id,
                                      () => accountsSettleAdvanceAction(a.id, currentUser.id),
                                      'Advance settled & guarantors unlocked.'
                                    )
                                  }
                                  className="h-7 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 shadow-2xs transition disabled:opacity-50"
                                >
                                  {isBusy ? '...' : 'Mark Paid'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setTab('advances')}
                                className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                              >
                                Open
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {queueAdvances.length === 0 && (
                        <div className="px-4 py-16 text-center">
                          <IndianRupee className="mx-auto h-7 w-7 text-slate-300" />
                          <p className="mt-2 text-xs font-medium text-slate-700">No pending advance requests</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">All advance requests are settled or completed.</p>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            );
          })()}

          {/* ================= TAB: LEAVES DATA GRID ================= */}
          {tab === 'leaves' && canSeeLeaves && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-x-clip">
              {/* Header Bar */}
              <div className="sticky top-0 z-20 rounded-t-xl border-b border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Leave Requests</h2>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                      {filteredLeaves.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={leaveDateFilter}
                      onChange={(e) => setLeaveDateFilter(e.target.value)}
                      title="Filter by date"
                      className="h-7 rounded-lg border border-slate-200 bg-slate-50/70 px-2 font-mono text-[11px] text-slate-700 outline-none focus:border-slate-400 focus:bg-white"
                    />
                    {leaveDateFilter && (
                      <button
                        type="button"
                        onClick={() => setLeaveDateFilter('')}
                        title="Clear date filter"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter and Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search staff, code or department..."
                      value={leaveSearch}
                      onChange={(e) => setLeaveSearch(e.target.value)}
                      className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-2 text-xs text-slate-900 outline-none focus:border-slate-400 focus:bg-white transition"
                    />
                  </div>

                  <div className="grid grid-cols-3 sm:flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 text-xs font-medium text-slate-600">
                    <button
                      type="button"
                      onClick={() => setFilterStatus('all')}
                      className={`rounded-md py-1 sm:px-2.5 text-center transition ${
                        filterStatus === 'all'
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All <span className="font-mono text-[10px] text-slate-400">({allLeaves.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterStatus('pending')}
                      className={`rounded-md py-1 sm:px-2.5 text-center transition ${
                        filterStatus === 'pending'
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pending{' '}
                      <span className={`font-mono text-[10px] font-semibold ${
                        pendingLeavesCount > 0 ? 'text-amber-700' : 'text-slate-400'
                      }`}>
                        ({pendingLeavesCount})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterStatus('resolved')}
                      className={`rounded-md py-1 sm:px-2.5 text-center transition ${
                        filterStatus === 'resolved'
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Resolved
                    </button>
                  </div>
                </div>
              </div>

              {/* Mobile View: High-Performance Card Feed */}
              <div className="block sm:hidden divide-y divide-slate-100 bg-white">
                {filteredLeaves.map((l) => {
                  const isDateRange = l.end_date && l.end_date !== l.start_date;
                  const isOpen = !!expandedMobileIds[`mob-leave-${l.id}`];

                  return (
                    <div key={l.id} className="p-3">
                      {/* Compact Collapsed Row (Tap to Expand) */}
                      <button
                        type="button"
                        onClick={() => toggleMobileExpand(`mob-leave-${l.id}`)}
                        className="flex w-full items-center justify-between gap-2.5 text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-bold text-[11px] text-white">
                            {getInitials(l.applicant?.full_name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-950 truncate text-xs leading-tight">
                              {l.applicant?.full_name}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500 whitespace-nowrap mt-0.5">
                              <span className="font-semibold text-slate-800">{formatLeaveDuration(l)}</span> from {formatDate(l.start_date)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {l.status === 'pending' && l.remarks && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-800">
                              💬 Note
                            </span>
                          )}
                          {getLeaveStatusBadge(l)}
                          <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${isOpen ? 'rotate-90 text-slate-700' : ''}`} />
                        </div>
                      </button>

                      {/* Expandable Details */}
                      {isOpen && (
                        <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5 text-xs">
                          {/* Sub-header with time (if short leave) and Full History button */}
                          <div className="flex items-center justify-between">
                            {l.type === 'short_leave' && l.start_time ? (
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 border border-indigo-200/60">
                                <Clock className="h-3 w-3" />
                                {l.start_time}–{l.end_time}
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                                Details
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 active:scale-95"
                            >
                              <History className="h-3 w-3 text-slate-500" />
                              <span>Full History</span>
                            </button>
                          </div>

                          {/* Reason: Inline on the same line */}
                          {l.reason && (
                            <div className="rounded-lg bg-slate-50 px-2.5 py-2 border border-slate-200/70 text-xs leading-snug">
                              <span className="font-bold text-slate-700">Reason: </span>
                              <span className="font-medium text-slate-900">{formatReason(l.reason)}</span>
                            </div>
                          )}

                          {/* Senior OK & Document Side-by-Side */}
                          {(l.manager_status === 'approved' || l.attachment_url) && (
                            <div className={`grid ${l.manager_status === 'approved' && l.attachment_url ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                              {l.manager_status === 'approved' && (
                                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/90 px-2.5 py-2 text-[11px] min-w-0">
                                  <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[8px] font-black text-white">✓</span>
                                  <span className="font-semibold text-emerald-950 truncate">
                                    Senior OK: {staffDirectory.find((s) => s.id === l.manager_id)?.full_name || 'Manager'}
                                  </span>
                                </div>
                              )}

                              {l.attachment_url && (
                                <button
                                  type="button"
                                  onClick={() => openLeaveAttachment(l.id, l.attachment_url)}
                                  className="flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 active:scale-95 transition shadow-2xs min-w-0"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                                  <span className="truncate">View File ↗</span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* Discussion Note if present */}
                          {l.remarks && (
                            <div className="rounded-lg bg-amber-50/80 px-2.5 py-1.5 border border-amber-200/60 text-xs">
                              <span className="font-bold text-amber-900">Note: </span>
                              <span className="font-medium text-amber-950">{l.remarks}</span>
                            </div>
                          )}

                          {/* Decision info */}
                          {l.status !== 'pending' && getApproverName(l) && (
                            <p className="text-[11px] font-medium text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200/70">
                              {l.status === 'approved' ? '✓ Approved' : '✕ Rejected'} by <strong className="text-slate-900">{getApproverName(l)}</strong>
                            </p>
                          )}

                          {/* Action Bar for Mobile */}
                          {l.status === 'pending' && l.manager_status === 'pending' ? (
                            <div className="pt-1.5 border-t border-slate-100">
                              <span className="inline-flex w-full items-center justify-center rounded-lg border border-amber-200 bg-amber-50 py-1.5 text-[11px] font-semibold text-amber-800">
                                ⏳ Awaiting Senior ({staffDirectory.find((s) => s.id === l.manager_id)?.full_name || 'Manager'})
                              </span>
                            </div>
                          ) : l.status === 'pending' && l.applicant?.specific_approver_id && l.applicant?.specific_approver_id !== currentUser.id ? (
                            <div className="pt-1.5 border-t border-slate-100">
                              <span className="inline-flex w-full items-center justify-center rounded-lg border border-purple-200 bg-purple-50 py-1.5 text-[11px] font-semibold text-purple-800">
                                🔒 {staffDirectory.find((s) => s.id === l.applicant?.specific_approver_id)?.full_name || 'Designated Approver'} Only
                              </span>
                            </div>
                          ) : l.status === 'pending' && l.applicant?.boss_approval_only && currentUser.role !== 'boss' ? (
                            <div className="pt-1.5 border-t border-slate-100">
                              <span className="inline-flex w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-100 py-1.5 text-[11px] font-semibold text-slate-700">
                                🔒 Boss Approval Only
                              </span>
                            </div>
                          ) : l.status === 'pending' && l.user_id !== currentUser.id ? (
                            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                              <button
                                disabled={busyId === l.id}
                                onClick={() => {
                                  setActiveAction({ id: l.id, type: 'remark', applicantName: l.applicant?.full_name });
                                  setActionInput('');
                                }}
                                className="flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 shadow-2xs active:scale-95 disabled:opacity-50"
                              >
                                <MessageSquareText className="h-3.5 w-3.5 text-slate-500" />
                                <span>Note</span>
                              </button>
                              <button
                                disabled={busyId === l.id}
                                onClick={() => {
                                  setActiveAction({ id: l.id, type: 'reject', applicantName: l.applicant?.full_name });
                                  setActionInput('');
                                }}
                                className="flex h-9 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 shadow-2xs active:scale-95 disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                              <button
                                disabled={busyId === l.id}
                                onClick={() => setActiveAction({ id: l.id, type: 'approve', applicantName: l.applicant?.full_name, module: 'leave', detail: `${formatDate(l.start_date)} (${formatLeaveDuration(l)})` })}
                                className="flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 text-xs font-bold text-white shadow-2xs active:scale-95 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{busyId === l.id ? '...' : 'Approve'}</span>
                              </button>
                            </div>
                          ) : l.status === 'approved' && hasMdoAccess ? (
                            <div className="pt-1.5 border-t border-slate-100">
                              <button
                                onClick={() => setActiveAction({ id: l.id, type: 'revoke', applicantName: l.applicant?.full_name })}
                                className="flex w-full h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 py-1.5 text-xs font-semibold text-rose-700 active:scale-95"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Revoke Approval (Restore Quota)</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}

              {filteredLeaves.length === 0 && (
                  <div className="p-10 text-center">
                    <Calendar className="mx-auto h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-xs font-semibold text-slate-600">No leave requests found</p>
                  </div>
                )}
              </div>

              {/* Desktop View: Clean MNC Data Grid */}
              <div className="hidden sm:block max-h-[calc(100dvh-190px)] overflow-x-auto overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/80 backdrop-blur-sm text-[11px] font-medium tracking-wide text-slate-500">
                    <tr>
                      <th className="w-[22%] px-4 py-2.5">Employee</th>
                      <th className="w-[24%] px-4 py-2.5">Leave Dates</th>
                      <th className="w-[28%] px-4 py-2.5">Reason</th>
                      <th className="w-[11%] px-4 py-2.5 text-left">Status</th>
                      <th className="w-[15%] px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredLeaves.map((l, idx) => {
                      const isDateRange = l.end_date && l.end_date !== l.start_date;
                      const isResolved = l.status !== 'pending';
                      const showResolvedDivider =
                        filterStatus === 'all' &&
                        isResolved &&
                        (idx === 0 || filteredLeaves[idx - 1].status === 'pending');

                      const hideCollapsedRow = filterStatus === 'all' && isResolved && !showResolvedLeaves;

                      return (
                        <Fragment key={l.id}>
                          {showResolvedDivider && (
                            <tr
                              onClick={() => setShowResolvedLeaves((v) => !v)}
                              className="cursor-pointer bg-slate-50/95 hover:bg-slate-100/80 transition select-none"
                            >
                              <td colSpan={5} className="px-3 py-2">
                                <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                                  <span className="inline-flex items-center gap-1.5">
                                    <ChevronRight
                                      className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
                                        showResolvedLeaves ? 'rotate-90' : ''
                                      }`}
                                    />
                                    <span>
                                      Resolved / Past Decisions ({filteredLeaves.filter((x) => x.status !== 'pending').length})
                                    </span>
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    {showResolvedLeaves ? 'Click to collapse' : 'Click to expand'}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}
                          {!hideCollapsedRow && (
                            <tr
                              className={`transition-colors ${
                                isResolved ? 'bg-slate-50/40 hover:bg-slate-50' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              {/* Col 1: Employee */}
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                                  className="group flex items-center gap-2.5 text-left min-w-0 w-full"
                                  title={`${l.applicant?.emp_code || ''} · ${l.applicant?.department || ''} — View history`}
                                >
                                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 font-medium text-[10px] ring-1 ring-slate-200/70 group-hover:ring-slate-300 transition">
                                    {getInitials(l.applicant?.full_name)}
                                  </div>
                                  <span className="min-w-0 text-[12.5px] font-medium text-slate-900 truncate group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                                    {l.applicant?.full_name}
                                  </span>
                                </button>
                              </td>

                              {/* Col 2: Leave Dates & Duration */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-slate-700 tabular-nums">
                                    {isDateRange ? `${formatDate(l.start_date)} – ${formatDate(l.end_date)}` : formatDate(l.start_date)}
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums">
                                    {formatLeaveDuration(l)}
                                  </span>
                                </div>
                                {l.type === 'short_leave' && l.start_time && (
                                  <div className="mt-0.5 text-[10px] font-medium text-slate-500 tabular-nums">
                                    {l.start_time} – {l.end_time}
                                  </div>
                                )}
                              </td>

                              {/* Col 3: Reason & Inline Attachment */}
                              <td className="px-4 py-3 max-w-[260px]">
                                {(() => {
                                  const notes = parseLeaveNotes(l.remarks);
                                  const latest = notes[notes.length - 1];
                                  return (
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="truncate text-xs text-slate-700" title={formatReason(l.reason)}>
                                          {formatReason(l.reason)}
                                        </span>
                                        {l.attachment_url && (
                                          <button
                                          type="button"
                                          onClick={() => openLeaveAttachment(l.id, l.attachment_url)}
                                          className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
                                        >
                                            <FileText className="h-2.5 w-2.5 text-slate-400" />
                                            <span>File</span>
                                          </button>
                                        )}
                                      </div>
                                      {notes.length > 0 && latest && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveAction({ id: l.id, type: 'remark', applicantName: l.applicant?.full_name });
                                            setActionInput('');
                                          }}
                                          title={latest.text}
                                          className="block max-w-full truncate text-left text-[11px] text-slate-400 hover:text-slate-700 transition"
                                        >
                                          Note: {latest.text}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* Col 4: Status + Hover Audit Trail */}
                              <td className="px-4 py-3 text-left whitespace-nowrap">
                                <div className="group relative inline-flex flex-col items-center">
                                  <div className="flex items-center justify-center cursor-pointer">
                                    {getLeaveStatusBadge(l)}
                                  </div>

                                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-hover:pointer-events-auto transition-all duration-150 absolute top-full left-1/2 -translate-x-1/2 mt-1.5 w-64 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xl ring-1 ring-slate-900/10 text-left z-50">
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                                        Approval Trail
                                      </span>
                                      <span className="text-[10px] font-mono font-semibold text-slate-600">
                                        {formatLeaveDuration(l)}
                                      </span>
                                    </div>

                                    <div className="space-y-1.5 text-xs">
                                      <div className="flex items-start gap-2">
                                        <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[8px] font-bold text-white">
                                          ✓
                                        </span>
                                        <div className="min-w-0">
                                          <p className="font-semibold text-slate-800">Applied by Staff</p>
                                          <p className="text-[10px] font-mono text-slate-400">{formatAppliedAt(l.created_at)}</p>
                                        </div>
                                      </div>

                                      <div className="ml-1.5 h-2 w-0.5 bg-slate-200" />

                                      {l.manager_id && (
                                        <>
                                          <div className="flex items-start gap-2">
                                            <span className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-bold ${
                                              l.manager_status === 'approved' ? 'bg-emerald-500 text-white' : 'bg-amber-100 text-amber-700'
                                            }`}>
                                              {l.manager_status === 'approved' ? '✓' : '•'}
                                            </span>
                                            <div className="min-w-0">
                                              <p className="font-semibold text-slate-800">
                                                {staffDirectory.find((s) => s.id === l.manager_id)?.full_name || 'Senior Manager'}
                                              </p>
                                              <p className="text-[10px] font-mono text-slate-400">
                                                {l.manager_status === 'approved'
                                                  ? `Endorsed · ${formatAppliedAt(l.manager_reviewed_at)}`
                                                  : 'Awaiting Endorsement'}
                                              </p>
                                            </div>
                                          </div>
                                          <div className="ml-1.5 h-2 w-0.5 bg-slate-200" />
                                        </>
                                      )}

                                      <div className="flex items-start gap-2">
                                        <span className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-bold ${
                                          l.status === 'approved'
                                            ? 'bg-emerald-500 text-white'
                                            : l.status === 'rejected'
                                            ? 'bg-rose-500 text-white'
                                            : 'bg-slate-200 text-slate-600'
                                        }`}>
                                          {l.status === 'approved' ? '✓' : l.status === 'rejected' ? '✕' : '•'}
                                        </span>
                                        <div className="min-w-0">
                                          <p className="font-semibold text-slate-800">MDO Final Sign-off</p>
                                          <p className="text-[10px] font-mono text-slate-400">
                                            {l.status === 'pending'
                                              ? 'Awaiting MDO Sign-off'
                                              : getApproverName(l)
                                              ? `By ${getApproverName(l)}`
                                              : 'Closed'}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Col 5: Actions */}
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {(() => {
                                    const noteCount = parseLeaveNotes(l.remarks).length;
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveAction({ id: l.id, type: 'remark', applicantName: l.applicant?.full_name });
                                          setActionInput('');
                                        }}
                                        title={noteCount > 0 ? `View / reply (${noteCount} notes)` : 'Add note'}
                                        className={`inline-flex h-7 items-center justify-center rounded-md px-1.5 transition active:scale-95 ${
                                          noteCount > 0
                                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                                        }`}
                                      >
                                        <MessageSquareText className="h-3.5 w-3.5" />
                                        {noteCount > 0 && (
                                          <span className="ml-1 text-[10px] font-semibold tabular-nums">{noteCount}</span>
                                        )}
                                      </button>
                                    );
                                  })()}
                                {l.status === 'pending' && l.manager_status === 'pending' ? (
                                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-amber-200/60">
                                    Awaiting {staffDirectory.find((s) => s.id === l.manager_id)?.full_name || 'Manager'}
                                  </span>
                                ) : l.status === 'pending' && l.applicant?.specific_approver_id && l.applicant?.specific_approver_id !== currentUser.id ? (
                                  <span className="inline-flex items-center rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-medium text-purple-700 ring-1 ring-purple-200/60">
                                    Assigned Only
                                  </span>
                                ) : l.status === 'pending' && l.applicant?.boss_approval_only && currentUser.role !== 'boss' ? (
                                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                    Boss Only
                                  </span>
                                ) : l.status === 'pending' && l.user_id !== currentUser.id ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      onClick={() => {
                                        setActiveAction({ id: l.id, type: 'reject', applicantName: l.applicant?.full_name });
                                        setActionInput('');
                                      }}
                                      className="h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:border-rose-300 text-[11px] font-semibold transition active:scale-95"
                                      title="Reject with Reason"
                                    >
                                      Reject
                                    </button>

                                    <button
                                      disabled={busyId === l.id}
                                      onClick={() => setActiveAction({ id: l.id, type: 'approve', applicantName: l.applicant?.full_name, module: 'leave', detail: `${formatDate(l.start_date)} (${formatLeaveDuration(l)})` })}
                                      className="h-7 px-2.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50 inline-flex items-center gap-1"
                                    >
                                      <Check className="h-3 w-3" />
                                      <span>{busyId === l.id ? '...' : 'Approve'}</span>
                                    </button>
                                  </div>
                                ) : l.status === 'approved' && hasMdoAccess && (!l.applicant?.specific_approver_id || l.applicant?.specific_approver_id === currentUser.id) && (!l.applicant?.boss_approval_only || currentUser.role === 'boss') ? (
                                  <button
                                    onClick={() => setActiveAction({ id: l.id, type: 'revoke', applicantName: l.applicant?.full_name })}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:border-rose-200 hover:bg-rose-50 transition active:scale-95"
                                    title="Undo approval and restore leave balance"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Revoke</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Reviewed</span>
                                )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}

{filteredLeaves.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-12 text-center">
                          <Calendar className="mx-auto h-7 w-7 text-slate-300" />
                          <p className="mt-2 text-xs font-semibold text-slate-600">No leave requests found</p>
                          <p className="text-[11px] text-slate-400">All applications have been processed.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= TAB: ADVANCES ================= */}
          {tab === 'advances' && canSeeAdvances && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-x-clip">
              <div className="sticky top-0 z-20 rounded-t-xl flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Salary Advances</h2>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                    {filteredAdvances.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-none sm:w-48">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search name, code, reason..."
                      value={advanceSearch}
                      onChange={(e) => setAdvanceSearch(e.target.value)}
                      className="h-7 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-2 text-[11px] text-slate-900 outline-none focus:border-slate-400 focus:bg-white transition"
                    />
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 text-[11px] font-medium text-slate-600">
                    {(['all', 'action', 'done'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setAdvanceFilter(f)}
                        className={`rounded-md px-2.5 py-0.5 capitalize transition ${
                          advanceFilter === f ? 'bg-white font-semibold text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f === 'action' ? 'Active' : f}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="hidden sm:grid sm:grid-cols-[1fr_280px] border-b border-slate-200 bg-slate-50/80 text-[11px] font-medium tracking-wide text-slate-500">
                <div className="px-4 py-2.5">Applicant &amp; Payout Details</div>
                <div className="px-4 py-2.5 text-right">Status &amp; Actions</div>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredAdvances.map((a) => {
                  const emiMatch = typeof a.reason === 'string' ? a.reason.match(/^\[EMI:\s*([^\]]+)\]\s*(.*)$/i) : null;
                  const emiLabel = emiMatch?.[1];
                  const cleanReason = emiMatch ? emiMatch[2] : a.reason;
                  const isBusy = busyId === a.id;

                  return (
                    <div key={a.id} className="flex flex-col sm:grid sm:grid-cols-[1fr_280px] sm:items-center hover:bg-slate-50/80 transition">
                      <div className="px-4 py-3 space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEmployeeHistory(a.applicant, a.user_id)}
                            className="text-[12.5px] font-medium text-slate-900 hover:text-emerald-700 hover:underline underline-offset-2 text-left"
                          >
                            {a.applicant?.full_name}
                          </button>
                          <span className="text-xs font-semibold text-slate-900 tabular-nums">
                            ₹{Number(a.amount).toLocaleString('en-IN')}
                          </span>
                          {emiLabel && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              EMI: {emiLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 leading-snug">{cleanReason || 'Salary Advance'}</p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {(a.guarantors || []).map((g: any, i: number) => (
                            <span
                              key={i}
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${
                                g.consent_status === 'accepted'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                  : g.consent_status === 'declined'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                  : 'bg-slate-50 text-slate-500 border-slate-200/80'
                              }`}
                            >
                              {g.guarantor?.full_name || 'Staff'} · {g.consent_status}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 border-t border-slate-100 sm:border-t-0 px-4 py-2.5 sm:py-3 shrink-0">
                        <div className="flex flex-col items-start sm:items-end">
                          {statusBadge(a.status)}
                          {getApproverName(a) && (
                            <span className="mt-0.5 text-[10px] text-slate-400">
                              by {getApproverName(a)}
                            </span>
                          )}
                        </div>
                        {a.status === 'pending_boss' && hasMdoAccess && (
                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={isBusy}
                              onClick={() => runRowAction(a.id, () => bossReviewAdvanceAction(a.id, currentUser.id, false), `Advance rejected for ${a.applicant?.full_name}.`)}
                              className="h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold transition active:scale-95 disabled:opacity-50"
                            >
                              Reject
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() => setActiveAction({ id: a.id, type: 'approve', applicantName: a.applicant?.full_name, module: 'advance', detail: `₹${Number(a.amount).toLocaleString('en-IN')}` })}
                              className="h-7 px-2.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50"
                              title="Sanction Payout (MDO Authority)"
                            >
                              {isBusy ? 'Saving...' : 'Approve'}
                            </button>
                          </div>
                        )}
                        {a.status === 'approved_for_accounts' && hasMdoAccess && (
                          <button
                            disabled={isBusy}
                            onClick={() => runRowAction(a.id, () => accountsSettleAdvanceAction(a.id, currentUser.id), `Advance settled & guarantors unlocked.`)}
                            className="h-7 px-2.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50"
                          >
                            {isBusy ? 'Settling...' : 'Mark Paid'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {filteredAdvances.length === 0 && (
                  <div className="p-12 text-center text-xs text-slate-400">No advances match your filter.</div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB: STORE ================= */}
          {tab === 'store' && canSeeStore && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-x-clip">
              <div className="sticky top-0 z-20 rounded-t-xl flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Store &amp; Repairs</h2>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                    {filteredStore.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-none sm:w-48">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search item, staff, category..."
                      value={storeSearch}
                      onChange={(e) => setStoreSearch(e.target.value)}
                      className="h-7 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-2 text-[11px] text-slate-900 outline-none focus:border-slate-400 focus:bg-white transition"
                    />
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 text-[11px] font-medium text-slate-600">
                    {(['all', 'action', 'done'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setStoreFilter(f)}
                        className={`rounded-md px-2.5 py-0.5 capitalize transition ${
                          storeFilter === f ? 'bg-white font-semibold text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f === 'action' ? 'Active' : f}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="hidden sm:grid sm:grid-cols-[1fr_280px] border-b border-slate-200 bg-slate-50/80 text-[11px] font-medium tracking-wide text-slate-500">
                <div className="px-4 py-2.5">Item &amp; Request Details</div>
                <div className="px-4 py-2.5 text-right">Status &amp; Actions</div>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredStore.map((s) => {
                  const isBusy = busyId === s.id;
                  return (
                    <div key={s.id} className="flex flex-col sm:grid sm:grid-cols-[1fr_280px] sm:items-center hover:bg-slate-50/80 transition">
                      <div className="px-4 py-3 space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12.5px] font-medium text-slate-900">{s.title}</span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 capitalize">
                            {s.category.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 leading-snug">
                          <button
                            type="button"
                            onClick={() => openEmployeeHistory(s.applicant, s.user_id)}
                            className="font-medium text-slate-700 hover:text-emerald-700 hover:underline underline-offset-2"
                          >
                            {s.applicant?.full_name}
                          </button>
                          {s.description && ` · ${s.description}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 border-t border-slate-100 sm:border-t-0 px-4 py-2.5 sm:py-3 shrink-0">
                        <div className="flex flex-col items-start sm:items-end">
                          {statusBadge(s.status)}
                          {getApproverName(s) && (
                            <span className="mt-0.5 text-[10px] text-slate-400">
                              by {getApproverName(s)}
                            </span>
                          )}
                        </div>
                        {s.status === 'pending_mdo' && (currentUser.role === 'hr_mdo' || currentUser.role === 'boss') && (
                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={isBusy}
                              onClick={() => runRowAction(s.id, () => updateStoreStatusAction(s.id, currentUser.id, 'rejected_by_mdo'), `Store request "${s.title}" rejected.`)}
                              className="h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold transition active:scale-95 disabled:opacity-50"
                            >
                              Reject
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() => setActiveAction({ id: s.id, type: 'approve', applicantName: s.applicant?.full_name, module: 'store', detail: s.title })}
                              className="h-7 px-2.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50"
                            >
                              {isBusy ? 'Saving...' : 'Approve'}
                            </button>
                          </div>
                        )}
                        {s.status === 'approved_to_store' && (currentUser.role === 'store' || hasMdoAccess) && (
                          <button
                            disabled={isBusy}
                            onClick={() => runRowAction(s.id, () => updateStoreStatusAction(s.id, currentUser.id, 'issued_completed'), `Marked "${s.title}" as issued.`)}
                            className="h-7 px-2.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50"
                          >
                            {isBusy ? 'Saving...' : 'Mark Issued'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {filteredStore.length === 0 && (
                  <div className="p-12 text-center text-xs text-slate-400">No store requirements match your filter.</div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB: ACTION HISTORY ================= */}
          {tab === 'history' && (() => {
            const q = historySearch.toLowerCase();
            const matchesOutcome = (isPositive: boolean) =>
              historyOutcome === 'all' || (historyOutcome === 'approved' ? isPositive : !isPositive);

            const historyLeaves = allLeaves.filter(
              (l) =>
                l.status !== 'pending' &&
                matchesOutcome(l.status === 'approved') &&
                (!q ||
                  l.applicant?.full_name?.toLowerCase().includes(q) ||
                  l.applicant?.emp_code?.toLowerCase().includes(q) ||
                  l.applicant?.department?.toLowerCase().includes(q) ||
                  l.reason?.toLowerCase().includes(q))
            );
            const historyAdvances = visibleAdvances.filter(
              (a) =>
                ['paid_settled', 'rejected_by_boss', 'guarantor_rejected'].includes(a.status) &&
                matchesOutcome(a.status === 'paid_settled') &&
                (!q ||
                  a.applicant?.full_name?.toLowerCase().includes(q) ||
                  a.applicant?.emp_code?.toLowerCase().includes(q) ||
                  a.reason?.toLowerCase().includes(q))
            );
            const historyStore = visibleStore.filter(
              (s) =>
                ['issued_completed', 'rejected_by_mdo'].includes(s.status) &&
                matchesOutcome(s.status === 'issued_completed') &&
                (!q ||
                  s.title?.toLowerCase().includes(q) ||
                  s.applicant?.full_name?.toLowerCase().includes(q) ||
                  s.applicant?.emp_code?.toLowerCase().includes(q) ||
                  s.category?.toLowerCase().includes(q))
            );

            const activeHistoryCount =
              historyType === 'leaves'
                ? historyLeaves.length
                : historyType === 'advances'
                ? historyAdvances.length
                : historyStore.length;

            return (
              <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-x-clip">
                <div className="sticky top-0 z-20 rounded-t-xl flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Action History</h2>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                      {activeHistoryCount}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
                    <div className="relative flex-1 sm:flex-none sm:w-44">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search name, code, item..."
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        className="h-7 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-[11px] text-slate-900 outline-none focus:border-slate-400 focus:bg-white transition"
                      />
                      {historySearch && (
                        <button
                          type="button"
                          onClick={() => setHistorySearch('')}
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700"
                          aria-label="Clear search"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 text-[11px] font-medium text-slate-600">
                      {([
                        { id: 'all', label: 'All' },
                        { id: 'approved', label: 'Approved' },
                        { id: 'rejected', label: 'Rejected' },
                      ] as const).map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setHistoryOutcome(o.id)}
                          className={`rounded-md px-2.5 py-0.5 transition ${
                            historyOutcome === o.id
                              ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 text-[11px] font-medium text-slate-600">
                      {canSeeLeaves && (
                        <button
                          type="button"
                          onClick={() => setHistoryType('leaves')}
                          className={`rounded-md px-2.5 py-0.5 transition ${
                            historyType === 'leaves' ? 'bg-white font-semibold text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Leaves ({historyLeaves.length})
                        </button>
                      )}
                      {canSeeAdvances && (
                        <button
                          type="button"
                          onClick={() => setHistoryType('advances')}
                          className={`rounded-md px-2.5 py-0.5 transition ${
                            historyType === 'advances' ? 'bg-white font-semibold text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Advances ({historyAdvances.length})
                        </button>
                      )}
                      {canSeeStore && (
                        <button
                          type="button"
                          onClick={() => setHistoryType('store')}
                          className={`rounded-md px-2.5 py-0.5 transition ${
                            historyType === 'store' ? 'bg-white font-semibold text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Store ({historyStore.length})
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* ================= ARCHIVE: LEAVES ================= */}
                {historyType === 'leaves' && canSeeLeaves && (
                  <>
                    {/* Mobile Cards */}
                    <div className="block sm:hidden divide-y divide-slate-200/80">
                      {historyLeaves.length > 0 ? (
                        historyLeaves.map((l) => (
                          <div key={l.id} className="p-3.5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                                className="min-w-0 text-left"
                              >
                                <p className="text-xs font-bold text-slate-900 truncate">{l.applicant?.full_name}</p>
                              </button>
                              <div className="flex flex-col items-end shrink-0">
                                {getLeaveStatusBadge(l)}
                                {getApproverName(l) && (
                                  <span className="mt-0.5 text-[10px] text-slate-500">
                                    by <strong className="text-slate-700">{getApproverName(l)}</strong>
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-mono font-semibold text-slate-700">
                                {l.end_date && l.end_date !== l.start_date
                                  ? `${formatDate(l.start_date)} → ${formatDate(l.end_date)}`
                                  : formatDate(l.start_date)}
                              </span>
                              <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 border border-blue-200/60">
                                {formatLeaveDuration(l)}
                              </span>
                            </div>
                            {l.reason && <p className="text-xs text-slate-700 break-words">{formatReason(l.reason)}</p>}
                            {l.remarks && (
                              <p className="rounded bg-amber-50/70 px-2 py-1 text-[11px] text-amber-900 border border-amber-200/60">
                                Note: {l.remarks}
                              </p>
                            )}
                            {l.status === 'approved' && hasMdoAccess && (
                              <button
                                type="button"
                                onClick={() => setActiveAction({ id: l.id, type: 'revoke', applicantName: l.applicant?.full_name })}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Revoke Approval</span>
                              </button>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="p-12 text-center text-xs text-slate-400">No leave history records.</div>
                      )}
                    </div>

                    {/* Desktop Excel Audit Grid */}
                    <div className="hidden sm:block max-h-[calc(100dvh-210px)] overflow-auto border-t border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 backdrop-blur-md text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-3.5 py-2.5">Employee</th>
                            <th className="px-3.5 py-2.5">Leave Period</th>
                            <th className="px-3.5 py-2.5">Duration</th>
                            <th className="px-3.5 py-2.5">Reason &amp; Note</th>
                            <th className="px-3.5 py-2.5 text-center">Decision</th>
                            <th className="px-3.5 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/90 bg-white">
                          {historyLeaves.map((l) => {
                            const isDateRange = l.end_date && l.end_date !== l.start_date;
                            return (
                              <tr key={l.id} className="even:bg-slate-50/40 hover:bg-sky-50/50 transition">
                                <td className="px-3.5 py-3 max-w-[220px]">
                                  <button
                                    type="button"
                                    onClick={() => openEmployeeHistory(l.applicant, l.user_id)}
                                    className="group flex items-center gap-2.5 text-left min-w-0 w-full"
                                  >
                                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-bold text-[10px] text-white group-hover:bg-emerald-700 transition">
                                      {getInitials(l.applicant?.full_name)}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                                        {l.applicant?.full_name}
                                      </div>
                                      
                                    </div>
                                  </button>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <div className="font-mono font-semibold text-slate-800">
                                    {isDateRange ? `${formatDate(l.start_date)} → ${formatDate(l.end_date)}` : formatDate(l.start_date)}
                                  </div>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200/60">
                                    {formatLeaveDuration(l)}
                                  </span>
                                  {l.type === 'short_leave' && l.start_time && (
                                    <div className="mt-1 font-mono text-[10px] font-bold text-indigo-600">
                                      {l.start_time} - {l.end_time}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3.5 py-3 max-w-[260px]">
                                  <div className="space-y-1">
                                    <p className="text-slate-800 font-medium line-clamp-2 break-words">
                                      {formatReason(l.reason)}
                                    </p>
                                    {l.remarks && (
                                      <p className="rounded bg-amber-50/80 px-2 py-0.5 text-[10px] font-medium text-amber-900 border border-amber-200/60">
                                        Note: {l.remarks}
                                      </p>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3.5 py-3 text-center whitespace-nowrap">
                                  {getLeaveStatusBadge(l)}
                                  {getApproverName(l) && (
                                    <div className="mt-1 text-[10px] text-slate-500">
                                      by <strong className="text-slate-700">{getApproverName(l)}</strong>
                                    </div>
                                  )}
                                </td>
                                <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                  {l.status === 'approved' && hasMdoAccess ? (
                                    <button
                                      type="button"
                                      onClick={() => setActiveAction({ id: l.id, type: 'revoke', applicantName: l.applicant?.full_name })}
                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition active:scale-95"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      <span>Revoke Approval</span>
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                          {historyLeaves.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-12 text-center text-xs text-slate-400">
                                No leave history records match your filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* ================= ARCHIVE: ADVANCES ================= */}
                {historyType === 'advances' && canSeeAdvances && (
                  <>
                    {/* Mobile Cards */}
                    <div className="block sm:hidden divide-y divide-slate-200/80">
                      {historyAdvances.length > 0 ? (
                        historyAdvances.map((a) => (
                          <div key={a.id} className="p-3.5 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => openEmployeeHistory(a.applicant, a.user_id)}
                                className="text-left min-w-0"
                              >
                                <p className="text-xs font-bold text-slate-900 truncate">{a.applicant?.full_name}</p>
                                <p className="font-mono text-[10px] text-slate-500">{a.applicant?.emp_code}</p>
                              </button>
                              <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 border border-emerald-200/60 shrink-0">
                                ₹{Number(a.amount).toLocaleString('en-IN')}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 break-words">
                              {(typeof a.reason === 'string' ? a.reason.replace(/^\[EMI:\s*[^\]]+\]\s*/i, '') : a.reason) || 'Salary Advance'}
                            </p>
                            <div className="flex items-center justify-between pt-1">
                              {statusBadge(a.status)}
                              {getApproverName(a) && (
                                <span className="text-[10px] text-slate-500">
                                  by <strong className="text-slate-700">{getApproverName(a)}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-12 text-center text-xs text-slate-400">No advance history records.</div>
                      )}
                    </div>

                    {/* Desktop Excel Audit Grid */}
                    <div className="hidden sm:block max-h-[calc(100dvh-210px)] overflow-auto border-t border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 backdrop-blur-md text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-3.5 py-2.5">Applicant</th>
                            <th className="px-3.5 py-2.5">Amount &amp; EMI</th>
                            <th className="px-3.5 py-2.5">Reason</th>
                            <th className="px-3.5 py-2.5">Guarantors</th>
                            <th className="px-3.5 py-2.5 text-right">Final Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/90 bg-white">
                          {historyAdvances.map((a) => {
                            const emiMatch = typeof a.reason === 'string' ? a.reason.match(/^\[EMI:\s*([^\]]+)\]\s*(.*)$/i) : null;
                            return (
                              <tr key={a.id} className="even:bg-slate-50/40 hover:bg-sky-50/50 transition">
                                <td className="px-3.5 py-3">
                                  <button
                                    type="button"
                                    onClick={() => openEmployeeHistory(a.applicant, a.user_id)}
                                    className="text-left group"
                                  >
                                    <div className="font-bold text-slate-900 group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                                      {a.applicant?.full_name}
                                    </div>
                                    <div className="font-mono text-[10px] text-slate-500">
                                      {a.applicant?.emp_code}
                                      {a.applicant?.department ? ` • ${a.applicant.department}` : ''}
                                    </div>
                                  </button>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 border border-emerald-200/60 tabular-nums">
                                    ₹{Number(a.amount).toLocaleString('en-IN')}
                                  </span>
                                  {emiMatch?.[1] && (
                                    <div className="mt-1 font-mono text-[10px] font-semibold text-indigo-700">
                                      EMI: {emiMatch[1]}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3.5 py-3 max-w-[260px]">
                                  <p className="text-slate-700 break-words">
                                    {(emiMatch ? emiMatch[2] : a.reason) || 'Salary Advance'}
                                  </p>
                                </td>
                                <td className="px-3.5 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    {(a.guarantors || []).map((g: any, idx: number) => (
                                      <span
                                        key={idx}
                                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600"
                                      >
                                        {g.guarantor?.full_name || 'Staff'}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                  <div className="inline-flex flex-col items-end">
                                    {statusBadge(a.status)}
                                    {getApproverName(a) && (
                                      <span className="mt-0.5 text-[10px] text-slate-500">
                                        by <strong className="text-slate-700">{getApproverName(a)}</strong>
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {historyAdvances.length === 0 && (
                            <tr>
                              <td colSpan={5} className="p-12 text-center text-xs text-slate-400">
                                No advance history records match your filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* ================= ARCHIVE: STORE ================= */}
                {historyType === 'store' && canSeeStore && (
                  <>
                    {/* Mobile Cards */}
                    <div className="block sm:hidden divide-y divide-slate-200/80">
                      {historyStore.length > 0 ? (
                        historyStore.map((s) => (
                          <div key={s.id} className="p-3.5 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">{s.title}</p>
                                <p className="text-[11px] text-slate-500">
                                  {s.applicant?.full_name} ({s.applicant?.emp_code})
                                </p>
                              </div>
                              <span className="rounded bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 uppercase shrink-0">
                                {s.category.replace('_', ' ')}
                              </span>
                            </div>
                            {s.description && <p className="text-xs text-slate-600">{s.description}</p>}
                            <div className="flex items-center justify-between pt-1">
                              {statusBadge(s.status)}
                              {getApproverName(s) && (
                                <span className="text-[10px] text-slate-500">
                                  by <strong className="text-slate-700">{getApproverName(s)}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-12 text-center text-xs text-slate-400">No store history records.</div>
                      )}
                    </div>

                    {/* Desktop Excel Audit Grid */}
                    <div className="hidden sm:block max-h-[calc(100dvh-210px)] overflow-auto border-t border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 backdrop-blur-md text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-3.5 py-2.5">Item / Work</th>
                            <th className="px-3.5 py-2.5">Category</th>
                            <th className="px-3.5 py-2.5">Requested By</th>
                            <th className="px-3.5 py-2.5">Details</th>
                            <th className="px-3.5 py-2.5 text-right">Final Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/90 bg-white">
                          {historyStore.map((s) => (
                            <tr key={s.id} className="even:bg-slate-50/40 hover:bg-sky-50/50 transition">
                              <td className="px-3.5 py-3 font-bold text-slate-900">{s.title}</td>
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <span className="rounded bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 uppercase border border-purple-200/60">
                                  {s.category.replace('_', ' ')}
                                </span>
                              </td>
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEmployeeHistory(s.applicant, s.user_id)}
                                  className="text-left group"
                                >
                                  <div className="font-semibold text-slate-800 group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                                    {s.applicant?.full_name}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-500">{s.applicant?.emp_code}</div>
                                </button>
                              </td>
                              <td className="px-3.5 py-3 max-w-[260px] text-slate-600 break-words">
                                {s.description || '—'}
                              </td>
                              <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex flex-col items-end">
                                  {statusBadge(s.status)}
                                  {getApproverName(s) && (
                                    <span className="mt-0.5 text-[10px] text-slate-500">
                                      by <strong className="text-slate-700">{getApproverName(s)}</strong>
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                          {historyStore.length === 0 && (
                            <tr>
                              <td colSpan={5} className="p-12 text-center text-xs text-slate-400">
                                No store history records match your filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* ================= TAB: STAFF DIRECTORY ================= */}
          {tab === 'staff' && canSeeStaff && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-x-clip">
              <div className="sticky top-0 z-20 rounded-t-xl flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white/95 backdrop-blur-md px-3.5 py-2.5 sm:px-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Staff Directory</h2>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums">
                    {filteredStaff.length}
                  </span>
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search name, code, dept..."
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    className="h-7 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-[11px] text-slate-800 outline-none focus:border-slate-400 focus:bg-white transition"
                  />
                </div>
              </div>

              {/* Mobile Staff Cards */}
              <div className="block sm:hidden divide-y divide-slate-100 bg-white">
                {filteredStaff.map((s) => {
                  const left = Math.max(0, Number(s.annual_leave_quota) - Number(s.leaves_used));
                  return (
                    <div key={s.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openEmployeeHistory(s)}
                          className="min-w-0 text-left group"
                        >
                          <p className="font-bold text-slate-900 text-xs truncate group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                            {s.full_name}
                          </p>
                          <p className="font-mono text-[10px] text-slate-500">
                            {s.emp_code} • {s.department}{s.unit_name ? ` • ${s.unit_name}` : ''}
                          </p>
                        </button>
                        {s.isLocked ? (
                          <span className="shrink-0 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                            🔒 Locked
                          </span>
                        ) : (
                          <span className="shrink-0 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                            {left}/{s.annual_leave_quota}d
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-medium text-slate-500">Authority:</span>
                        {hasMdoAccess && s.id !== currentUser.id ? (
                          <select
                            disabled={busyId === s.id}
                            value={s.role}
                            onChange={(e) => {
                              const newRole = e.target.value as any;
                              runRowAction(s.id, () => updateEmployeeRoleAction(s.id, currentUser.id, newRole), `Authority updated for ${s.full_name}`);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                          >
                            <option value="staff">Staff (Mobile Only)</option>
                            <option value="hr_mdo">HR / MDO Authority</option>
                            <option value="accounts">Accounts Authority</option>
                            <option value="store">Store Authority</option>
                            <option value="boss">Executive Authority</option>
                          </select>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                            {s.role === 'hr_mdo' ? 'HR / MDO' : s.role === 'boss' ? 'Management' : s.role}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block max-h-[calc(100dvh-190px)] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/80 backdrop-blur-md text-[11px] font-medium tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-4 py-2.5">Department</th>
                      <th className="px-4 py-2.5">Leave Balance</th>
                      <th className="px-4 py-2.5">Guarantor</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredStaff.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => openEmployeeHistory(s)}
                            className="flex items-center gap-2.5 text-left group"
                          >
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 font-medium text-[10px] ring-1 ring-slate-200/70">
                              {getInitials(s.full_name)}
                            </div>
                            <div>
                              <div className="text-[12.5px] font-medium text-slate-900 group-hover:text-emerald-700 group-hover:underline underline-offset-2">
                                {s.full_name}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">{s.emp_code}</div>
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.department}{s.unit_name ? ` · ${s.unit_name}` : ''}
                        </td>
                        <td className="px-4 py-3 font-medium text-emerald-700 tabular-nums">
                          {Number(s.annual_leave_quota) - Number(s.leaves_used)} / {s.annual_leave_quota} days
                        </td>
                        <td className="px-4 py-3">
                          {s.isLocked ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              Locked
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Available</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                        {hasMdoAccess && s.id !== currentUser.id ? (
                            <select
                              value={s.role}
                              onChange={async (e) => {
                                const res = await updateEmployeeRoleAction(s.id, currentUser.id, e.target.value as any);
                                if (res.success) setMsg(`Authority updated for ${s.full_name}`);
                              }}
                              className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 outline-none focus:border-slate-400"
                            >
                              <option value="staff">Staff (Mobile Only)</option>
                              <option value="hr_mdo">HR / MDO Authority</option>
                              <option value="accounts">Accounts Authority</option>
                              <option value="store">Store Authority</option>
                              <option value="boss">Executive Authority</option>
                            </select>
                          ) : (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                              {s.role === 'hr_mdo' ? 'HR / MDO' : s.role === 'boss' ? 'Management' : s.role}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEmployeeHistory(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
                          >
                            <History className="h-3 w-3 text-slate-500" />
                            <span>History</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= TAB: PERSONAL DESK (EXACT MOBILE STAFF VIEW FLOW) ================= */}
          {tab === 'my' && !isPrabhSir && (
            <div className="mx-auto flex w-full max-w-md flex-col space-y-3 antialiased">
              {/* Back to Desk strip when sub-tab is active */}
              {mySubTab !== 'home' && (
                <div className="flex shrink-0 items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setMySubTab('home')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition active:scale-95"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    <span>Desk</span>
                  </button>
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    LEFT: <strong className="text-emerald-600">{myRemainingLeaves}d</strong>
                  </span>
                </div>
              )}

              {/* VIEW 1: HOME (COMPACT QUOTA + 3 LAUNCHPAD CARDS + ACTIVITY FEED) */}
              {mySubTab === 'home' && (
                <>
                  {/* Compact Quota Strip */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                      <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                        Leaves Left
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {myRemainingLeaves}
                        <span className="text-[11px] font-normal text-slate-400">/{currentUser.annual_leave_quota}d</span>
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-500">
                        USED {currentUser.leaves_used}d
                      </span>
                    </div>
                  </div>

                  {/* Action Launchpad */}
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setMySubTab('leave')}
                      className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
                    >
                      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100 bg-sky-50 text-sky-600">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-900 leading-snug">
                          Leave
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          Time-off
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMySubTab('advance')}
                      className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
                    >
                      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-600">
                        <IndianRupee className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-900 leading-snug">
                          Advance
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          Payout
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMySubTab('store')}
                      className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
                    >
                      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-purple-100 bg-purple-50 text-purple-600">
                        <Package className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-900 leading-snug">
                          Store
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          Indent
                        </span>
                      </div>
                    </button>
                  </div>

                  {/* Activity Feed */}
                  <div className="pt-1">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-mono text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        Recent Activity
                      </h3>
                      <span className="font-mono text-[10px] text-slate-400">
                        {myLeaves.length + allAdvances.filter((a) => a.user_id === currentUser.id).length + (myStore.length > 0 ? myStore : allStore.filter((s) => s.user_id === currentUser.id)).length} items
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {/* Personal Leaves */}
                      {myLeaves.map((l) => {
                        const isOpen = !!expandedMobileIds[`my-leave-${l.id}`];
                        return (
                          <div
                            key={l.id}
                            className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                          >
                            <button
                              type="button"
                              onClick={() => toggleMobileExpand(`my-leave-${l.id}`)}
                              className="flex w-full items-center justify-between gap-2 text-left"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900">
                                  Leave · {formatLeaveDuration(l)}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
                                  {l.end_date && l.end_date !== l.start_date ? `${formatDate(l.start_date)} → ${formatDate(l.end_date)}` : formatDate(l.start_date)}
                                  {l.type === 'short_leave' && l.start_time ? ` (${l.start_time}–${l.end_time})` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="flex flex-col items-end">
                                  {getLeaveStatusBadge(l)}
                                  {l.status !== 'pending' && getApproverName(l) && (
                                    <span className="mt-0.5 text-[10px] text-slate-500">
                                      by <strong className="text-slate-700">{getApproverName(l)}</strong>
                                    </span>
                                  )}
                                </div>
                                <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${isOpen ? 'rotate-90 text-slate-700' : ''}`} />
                              </div>
                            </button>

                            {isOpen && (l.reason || l.remarks || (l.status !== 'pending' && getApproverName(l))) && (
                              <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs">
                                {l.status !== 'pending' && getApproverName(l) && (
                                  <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                                    {l.status === 'approved' ? 'Approved by:' : 'Rejected by:'}{' '}
                                    <strong className="text-slate-900">{getApproverName(l)}</strong>
                                  </p>
                                )}
                                {l.reason && <p className="text-slate-700">{formatReason(l.reason)}</p>}
                                {l.remarks && (
                                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                                    Note: {l.remarks}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Personal Advances */}
                      {allAdvances
                        .filter((a) => a.user_id === currentUser.id)
                        .map((a) => (
                          <div
                            key={a.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-bold text-slate-900">
                                Advance · ₹{Number(a.amount).toLocaleString('en-IN')}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">{a.reason}</p>
                            </div>
                            <div className="flex flex-col items-end shrink-0">
                              {statusBadge(a.status)}
                              {getApproverName(a) && (
                                <span className="mt-0.5 text-[10px] text-slate-500">
                                  by <strong className="text-slate-700">{getApproverName(a)}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        ))}

                      {/* Personal Store */}
                      {(myStore.length > 0 ? myStore : allStore.filter((s) => s.user_id === currentUser.id)).map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-900">{s.title}</p>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-500 uppercase">
                              {s.category?.replace('_', ' ')}
                            </p>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            {statusBadge(s.status)}
                            {getApproverName(s) && (
                              <span className="mt-0.5 text-[10px] text-slate-500">
                                by <strong className="text-slate-700">{getApproverName(s)}</strong>
                              </span>
                            )}
                          </div>
                        </div>
                      ))}

                      {myLeaves.length === 0 && allAdvances.filter((a) => a.user_id === currentUser.id).length === 0 && (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center text-xs text-slate-400">
                          No requests submitted yet.
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* VIEW 2: LEAVE FORM (EXACT MATCH) */}
              {mySubTab === 'leave' && (
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="space-y-3">
                    <div className="border-b border-slate-100 pb-2.5">
                      <h2 className="text-sm font-bold tracking-tight text-slate-900">
                        Apply for Leave
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Select leave type, dates and reason
                      </p>
                    </div>

                    {/* Leave Type Segmented Control */}
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5">
                      {[
                        { key: 'full_day', label: 'Full Day' },
                        { key: 'half_day', label: 'Half Day' },
                        { key: 'short_leave', label: 'Short' },
                      ].map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setLeaveType(item.key as any)}
                          className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                            leaveType === item.key
                              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-950/5'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {/* Date & Time Fields */}
                    {leaveType === 'full_day' ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                            <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                              From Date
                            </label>
                            <input
                              type="date"
                              value={startDate}
                              onChange={(e) => {
                                setStartDate(e.target.value);
                                if (!endDate || e.target.value > endDate) setEndDate(e.target.value);
                              }}
                              className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-xs font-semibold text-slate-900 [color-scheme:light] focus:outline-none focus:ring-0"
                            />
                          </div>

                          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                            <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                              To Date
                            </label>
                            <input
                              type="date"
                              min={startDate}
                              value={endDate || startDate}
                              onChange={(e) => setEndDate(e.target.value)}
                              className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-xs font-semibold text-slate-900 [color-scheme:light] focus:outline-none focus:ring-0"
                            />
                          </div>
                        </div>

                        {startDate && (
                          <div className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-emerald-50/80 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
                            <span>Duration</span>
                            <span className="font-mono font-bold">{myComputedDays()} day(s)</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                          <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                            Date
                          </label>
                          <input
                            type="date"
                            value={startDate}
                            onChange={(e) => {
                              setStartDate(e.target.value);
                              setEndDate(e.target.value);
                            }}
                            className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 [color-scheme:light] focus:outline-none focus:ring-0"
                          />
                        </div>

                        {leaveType === 'short_leave' && (
                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                              <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                                From Time
                              </label>
                              <input
                                type="time"
                                value={startTime}
                                onChange={(e) => setStartTime(e.target.value)}
                                className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 [color-scheme:light] focus:outline-none focus:ring-0"
                              />
                            </div>
                            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                              <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                                To Time
                              </label>
                              <input
                                type="time"
                                value={endTime}
                                onChange={(e) => setEndTime(e.target.value)}
                                className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 [color-scheme:light] focus:outline-none focus:ring-0"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Reason Selection */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                      <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Reason for Leave
                      </label>
                      <select
                        value={leaveReasonCategory}
                        onChange={(e) => {
                          setLeaveReasonCategory(e.target.value);
                          setLeaveAttachment(null);
                          setLeaveAttachmentName('');
                        }}
                        className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-0"
                      >
                        <option value="" disabled>-- Select Reason --</option>
                        <option value="Sick">🤒 Sick</option>
                        <option value="Marriage">💍 Marriage</option>
                        <option value="Personal Work">🏠 Personal Work</option>
                        <option value="Native Visit">🚆 Native Visit</option>
                        <option value="Doctor">🩺 Doctor</option>
                        <option value="Other">📝 Other</option>
                      </select>
                    </div>

                    {/* Mandatory Document Box */}
                    {isMyAttachmentRequired && (
                      <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3 text-xs">
                        <p className="font-semibold text-amber-900">
                          {isMyMarriage ? '⚠️ Attach Wedding Card (Take photo or upload)' : '⚠️ Attach Doctor Slip (Take photo or upload)'}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {/* Option 1: Live Camera Click */}
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition active:scale-95">
                            📸 Take Photo
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  setLeaveAttachmentName(file.name || 'camera_photo.jpg');
                                  const reader = new FileReader();
                                  reader.onload = (uploadEvent) => {
                                    setLeaveAttachment(uploadEvent.target?.result as string);
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                          </label>

                          {/* Option 2: Gallery / PDF Upload */}
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition active:scale-95">
                            📁 Choose File
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  setLeaveAttachmentName(file.name);
                                  const reader = new FileReader();
                                  reader.onload = (uploadEvent) => {
                                    setLeaveAttachment(uploadEvent.target?.result as string);
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                          </label>

                          {leaveAttachmentName && (
                            <span className="max-w-[150px] truncate text-[11px] font-semibold text-emerald-700">
                              ✓ {leaveAttachmentName}
                            </span>
                          )}
                        </div>
                        {!leaveAttachment && (
                          <p className="mt-1.5 text-[10px] font-medium text-rose-600">
                            * Document is required
                          </p>
                        )}
                      </div>
                    )}

                    {/* Extra Details */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                      <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Remarks (Optional)
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Any additional remarks..."
                        value={leaveCustomReason}
                        onChange={(e) => setLeaveCustomReason(e.target.value)}
                        className="mt-0.5 block w-full resize-none border-0 bg-transparent p-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                      />
                    </div>
                  </div>

                  {/* Pinned Submit Button */}
                  <button
                    disabled={isSubmitting || !startDate || !leaveReasonCategory || (isMyAttachmentRequired && !leaveAttachment)}
                    onClick={async () => {
                      setIsSubmitting(true);
                      const finalEndDate = leaveType === 'full_day' ? (endDate || startDate) : startDate;
                      const daysCount = myComputedDays();
                      const fullReason =
                        leaveReasonCategory === 'Other' && leaveCustomReason.trim()
                          ? leaveCustomReason.trim()
                          : leaveCustomReason.trim()
                          ? `${leaveReasonCategory}: ${leaveCustomReason.trim()}`
                          : leaveReasonCategory;

                      const res = await applyLeaveAction({
                        userId: currentUser.id,
                        type: leaveType,
                        startDate,
                        endDate: finalEndDate,
                        daysCount,
                        reason: fullReason,
                        attachmentUrl: leaveAttachment || undefined,
                        startTime: leaveType === 'short_leave' ? startTime : undefined,
                        endTime: leaveType === 'short_leave' ? endTime : undefined,
                      });
                      setIsSubmitting(false);
                      if (res.error) setMsg(res.error);
                      else {
                        setMsg(`Leave request for ${daysCount} day(s) submitted!`);
                        setStartDate(''); setEndDate(''); setLeaveCustomReason(''); setLeaveAttachment(null); setLeaveAttachmentName('');
                        setMySubTab('home');
                      }
                    }}
                    className="mt-4 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                  >
                    {isSubmitting ? 'Submitting...' : 'Submit Leave Request'}
                  </button>
                </div>
              )}

              {/* VIEW 3: ADVANCE FORM (EXACT MATCH) */}
              {mySubTab === 'advance' && (
                <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="shrink-0 border-b border-slate-100 pb-2.5">
                    <h2 className="text-sm font-bold tracking-tight text-slate-900">
                      Salary Advance
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Amount, EMI & 4 guarantors
                    </p>
                  </div>

                  <div className="mt-3 flex flex-col space-y-2.5">
                    <div className="grid shrink-0 grid-cols-5 gap-2">
                      <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                        <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                          Amount (₹)
                        </label>
                        <input
                          type="number"
                          placeholder="5000"
                          value={advanceAmount}
                          onChange={(e) => setAdvanceAmount(e.target.value)}
                          className="mt-0.5 block w-full border-0 bg-transparent p-0 font-mono text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                        />
                      </div>

                      <div className="col-span-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                        <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                          Reason
                        </label>
                        <input
                          type="text"
                          placeholder="Reason..."
                          value={advanceReason}
                          onChange={(e) => setAdvanceReason(e.target.value)}
                          className="mt-0.5 block w-full border-0 bg-transparent p-0 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                        />
                      </div>
                    </div>

                    <div className="shrink-0">
                      <label className="font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Repayment EMI
                      </label>
                      <div className="mt-1 grid grid-cols-3 gap-1.5">
                        {([1, 2, 3] as const).map((months) => (
                          <button
                            key={months}
                            type="button"
                            onClick={() => setAdvanceEmi(months)}
                            className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                              advanceEmi === months
                                ? 'border-[#090D16] bg-[#090D16] text-white shadow-2xs'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {months} {months === 1 ? 'Month' : 'Months'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col space-y-2">
                      <div className="flex shrink-0 items-center justify-between">
                        <p className="font-mono text-[9px] font-semibold tracking-wider text-slate-500 uppercase">
                          Select 4 Guarantors
                        </p>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          {selectedGuarantors.length}/4
                        </span>
                      </div>

                      <div className="relative shrink-0">
                        <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Search name, ID or department..."
                          value={guarantorSearch}
                          onChange={(e) => setGuarantorSearch(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8.5 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                        />
                      </div>

                      <div className="max-h-[140px] space-y-1.5 overflow-y-auto pr-0.5">
                        {myFilteredGuarantors.map((emp) => {
                          const picked = selectedGuarantors.includes(emp.id);
                          return (
                            <button
                              key={emp.id}
                              type="button"
                              disabled={emp.isLocked}
                              onClick={() => toggleMyGuarantor(emp.id)}
                              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-[11px] transition ${
                                emp.isLocked
                                  ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400'
                                  : picked
                                  ? 'border-emerald-500/40 bg-emerald-50/80 font-semibold text-emerald-950'
                                  : 'border-slate-200/80 bg-white text-slate-800 hover:border-slate-300'
                              }`}
                            >
                              <span className="truncate">
                                <strong className="font-semibold">{emp.full_name}</strong>{' '}
                                <span className="font-mono text-[10px] text-slate-400">({emp.emp_code})</span> · {emp.department}
                              </span>
                              <span className="shrink-0 pl-2 font-mono text-[10px] font-semibold">
                                {emp.isLocked ? '🔒 BUSY' : picked ? '✓ PICKED' : '+ PICK'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    disabled={isSubmitting || selectedGuarantors.length !== 4}
                    onClick={async () => {
                      setIsSubmitting(true);
                      const res = await applyAdvanceAction({
                        userId: currentUser.id,
                        amount: Number(advanceAmount),
                        reason: advanceReason,
                        installments: advanceEmi,
                        guarantorIds: selectedGuarantors,
                      });
                      setIsSubmitting(false);
                      if (res.error) setMsg(res.error);
                      else {
                        setMsg(`Sent to 4 guarantors for approval! (${advanceEmi} EMI Selected)`);
                        setAdvanceAmount(''); setAdvanceReason(''); setAdvanceEmi(3); setSelectedGuarantors([]);
                        setMySubTab('home');
                      }
                    }}
                    className="mt-3 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                  >
                    {isSubmitting ? 'Sending...' : 'Submit Advance Request'}
                  </button>
                </div>
              )}

              {/* VIEW 4: STORE FORM (EXACT MATCH) */}
              {mySubTab === 'store' && (
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="space-y-3">
                    <div className="border-b border-slate-100 pb-2.5">
                      <h2 className="text-sm font-bold tracking-tight text-slate-900">
                        Store & IT Indent
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Request uniforms, supplies or hardware repair
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                      <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Category
                      </label>
                      <select
                        value={storeCat}
                        onChange={(e) => setStoreCat(e.target.value as any)}
                        className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-0"
                      >
                        <option value="uniform">Uniform</option>
                        <option value="stationery">Stationery</option>
                        <option value="laptop_repair">IT / Repair</option>
                        <option value="tools_other">Other</option>
                      </select>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                      <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Item / Work Title
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Uniform Size L, Register..."
                        value={storeTitle}
                        onChange={(e) => setStoreTitle(e.target.value)}
                        className="mt-0.5 block w-full border-0 bg-transparent p-0 text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                      />
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                      <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                        Details
                      </label>
                      <textarea
                        rows={4}
                        placeholder="Quantity, asset ID or remarks..."
                        value={storeDesc}
                        onChange={(e) => setStoreDesc(e.target.value)}
                        className="mt-0.5 block w-full resize-none border-0 bg-transparent p-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                      />
                    </div>
                  </div>

                  <button
                    disabled={isSubmitting || !storeTitle.trim()}
                    onClick={async () => {
                      setIsSubmitting(true);
                      const res = await createStoreRequestAction({
                        userId: currentUser.id,
                        category: storeCat,
                        title: storeTitle,
                        description: storeDesc,
                      });
                      setIsSubmitting(false);
                      if (res.error) setMsg(res.error);
                      else {
                        setMsg('Request sent to HR/MDO!');
                        setStoreTitle(''); setStoreDesc('');
                        setMySubTab('home');
                      }
                    }}
                    className="mt-4 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                  >
                    {isSubmitting ? 'Sending...' : 'Submit Requirement'}
                  </button>
                </div>
              )}
            </div>
          )}
          </div>
        </main>
      </div>
{/* ================= 5. ENTERPRISE LIVE EVENT TOAST ================= */}
{liveToast && (
  <aside 
    role="alert" 
    aria-live="assertive"
    className="fixed top-4 right-4 z-50 flex w-[400px] max-w-[92vw] flex-col rounded-xl border border-zinc-800/90 bg-[#090D16]/95 p-3.5 text-white shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl ring-1 ring-white/10 animate-in slide-in-from-top-3 duration-150"
  >
    {/* Micro status header bar */}
    <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5 mb-3">
      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
        </span>
        <span className="text-[10px] font-mono font-bold tracking-widest text-slate-400 uppercase">
          INBOUND DISPATCH EVENT
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-300 uppercase">
          {liveToast.type}
        </span>
        <button
          onClick={() => setLiveToast(null)}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

    {/* Body content with category icon */}
    <div className="flex items-start gap-3">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold shadow-inner ${
          liveToast.type === 'advance'
            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
            : liveToast.type === 'leave'
            ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
            : 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
        }`}
      >
        {liveToast.type === 'advance' ? (
          <IndianRupee className="h-5 w-5" />
        ) : liveToast.type === 'leave' ? (
          <Calendar className="h-5 w-5" />
        ) : (
          <Package className="h-5 w-5" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h4 className="text-[11px] font-black tracking-wide text-white uppercase leading-snug">
          {liveToast.title}
        </h4>
        <p className="mt-1 text-xs text-slate-300 leading-relaxed font-normal">
          {liveToast.desc}
        </p>
      </div>
    </div>

    {/* Quick-action trigger */}
    <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-slate-800/60 pt-3">
    <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-white transition"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab(liveToast.targetTab);
                  setLiveToast(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold text-slate-950 transition active:scale-95 shadow-sm ${
                  liveToast.type === 'advance'
                    ? 'bg-emerald-400 hover:bg-emerald-300'
                    : liveToast.type === 'leave'
                    ? 'bg-sky-400 hover:bg-sky-300'
                    : 'bg-purple-400 hover:bg-purple-300'
                }`}
              >
                <span>Open in {liveToast.targetTab.toUpperCase()}</span>
                <ChevronRight className="h-3 w-3 stroke-[3]" />
              </button>
    </div>
  </aside>
)}
      {/* ================= 3. CLEAN ON-SCREEN DIALOG (POPUP) ================= */}
      {activeAction && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100 animate-in slide-in-from-bottom-5 sm:slide-in-from-bottom-0">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
              <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    activeAction.type === 'remark'
                      ? 'bg-amber-100 text-amber-800'
                      : activeAction.type === 'approve'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {activeAction.type === 'remark' ? (
                    <MessageSquareText className="h-5 w-5" />
                  ) : activeAction.type === 'approve' ? (
                    <Check className="h-5 w-5" />
                  ) : activeAction.type === 'reject' ? (
                    <AlertTriangle className="h-5 w-5" />
                  ) : (
                    <RotateCcw className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {activeAction.type === 'remark'
                      ? 'Send Note to Employee'
                      : activeAction.type === 'approve'
                      ? 'Confirm Approval'
                      : activeAction.type === 'reject'
                      ? 'Reject Leave Application'
                      : 'Revoke Leave Approval'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">{activeAction.applicantName}</p>
                </div>
              </div>
              <button
                onClick={() => setActiveAction(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Approve / Revoke Confirmation Content */}
            {activeAction.type === 'approve' ? (
              <div className="mt-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-slate-700">
                  <p className="font-bold text-emerald-900">Are you sure you want to approve?</p>
                  <p className="mt-1">
                    You are approving the {activeAction.module || 'leave'} request for{' '}
                    <strong>{activeAction.applicantName}</strong>
                    {activeAction.detail ? ` (${activeAction.detail})` : ''}.
                  </p>
                </div>
              </div>
            ) : activeAction.type === 'revoke' ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-slate-700">
                  <p className="font-bold text-rose-900">Confirmation Required</p>
                  <p className="mt-1">
                    Are you sure you want to revoke the approval for <strong>{activeAction.applicantName}</strong>?
                  </p>
                  <ul className="mt-2 list-disc list-inside space-y-1 text-slate-600">
                    <li>The leave request will be marked as <strong>Pending</strong> (Wapas review queue me chali jayegi).</li>
                    <li>The deducted leave quota will be <strong>restored immediately</strong>.</li>
                    <li>Employee ko alert jayega ki unki application dobara pending me hai.</li>
                  </ul>
                </div>
              </div>
            ) : (
              /* Clean Remark / Reject Form (No Suggestions) */
              <div className="mt-4 space-y-3">
                {activeAction.type === 'remark' && (() => {
                  const targetLeave = allLeaves.find((x) => x.id === activeAction.id);
                  const thread = parseLeaveNotes(targetLeave?.remarks);
                  if (thread.length === 0) return null;
                  return (
                    <div className="max-h-48 overflow-y-auto space-y-2 rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 [scrollbar-width:thin]">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Discussion History ({thread.length})
                      </p>
                      {thread.map((msg, i) => (
                        <div key={i} className="rounded-lg border border-slate-200/70 bg-white p-2.5 text-xs shadow-2xs">
                          <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                            <span className="font-bold text-slate-800">{msg.sender}</span>
                            {msg.at && <span>{formatAppliedAt(msg.at)}</span>}
                          </div>
                          <p className="mt-1 text-slate-700 whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                <div>
                  <textarea
                    rows={3}
                    value={actionInput}
                    onChange={(e) => setActionInput(e.target.value)}
                    placeholder={
                      activeAction.type === 'remark'
                        ? 'Type your note or reply...'
                        : 'Specify rejection reason...'
                    }
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-300 transition"
                  />
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                onClick={() => setActiveAction(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>

              {activeAction.type === 'remark' && (
                <button
                  disabled={!actionInput.trim() || busyId === activeAction.id}
                  onClick={async () => {
                    const ok = await runRowAction(
                      activeAction.id,
                      () => sendLeaveRemarkAction(activeAction.id, currentUser.id, actionInput),
                      `Message sent to ${activeAction.applicantName}.`
                    );
                    if (ok) setActiveAction(null);
                  }}
                  className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-amber-700 disabled:opacity-50"
                >
                  {busyId === activeAction.id ? 'Sending...' : 'Send Note'}
                </button>
              )}

              {activeAction.type === 'reject' && (
                <button
                  disabled={!actionInput.trim() || busyId === activeAction.id}
                  onClick={async () => {
                    const ok = await runRowAction(
                      activeAction.id,
                      () => reviewLeaveAction(activeAction.id, currentUser.id, 'rejected', actionInput),
                      `Leave application rejected for ${activeAction.applicantName}.`
                    );
                    if (ok) setActiveAction(null);
                  }}
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-rose-700 disabled:opacity-50"
                >
                  {busyId === activeAction.id ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              )}

{activeAction.type === 'approve' && (
                <button
                  disabled={busyId === activeAction.id}
                  onClick={async () => {
                    const mod = activeAction.module || 'leave';
                    const ok = await runRowAction(
                      activeAction.id,
                      () =>
                        mod === 'advance'
                          ? bossReviewAdvanceAction(activeAction.id, currentUser.id, true)
                          : mod === 'store'
                          ? updateStoreStatusAction(activeAction.id, currentUser.id, 'approved_to_store')
                          : reviewLeaveAction(activeAction.id, currentUser.id, 'approved'),
                      mod === 'advance'
                        ? `Advance approved for ${activeAction.applicantName}.`
                        : mod === 'store'
                        ? `Dispatched "${activeAction.detail || 'item'}" to Store.`
                        : `Leave approved for ${activeAction.applicantName}.`
                    );
                    if (ok) setActiveAction(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{busyId === activeAction.id ? 'Approving...' : 'Yes, Approve'}</span>
                </button>
              )}

              {activeAction.type === 'revoke' && (
                <button
                  disabled={busyId === activeAction.id}
                  onClick={async () => {
                    const ok = await runRowAction(
                      activeAction.id,
                      () => revertLeaveApprovalAction(activeAction.id, currentUser.id),
                      `Approval revoked and quota restored for ${activeAction.applicantName}.`
                    );
                    if (ok) setActiveAction(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-rose-700 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{busyId === activeAction.id ? 'Revoking...' : 'Confirm Revocation'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ================= MOBILE THUMB-ZONE BOTTOM NAV ================= */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200/90 bg-white/95 backdrop-blur-xl px-1 py-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] md:hidden">
        <button
          onClick={() => setTab('overview')}
          className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
            tab === 'overview' ? 'text-slate-950 bg-slate-100' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>Home</span>
        </button>
        {canSeeLeaves && (
          <button
            onClick={() => setTab('leaves')}
            className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'leaves' ? 'text-emerald-700 bg-emerald-50/80' : 'text-slate-500'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>Leaves</span>
            {pendingLeavesCount > 0 && (
              <span className="absolute top-1 right-1/4 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-white">
                {pendingLeavesCount}
              </span>
            )}
          </button>
        )}
        {canSeeAdvances && (
          <button
            onClick={() => setTab('advances')}
            className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'advances' ? 'text-blue-700 bg-blue-50/80' : 'text-slate-500'
            }`}
          >
            <IndianRupee className="h-4 w-4" />
            <span>Advances</span>
            {actionAdvancesCount > 0 && (
              <span className="absolute top-1 right-1/4 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[9px] font-bold text-white">
                {actionAdvancesCount}
              </span>
            )}
          </button>
        )}
        {canSeeStore && (
          <button
            onClick={() => setTab('store')}
            className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'store' ? 'text-purple-700 bg-purple-50/80' : 'text-slate-500'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>Store</span>
            {actionStoreCount > 0 && (
              <span className="absolute top-1 right-1/4 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-600 px-1 font-mono text-[9px] font-bold text-white">
                {actionStoreCount}
              </span>
            )}
          </button>
        )}
        {canSeeStaff && (
          <button
            onClick={() => setTab('staff')}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'staff' ? 'text-slate-900 bg-slate-100' : 'text-slate-500'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Staff</span>
          </button>
        )}
        {!isPrabhSir && (
          <button
            onClick={() => setTab('my')}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'my' ? 'text-emerald-700 bg-emerald-50/80' : 'text-slate-500'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            <span>Desk</span>
          </button>
        )}
        {(canSeeLeaves || canSeeAdvances || canSeeStore) && (
          <button
            onClick={() => setTab('history')}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              tab === 'history' ? 'text-slate-900 bg-slate-100' : 'text-slate-500'
            }`}
          >
            <History className="h-4 w-4" />
            <span>History</span>
          </button>
        )}
      </nav>

      {/* ================= EMPLOYEE 360° COMPLETE HISTORY DRAWER (MNC HR STANDARD) ================= */}
      {selectedEmployee && (() => {
        const empId = selectedEmployee.id;
        const empCode = selectedEmployee.emp_code;

        const empLeaves = allLeaves.filter(
          (l) => (empId && l.user_id === empId) || (empCode && l.applicant?.emp_code === empCode)
        );
        const empAdvances = allAdvances.filter(
          (a) => (empId && a.user_id === empId) || (empCode && a.applicant?.emp_code === empCode)
        );
        const empStore = allStore.filter(
          (s) => (empId && s.user_id === empId) || (empCode && s.applicant?.emp_code === empCode)
        );
        const empGuarantorOf = allAdvances.filter((a) =>
          (a.guarantors || []).some(
            (g: any) =>
              (empId && (g.guarantor_id === empId || g.guarantor?.id === empId)) ||
              (empCode && g.guarantor?.emp_code === empCode)
          )
        );

        const empQuota = Number(selectedEmployee.annual_leave_quota || 18);
        const empUsed = Number(selectedEmployee.leaves_used || 0);
        const empLeft = Math.max(0, empQuota - empUsed);
        const leavePercentage = Math.min(100, Math.round((empLeft / (empQuota || 1)) * 100));

        const totalAdvAmount = empAdvances
          .filter((a) => !['rejected_by_boss', 'guarantor_rejected'].includes(a.status))
          .reduce((sum, a) => sum + Number(a.amount || 0), 0);

        const timeline = [
          ...empLeaves.map((l) => ({
            kind: 'leave' as const,
            id: `l-${l.id}`,
            sortAt: new Date(l.created_at || l.start_date || 0).getTime(),
            item: l,
          })),
          ...empAdvances.map((a) => ({
            kind: 'advance' as const,
            id: `a-${a.id}`,
            sortAt: new Date(a.created_at || 0).getTime(),
            item: a,
          })),
          ...empStore.map((s) => ({
            kind: 'store' as const,
            id: `s-${s.id}`,
            sortAt: new Date(s.created_at || 0).getTime(),
            item: s,
          })),
          ...empGuarantorOf.map((g) => ({
            kind: 'guarantor' as const,
            id: `g-${g.id}`,
            sortAt: new Date(g.created_at || 0).getTime(),
            item: g,
          })),
        ].sort((a, b) => b.sortAt - a.sortAt);

        const filteredTimeline =
          empHistoryTab === 'all'
            ? timeline
            : timeline.filter((t) =>
                empHistoryTab === 'leaves'
                  ? t.kind === 'leave'
                  : empHistoryTab === 'advances'
                  ? t.kind === 'advance'
                  : empHistoryTab === 'store'
                  ? t.kind === 'store'
                  : t.kind === 'guarantor'
              );

        return (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
            {/* Backdrop click area */}
            <div className="flex-1" onClick={() => setSelectedEmployee(null)} />

            {/* Sleek, Compact Side Drawer (Linear / Stripe inspired ~460px) */}
            <aside className="relative flex h-full w-full max-w-[460px] flex-col bg-white shadow-2xl border-l border-slate-200/90 animate-in slide-in-from-right duration-200">
              {/* COMPACT HEADER */}
              <div className="shrink-0 border-b border-slate-100 bg-white px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-bold text-xs text-white">
                      {getInitials(selectedEmployee.full_name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-xs font-bold text-slate-950">
                          {selectedEmployee.full_name}
                        </h3>
                        <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-1 py-0.2 rounded">
                          {selectedEmployee.emp_code}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {selectedEmployee.department || 'Operations'}
                        {selectedEmployee.unit_name ? ` · ${selectedEmployee.unit_name}` : ''}
                        <span className="mx-1 text-slate-300">·</span>
                        <span className={selectedEmployee.isLocked ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-medium'}>
                          {selectedEmployee.isLocked ? 'Guarantor Locked' : 'Guarantor Free'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedEmployee(null)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition"
                    aria-label="Close"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* CONSOLIDATED 4-METRIC STRIP (Single aligned row) */}
                <div className="mt-2.5 grid grid-cols-4 divide-x divide-slate-100 rounded-lg border border-slate-200/80 bg-slate-50/60 py-1.5">
                  <div className="px-1 text-center">
                    <div className="text-[10px] text-slate-400 font-medium">Balance</div>
                    <div className="font-mono text-xs font-bold text-emerald-700">{empLeft}d</div>
                  </div>
                  <div className="px-1 text-center">
                    <div className="text-[10px] text-slate-400 font-medium">Leaves</div>
                    <div className="font-mono text-xs font-bold text-slate-900">{empLeaves.length}</div>
                  </div>
                  <div className="px-1 text-center">
                    <div className="text-[10px] text-slate-400 font-medium">Advances</div>
                    <div className="font-mono text-xs font-bold text-slate-900">₹{totalAdvAmount.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="px-1 text-center">
                    <div className="text-[10px] text-slate-400 font-medium">Store / G</div>
                    <div className="font-mono text-xs font-bold text-slate-900">{empStore.length} / {empGuarantorOf.length}</div>
                  </div>
                </div>

                {/* TIGHT PILL FILTER */}
                <div className="mt-2.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {[
                    { key: 'all', label: 'All', count: timeline.length },
                    { key: 'leaves', label: 'Leaves', count: empLeaves.length },
                    { key: 'advances', label: 'Advances', count: empAdvances.length },
                    { key: 'store', label: 'Store', count: empStore.length },
                    { key: 'guarantor', label: 'Guarantor', count: empGuarantorOf.length },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setEmpHistoryTab(t.key as any)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                        empHistoryTab === t.key
                          ? 'bg-slate-900 text-white font-semibold shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className={`text-[10px] ${empHistoryTab === t.key ? 'text-white/80' : 'text-slate-400'}`}>
                        {t.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* TIGHT, WELL-ALIGNED ACTIVITY FEED */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-2 [scrollbar-width:thin] bg-[#FAFAFA]">
                {filteredTimeline.map((entry) => {
                  /* 1. LEAVE CARD */
                  if (entry.kind === 'leave') {
                    const l = entry.item;
                    const approver = getApproverName(l);
                    const isRange = l.end_date && l.end_date !== l.start_date;
                    const notes = parseLeaveNotes(l.remarks);

                    return (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-2 shadow-2xs hover:border-slate-300 transition"
                      >
                        {/* Top Line: Badge, Date, Duration & Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="rounded bg-sky-50 px-1.5 py-0.2 font-mono text-[9px] font-bold text-sky-700 border border-sky-200/60 uppercase">
                              Leave
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums truncate">
                              {isRange ? `${formatDate(l.start_date)} – ${formatDate(l.end_date)}` : formatDate(l.start_date)}
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">({formatLeaveDuration(l)})</span>
                          </div>
                          {getLeaveStatusBadge(l)}
                        </div>

                        {/* Reason Line */}
                        <div className="flex items-baseline gap-1.5 text-xs">
                          <span className="text-[11px] text-slate-400 font-medium shrink-0">Reason:</span>
                          <span className="font-medium text-slate-800 break-words">{formatReason(l.reason)}</span>
                        </div>

                        {/* Attachment Link (Compact) */}
                        {l.attachment_url && (
                          <div>
                            <button
                              type="button"
                              onClick={() => openLeaveAttachment(l.id, l.attachment_url)}
                              className="inline-flex items-center gap-1 rounded bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200 transition"
                            >
                              <FileText className="h-3 w-3 text-indigo-600" />
                              <span>View Attachment</span>
                              <ArrowUpRight className="h-2.5 w-2.5 text-slate-400" />
                            </button>
                          </div>
                        )}

                        {/* Discussion Note if present */}
                        {notes.length > 0 && (
                          <div className="rounded bg-amber-50/70 p-1.5 text-[11px] text-amber-900 border border-amber-200/50">
                            <strong>Note:</strong> {notes[notes.length - 1]?.text}
                          </div>
                        )}

                        {/* Footer Line: Applied & Approver */}
                        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-50 font-mono">
                          <span>Applied: {l.created_at ? formatAppliedAt(l.created_at) : '—'}</span>
                          {l.status !== 'pending' && approver && (
                            <span className="text-slate-600">By <strong>{approver}</strong></span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  /* 2. ADVANCE CARD */
                  if (entry.kind === 'advance') {
                    const a = entry.item;
                    const approver = getApproverName(a);
                    const emiMatch = typeof a.reason === 'string' ? a.reason.match(/^\[EMI:\s*([^\]]+)\]\s*(.*)$/i) : null;

                    return (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-2 shadow-2xs hover:border-slate-300 transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-mono text-[9px] font-bold text-emerald-800 border border-emerald-200/60 uppercase">
                              Advance
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                              ₹{Number(a.amount).toLocaleString('en-IN')}
                            </span>
                            {emiMatch?.[1] && (
                              <span className="font-mono text-[10px] text-indigo-700 bg-indigo-50 px-1 rounded">
                                {emiMatch[1]}
                              </span>
                            )}
                          </div>
                          {statusBadge(a.status)}
                        </div>

                        <div className="flex items-baseline gap-1.5 text-xs">
                          <span className="text-[11px] text-slate-400 font-medium shrink-0">Reason:</span>
                          <span className="text-slate-700 truncate">
                            {(emiMatch ? emiMatch[2] : a.reason) || 'Salary advance'}
                          </span>
                        </div>

                        {/* 4 Guarantors Pills */}
                        {(a.guarantors || []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {a.guarantors.map((g: any, idx: number) => (
                              <span
                                key={idx}
                                className={`rounded px-1.5 py-0.2 text-[10px] border ${
                                  g.consent_status === 'accepted'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : g.consent_status === 'declined'
                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}
                              >
                                {g.guarantor?.full_name?.split(' ')[0] || 'Staff'} · {g.consent_status}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-50 font-mono">
                          <span>Filed: {a.created_at ? formatAppliedAt(a.created_at) : '—'}</span>
                          {approver && <span className="text-slate-600">By <strong>{approver}</strong></span>}
                        </div>
                      </div>
                    );
                  }

                  /* 3. STORE CARD */
                  if (entry.kind === 'store') {
                    const s = entry.item;
                    const approver = getApproverName(s);

                    return (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-1.5 shadow-2xs hover:border-slate-300 transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="rounded bg-purple-50 px-1.5 py-0.2 font-mono text-[9px] font-bold text-purple-700 border border-purple-200/60 uppercase">
                              Store
                            </span>
                            <span className="text-xs font-bold text-slate-900 truncate">{s.title}</span>
                          </div>
                          {statusBadge(s.status)}
                        </div>

                        {s.description && (
                          <p className="text-xs text-slate-600 truncate">{s.description}</p>
                        )}

                        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-50 font-mono">
                          <span>Requested: {s.created_at ? formatAppliedAt(s.created_at) : '—'}</span>
                          {approver && <span className="text-slate-600">By <strong>{approver}</strong></span>}
                        </div>
                      </div>
                    );
                  }

                  /* 4. GUARANTOR CARD */
                  const gAdv = entry.item;
                  const myGuarantee = (gAdv.guarantors || []).find(
                    (g: any) =>
                      (empId && (g.guarantor_id === empId || g.guarantor?.id === empId)) ||
                      (empCode && g.guarantor?.emp_code === empCode)
                  );

                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-1.5 shadow-2xs hover:border-slate-300 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-amber-50 px-1.5 py-0.2 font-mono text-[9px] font-bold text-amber-800 border border-amber-200/60 uppercase">
                            Guarantor
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            For {gAdv.applicant?.full_name || 'Staff'} (₹{Number(gAdv.amount).toLocaleString('en-IN')})
                          </span>
                        </div>
                        {statusBadge(gAdv.status)}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <span className="text-slate-500">Consent:</span>
                        <span
                          className={`font-semibold uppercase text-[10px] ${
                            myGuarantee?.consent_status === 'accepted'
                              ? 'text-emerald-700'
                              : myGuarantee?.consent_status === 'declined'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {myGuarantee?.consent_status || 'Pending'}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {filteredTimeline.length === 0 && (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white py-12 text-center">
                    <History className="mx-auto h-6 w-6 text-slate-300" />
                    <p className="mt-1.5 text-xs font-semibold text-slate-600">No records found</p>
                    <p className="text-[11px] text-slate-400">Nothing logged under this tab.</p>
                  </div>
                )}
              </div>
            </aside>
          </div>
        );
      })()}

      {/* ================= IN-APP ATTACHMENT VIEWER MODAL ================= */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-3 animate-in fade-in"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="relative flex flex-col max-w-lg w-full max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-white">
              <span className="text-xs font-bold text-slate-900">Attachment Preview</span>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-50 min-h-[280px]">
              {previewAttachment.isImage ? (
                <img
                  src={previewAttachment.url}
                  alt="Attachment Preview"
                  className="max-h-[70vh] w-auto max-w-full object-contain rounded-lg shadow-2xs"
                />
              ) : (
                <object
                  data={previewAttachment.url}
                  type="application/pdf"
                  className="w-full h-[65vh] rounded-lg border border-slate-200 bg-white"
                >
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-2">
                    <p className="text-xs text-slate-600">Document ready to open.</p>
                    <button
                      type="button"
                      onClick={() => window.open(previewAttachment.url, '_blank')}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-95 transition"
                    >
                      Open PDF in New Window ↗
                    </button>
                  </div>
                </object>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 bg-white">
              <span className="text-[11px] text-slate-400 font-mono">
                {previewAttachment.isImage ? 'Image Document' : 'Document File'}
              </span>
              <button
                type="button"
                onClick={() => window.open(previewAttachment.url, '_blank')}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 active:scale-95 transition"
              >
                Open Full ↗
              </button>
            </div>
          </div>
        </div>
      )}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <LogOut className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Confirm Logout</h3>
                <p className="text-xs text-slate-500">End your current authority session</p>
              </div>
            </div>

            <p className="mt-3.5 text-xs text-slate-600">
              Are you sure you want to log out of the SPARA Authority Portal?
            </p>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3.5">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => logoutAction()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-rose-700 transition active:scale-95"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}