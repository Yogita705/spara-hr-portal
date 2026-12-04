'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calendar, IndianRupee, Package, ShieldCheck,
  Bell, LogOut, Search, Home, ArrowLeft, ChevronRight, UserCheck,
} from 'lucide-react';
import {
  applyLeaveAction,
  applyAdvanceAction,
  respondGuarantorAction,
  createStoreRequestAction,
  markNotificationsReadAction,
  managerReviewLeaveAction,
  undoManagerLeaveReviewAction,
  sendLeaveRemarkAction,
  replyLeaveRemarkAction,
} from '@/app/actions/hr-actions';
import { logoutAction } from '@/app/actions/auth-actions';
import { createClient } from '@/lib/supabase/client';

type Employee = {
  id: string;
  full_name: string;
  emp_code: string;
  department: string;
  isLocked: boolean;
};

export default function MobileStaffView({
  currentUser,
  allEmployees,
  myLeaves,
  myAdvances,
  myStoreRequests,
  guarantorRequests,
  notifications,
  teamLeaveRequests = [],
}: {
  currentUser: { id: string; full_name: string; emp_code: string; annual_leave_quota: number; leaves_used: number; role: string; preferred_lang?: string };
  allEmployees: Employee[];
  myLeaves: any[];
  myAdvances: any[];
  myStoreRequests: any[];
  guarantorRequests: any[];
  notifications: any[];
  teamLeaveRequests?: any[];
}) {
  const [activeTab, setActiveTab] = useState<'home' | 'leave' | 'advance' | 'store' | 'alerts' | 'approvals'>('home');
  const [teamApprovalTab, setTeamApprovalTab] = useState<'pending' | 'reviewed'>('pending');
  const [actionCard, setActionCard] = useState<{ id: string; type: 'approve' | 'reject' | 'note' } | null>(null);
  const [actionInputText, setActionInputText] = useState('');
  const [confirmingUndoId, setConfirmingUndoId] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [replyLeaveId, setReplyLeaveId] = useState<string | null>(null);
  const [replyLeaveText, setReplyLeaveText] = useState('');

  const parseRemarksThread = (raw?: string | null): Array<{ sender: string; sender_id?: string; role?: string; text: string; at?: string }> => {
    if (!raw) return [];
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p;
    } catch {}
    return [{ sender: 'Office', text: String(raw) }];
  };
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Auto-dismiss the message banner after 3.5 seconds
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      setMessage(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [message]);

  const [localTeamRequests, setLocalTeamRequests] = useState(teamLeaveRequests);

  useEffect(() => {
    setLocalTeamRequests(teamLeaveRequests);
  }, [teamLeaveRequests]);

  const pendingTeamRequests = (localTeamRequests || []).filter(
    (tl) => tl.manager_status === 'pending' || !tl.manager_status
  );
  const reviewedTeamRequests = (localTeamRequests || []).filter(
    (tl) => tl.manager_status && tl.manager_status !== 'pending'
  );
  // Supabase ke preferred_lang ke hisaab se default language set hogi
  const [lang, setLang] = useState<'hi' | 'en'>(currentUser.preferred_lang === 'en' ? 'en' : 'hi');
  const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const [busy, setBusy] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const toggleExpand = (id: string) => setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  const formatLeaveDuration = (l: any) => {
    if (l.type === 'full_day') {
      const d = Number(l.days_count || 1);
      return `${d} ${d === 1 ? 'Day' : 'Days'}`;
    }
    if (l.type === 'half_day') return 'Half Day';
    if (l.type === 'short_leave') return 'Short Leave';
    return `${l.days_count || 1} Days`;
  };
  const formatDate = (d?: string | null) => {
    if (!d) return '';
    const [y, m, day] = d.slice(0, 10).split('-');
    return y && m && day ? `${day}/${m}/${y}` : d;
  };

  const resolveEmpName = (id?: string | null) => {
    if (!id) return '';
    if (id === currentUser.id) return currentUser.full_name;
    const found = allEmployees.find((e) => e.id === id);
    if (found?.full_name) return found.full_name;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(id)) ? '' : String(id);
  };

  const getApproverName = (item: any) => {
    const directName =
      item?.approver?.full_name ||
      item?.reviewer?.full_name ||
      item?.reviewed_by_user?.full_name ||
      item?.approved_by_user?.full_name ||
      item?.mdo_reviewer?.full_name ||
      item?.boss_reviewer?.full_name ||
      item?.settler?.full_name;
    if (directName) return directName;

    if (item?.reviewed_by) return resolveEmpName(item.reviewed_by);

    if (item?.accounts_settled_by || item?.boss_approved_by) {
      const bossName = resolveEmpName(item.boss_approved_by);
      const accName = resolveEmpName(item.accounts_settled_by);
      if (bossName && accName && bossName !== accName) return `${bossName} · Paid: ${accName}`;
      return accName || bossName;
    }

    if (item?.store_completed_by || item?.mdo_reviewed_by) {
      const mdoName = resolveEmpName(item.mdo_reviewed_by);
      const storeName = resolveEmpName(item.store_completed_by);
      if (mdoName && storeName && mdoName !== storeName) return `${mdoName} · Issued: ${storeName}`;
      return storeName || mdoName;
    }

    return '';
  };
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);
  const router = useRouter();

  // 👉 Auto-update: Chutti, advance ya alert aate hi screen live refresh hogi (recent se hatane ki zaroorat nahi)
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const triggerRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 800);
    };

    const channel = supabase
      .channel('staff-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'advance_requests' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_requests' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, triggerRefresh)
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [router]);

  // 👉 FAIL-SAFE: Agar Dashboard wali ID mobile me yahan aa jaye, turant /dashboard par bhejo
  useEffect(() => {
    if (currentUser?.role && currentUser.role !== 'staff') {
      router.replace('/dashboard');
    }
  }, [currentUser?.role, router]);

  const audioCtxRef = useRef<AudioContext | null>(null);

  // 1. Mobile WebKit & Android Gesture Unlock (Audio + Voice + Notification Permission)
  useEffect(() => {
    const unlockBoth = () => {
      try {
        // Mobile Notification permission ask on first user screen tap
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
          Notification.requestPermission();
        }

        // AudioContext unlock
        const AudioClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!audioCtxRef.current && AudioClass) audioCtxRef.current = new AudioClass();
        if (audioCtxRef.current?.state === 'suspended') audioCtxRef.current.resume();

        // SpeechSynthesis Priming for Mobile
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const primer = new SpeechSynthesisUtterance(' ');
          primer.volume = 0.01;
          window.speechSynthesis.speak(primer);
        }
      } catch {}
    };

    window.addEventListener('touchstart', unlockBoth, { once: true });
    window.addEventListener('click', unlockBoth, { once: true });
    return () => {
      window.removeEventListener('touchstart', unlockBoth);
      window.removeEventListener('click', unlockBoth);
    };
  }, []);

  // 2. iPhone-Certified Sound & Voice Alert
  const playVoiceNotification = (messageText: string) => {
    try {
      // 1. Loud Chime (Tun)
      const AudioClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioClass) {
        if (!audioCtxRef.current) audioCtxRef.current = new AudioClass();
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume();

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.9, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }

      // 2. Siri/iOS Voice (en-IN works on 100% of iPhones)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.resume(); // Fixes iOS paused queue lockup

        const utterance = new SpeechSynthesisUtterance(messageText);
        utterance.volume = 1.0;
        utterance.rate = 0.95;
        utterance.pitch = 1.0;
        utterance.lang = 'en-IN'; // Indian accent (Always downloaded on iOS)

        const allVoices = window.speechSynthesis.getVoices();
        const indianVoice = allVoices.find(
          (v) => v.lang === 'en-IN' || v.lang === 'hi-IN' || v.name.includes('India') || v.name.includes('Rishi')
        );
        if (indianVoice) utterance.voice = indianVoice;

        setTimeout(() => {
          window.speechSynthesis.speak(utterance);
        }, 150);
      }
    } catch {}
  };

  // 3. App Icon Badge Count + Hindi Voice Detection
  const prevNotifCount = useRef(notifications.length);
  const prevGuarantorCount = useRef(guarantorRequests.length);

  // Phone App Icon par red number (badge) set karna
  useEffect(() => {
    const unread = notifications.filter((n) => !n.is_read).length;
    if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator) {
      if (unread > 0) {
        (navigator as any).setAppBadge(unread).catch(() => {});
      } else {
        (navigator as any).clearAppBadge().catch(() => {});
      }
    }
  }, [notifications]);

  useEffect(() => {
    const hasNewNotif = notifications.length > prevNotifCount.current;
    const hasNewGuarantor = guarantorRequests.length > prevGuarantorCount.current;

    if (hasNewNotif || hasNewGuarantor) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([250, 100, 250]);
      }

      // Voice kya bolegi decide karein
      let hindiVoiceMessage = 'Aapke liye nayi notification aayi hai.';

      if (hasNewGuarantor) {
        hindiVoiceMessage = 'Dhyan dein, aapko advance guarantor banne ki request aayi hai.';
      } else if (hasNewNotif && notifications[0]) {
        const title = (notifications[0].title || '').toLowerCase();
        const msg = (notifications[0].message || '').toLowerCase();
        const combined = `${title} ${msg}`;

        if ((combined.includes('leave') || combined.includes('chutti')) && (combined.includes('manzoor') || combined.includes('approve') || combined.includes('haan'))) {
          hindiVoiceMessage = 'Aapki leave manzoor ho gayi hai.';
        } else if ((combined.includes('leave') || combined.includes('chutti')) && (combined.includes('mana') || combined.includes('reject'))) {
          hindiVoiceMessage = 'Aapki leave ki request mana kar di gayi hai.';
        } else if (combined.includes('advance') && (combined.includes('manzoor') || combined.includes('approve') || combined.includes('release') || combined.includes('settle'))) {
          hindiVoiceMessage = 'Aapka advance manzoor ho gaya hai.';
        } else if (combined.includes('advance') && (combined.includes('mana') || combined.includes('reject'))) {
          hindiVoiceMessage = 'Aapka advance mana ho gaya hai.';
        } else if (combined.includes('store') || combined.includes('samaan')) {
          hindiVoiceMessage = 'Store se aapke samaan ki nayi update aayi hai.';
        } else {
          hindiVoiceMessage = notifications[0].title || 'Office se naya message aaya hai.';
        }
      }

      // Tun bajao aur bolkar sunao
      playVoiceNotification(hindiVoiceMessage);

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const latest = notifications[0];
        const notifTitle = hasNewGuarantor ? '🛡️ Guarantor Request' : (latest?.title || '🔔 SPARA Update');
        const notifBody = hasNewGuarantor ? 'Aapko colleague ne guarantor banaya hai.' : (latest?.message || hindiVoiceMessage);

        try {
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.ready.then((reg) => {
              reg.showNotification(notifTitle, {
                body: notifBody,
                icon: '/favicon.ico',
                badge: '/favicon.ico',
              });
            }).catch(() => {
              try { new Notification(notifTitle, { body: notifBody }); } catch {}
            });
          } else {
            new Notification(notifTitle, { body: notifBody });
          }
        } catch {}
      }
    }

    prevNotifCount.current = notifications.length;
    prevGuarantorCount.current = guarantorRequests.length;
  }, [notifications.length, guarantorRequests.length, notifications, guarantorRequests]);

  // Leave form
  const [leaveType, setLeaveType] = useState<'full_day' | 'half_day' | 'short_leave'>('full_day');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [reasonCategory, setReasonCategory] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [attachment, setAttachment] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState('');

  const computedDays = () => {
    if (leaveType === 'half_day') return 0.5;
    if (leaveType === 'short_leave') return 0.5;
    if (!startDate) return 1;
    const s = new Date(startDate);
    const e = new Date(endDate || startDate);
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 1;
  };

  const isMarriage =
    reasonCategory.includes('Marriage') ||
    reasonCategory.includes('Shaadi') ||
    reasonCategory.includes('शादी');
  const isSick =
    (reasonCategory.includes('Sick') ||
      reasonCategory.includes('Doctor') ||
      reasonCategory.includes('Tabiyat') ||
      reasonCategory.includes('बीमारी') ||
      reasonCategory.includes('डॉक्टर')) &&
    computedDays() > 2;
  const isAttachmentRequired = isMarriage || isSick;

  // Advance form
  const [advAmount, setAdvAmount] = useState('');
  const [advReason, setAdvReason] = useState('');
  const [advInstallments, setAdvInstallments] = useState<1 | 2 | 3>(3);
  const [selectedGuarantors, setSelectedGuarantors] = useState<string[]>([]);
  const [guarantorSearch, setGuarantorSearch] = useState('');

  // Store form
  const [storeCat, setStoreCat] = useState<'uniform' | 'stationery' | 'laptop_repair' | 'tools_other'>('uniform');
  const [storeTitle, setStoreTitle] = useState('');
  const [storeDesc, setStoreDesc] = useState('');

  
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const filteredGuarantors = allEmployees.filter(
    (e) =>
      e.id !== currentUser.id &&
      (e.full_name.toLowerCase().includes(guarantorSearch.toLowerCase()) ||
        e.emp_code.toLowerCase().includes(guarantorSearch.toLowerCase()) ||
        e.department.toLowerCase().includes(guarantorSearch.toLowerCase()))
  );

  const toggleGuarantor = (id: string) => {
    if (selectedGuarantors.includes(id)) {
      setSelectedGuarantors(selectedGuarantors.filter((g) => g !== id));
    } else if (selectedGuarantors.length < 4) {
      setSelectedGuarantors([...selectedGuarantors, id]);
    }
  };

  const statusBadge = (status: string) => {
    const label = status.replaceAll('_', ' ').toUpperCase();
    if (['approved', 'approved_for_accounts', 'paid_settled', 'issued_completed'].includes(status)) {
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          {label}
        </span>
      );
    }
    if (['rejected', 'rejected_by_boss', 'rejected_by_mdo', 'guarantor_rejected'].includes(status)) {
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-rose-700">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          {label}
        </span>
      );
    }
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-amber-700">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
        {label}
      </span>
    );
  };

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-[#F4F6F9] text-slate-900 antialiased">
      {/* Slim Fixed App Header */}
      <header className="shrink-0 border-b border-zinc-800/80 bg-[#090D16] px-4 py-3 text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 font-mono text-xs font-bold text-slate-950 shadow-[0_0_15px_rgba(52,211,153,0.25)]">
              {currentUser.full_name?.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <p className="font-mono text-[10px] tracking-widest text-zinc-400 uppercase">
                  SPARA // {currentUser.emp_code}
                </p>
              </div>
              <h1 className="truncate text-sm font-semibold tracking-tight text-white">
                {currentUser.full_name}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
          <button
              type="button"
              onClick={() => {
                setLang(lang === 'hi' ? 'en' : 'hi');
                setReasonCategory('');
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-zinc-300 transition active:scale-95"
            >
              {lang === 'hi' ? 'EN' : 'हिं'}
            </button>

            <button
              onClick={async () => {
                setActiveTab('alerts');
                if (unreadCount > 0) await markNotificationsReadAction(currentUser.id);
              }}
              className="relative rounded-lg border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-300 transition active:scale-95"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 font-mono text-[9px] font-bold text-white ring-2 ring-[#090D16]">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-rose-400 transition hover:bg-rose-500/20 active:scale-95"
              title={t('लॉगआउट', 'Logout')}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="font-mono text-[10px] font-bold tracking-tight">{t('लॉगआउट', 'Exit')}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 flex-col space-y-3 overflow-y-auto overscroll-contain px-3.5 pt-0 pb-3">
        <div aria-hidden="true" />
        {activeTab !== 'home' && (
          <div className="sticky top-0 z-20 -mx-3.5 flex shrink-0 items-center justify-start border-b border-slate-200/70 bg-[#F4F6F9]/95 px-3.5 py-2 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition active:scale-95"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>{t('होम डेस्क', 'Desk')}</span>
            </button>
          </div>
        )}
        {installPrompt && (
          <div className="flex items-center justify-between rounded-2xl bg-emerald-600 p-3.5 text-white shadow-lg animate-pulse">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">SPARA Mobile App</p>
              <p className="text-[11px] text-emerald-100">Bina browser open kiye phone me install karein</p>
            </div>
            <button
              onClick={async () => {
                if (!installPrompt) return;
                installPrompt.prompt();
                const { outcome } = await installPrompt.userChoice;
                if (outcome === 'accepted') setInstallPrompt(null);
              }}
              className="rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-emerald-950 shadow active:scale-95"
            >
              📲 Install App
            </button>
          </div>
        )}

        {message && (
          <div className={`rounded-xl p-3 text-sm font-semibold ${message.type === 'ok' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
            {message.text}
          </div>
        )}

        {/* GUARANTOR PERMISSION BANNER */}
        {guarantorRequests.length > 0 && (
          <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 shadow-sm">
            <div className="mb-2 flex items-center gap-2 font-bold text-amber-900">
              <ShieldCheck className="h-5 w-5" /> Guarantor Permission Needed
            </div>
            {guarantorRequests.map((gr) => {
              const adv = Array.isArray(gr.advance) ? gr.advance[0] : gr.advance;
              const app = Array.isArray(adv?.applicant) ? adv.applicant[0] : adv?.applicant;
              return (
                <div key={gr.id} className="mt-2 rounded-xl bg-white p-3 shadow-sm">
                  <p className="text-sm text-slate-800">
                    <strong>{app?.full_name}</strong> wants ₹{adv?.amount} advance and asked you to be Guarantor.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      onClick={() => respondGuarantorAction(gr.advance_id, currentUser.id, true)}
                      className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white"
                    >
                      Accept
                    </button>
                    <button
                      onClick={() => respondGuarantorAction(gr.advance_id, currentUser.id, false)}
                      className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* HOME */}
        {activeTab === 'home' && (
          <>
            

            {/* Action Launchpad */}
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => setActiveTab('leave')}
                className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100 bg-sky-50 text-sky-600">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-xs font-bold text-slate-900 leading-snug">
                    {t('छुट्टी मांगें', 'Leave')}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {t('अनुमति', 'Time-off')}
                  </span>
                </div>
              </button>

              <button
                onClick={() => setActiveTab('advance')}
                className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-600">
                  <IndianRupee className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-xs font-bold text-slate-900 leading-snug">
                    {t('एडवांस पैसा', 'Advance')}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {t('EMI लोन', 'Payout')}
                  </span>
                </div>
              </button>

              <button
                onClick={() => setActiveTab('store')}
                className="flex flex-col items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl border border-purple-100 bg-purple-50 text-purple-600">
                  <Package className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-xs font-bold text-slate-900 leading-snug">
                    {t('सामान / वर्दी', 'Store')}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {t('सप्लाई / IT', 'Indent')}
                  </span>
                </div>
              </button>
            </div>

            {/* Activity Feed */}
            <div className="pt-1">
              <div className="sticky top-0 z-10 -mx-3.5 mb-2 flex items-center justify-between bg-[#F4F6F9]/95 px-3.5 py-2 backdrop-blur-md">
                <h3 className="font-mono text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  {t('मेरी अर्ज़ियाँ', 'Recent Activity')}
                </h3>
                <span className="font-mono text-[10px] text-slate-400">
                  {myLeaves.length + myAdvances.length + myStoreRequests.length} items
                </span>
              </div>

              <div className="space-y-2.5">
                {myLeaves.map((l) => {
                  const isOpen = !!expandedItems[`leave-${l.id}`];
                  return (
                    <div
                      key={l.id}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpand(`leave-${l.id}`)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            Leave · {formatLeaveDuration(l)}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
                            {l.end_date && l.end_date !== l.start_date
                              ? `${formatDate(l.start_date)} → ${formatDate(l.end_date)}`
                              : formatDate(l.start_date)}
                            {l.type === 'short_leave' && l.start_time ? ` (${l.start_time}–${l.end_time})` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex flex-col items-end">
                            {statusBadge(l.status)}
                            {l.status !== 'pending' && getApproverName(l) && (
                              <span className="mt-0.5 text-[10px] text-slate-500">
                                by <strong className="text-slate-700">{getApproverName(l)}</strong>
                              </span>
                            )}
                          </div>
                          <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${isOpen ? 'rotate-90 text-slate-700' : ''}`} />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs">
                          {l.status !== 'pending' && getApproverName(l) && (
                            <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                              {l.status === 'approved' ? t('मंज़ूर किया:', 'Approved by:') : t('अस्वीकार किया:', 'Rejected by:')}{' '}
                              <strong className="text-slate-900">{getApproverName(l)}</strong>
                            </p>
                          )}
                          {l.reason && (
                            <p className="text-slate-700 break-words">{l.reason}</p>
                          )}
{/* Clean Discussion Card Button (Neeche popup kholega) */}
{l.remarks && (() => {
                            const notes = parseRemarksThread(l.remarks);
                            const last = notes[notes.length - 1];
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyLeaveId(l.id);
                                  setReplyLeaveText('');
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/90 p-2.5 text-left transition hover:bg-amber-100 active:scale-[0.98]"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-amber-900">
                                      💬 Discussion ({notes.length})
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs font-semibold text-slate-800 truncate">
                                    {last?.sender}: &ldquo;{last?.text}&rdquo;
                                  </p>
                                </div>
                                <span className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-2xs">
                                  {t('जवाब दें', 'Reply')}
                                </span>
                              </button>
                            );
                          })()}

                          {!l.reason && !l.remarks && l.status === 'pending' && (
                            <p className="text-[11px] text-slate-400">No additional remarks.</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

{myAdvances.map((a) => (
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

{myStoreRequests.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{s.title}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-500 uppercase">
                        {s.category.replace('_', ' ')}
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

                {myLeaves.length === 0 && myAdvances.length === 0 && myStoreRequests.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center text-xs text-slate-400">
                    {t('अभी तक कोई अर्ज़ी नहीं भेजी गई है।', 'No requests submitted yet.')}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* DEDICATED APPROVALS DESK VIEW */}
        {activeTab === 'approvals' && (
          <div className="space-y-3">
            {/* Top Sub-Nav Switcher */}
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setTeamApprovalTab('pending')}
                className={`flex-1 rounded-lg py-2 text-center text-xs font-bold transition ${
                  teamApprovalTab === 'pending'
                    ? 'bg-[#090D16] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ⏳ {t('पेंडिंग', 'Pending')} ({pendingTeamRequests.length})
              </button>
              <button
                type="button"
                onClick={() => setTeamApprovalTab('reviewed')}
                className={`flex-1 rounded-lg py-2 text-center text-xs font-bold transition ${
                  teamApprovalTab === 'reviewed'
                    ? 'bg-[#090D16] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📋 {t('फैसले (History)', 'Decisions')} ({reviewedTeamRequests.length})
              </button>
            </div>

            {/* TAB 1: PENDING (APPROVE / REJECT WITH OPTIONAL NOTE) */}
            {teamApprovalTab === 'pending' && (
              <div className="space-y-2.5">
                {pendingTeamRequests.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                    {t('कोई पेंडिंग अर्ज़ी नहीं है।', 'No pending leave requests.')}
                  </div>
                ) : (
                  pendingTeamRequests.map((tl) => {
                    const app = Array.isArray(tl.applicant) ? tl.applicant[0] : tl.applicant;

                    return (
                      <div key={tl.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {app?.full_name}{' '}
                              <span className="font-mono text-[10px] text-slate-400">({app?.emp_code})</span>
                            </p>
                            <p className="font-mono text-[11px] text-slate-600 mt-0.5">
                              {formatLeaveDuration(tl)} · {formatDate(tl.start_date)}
                              {tl.end_date && tl.end_date !== tl.start_date ? ` → ${formatDate(tl.end_date)}` : ''}
                            </p>
                          </div>
                          <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-800">
                            PENDING
                          </span>
                        </div>

                        {tl.reason && (
                          <div className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
                            <strong className="text-slate-900">Reason:</strong> {tl.reason}
                          </div>
                        )}

                        {/* Boss ya Staff ka discussion card me hi live dikhega */}
                        {tl.remarks && (
                          <div className="space-y-1.5 rounded-xl border border-slate-200/90 bg-slate-50/80 p-2.5">
                            <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                              Discussion ({parseRemarksThread(tl.remarks).length})
                            </p>
                            {parseRemarksThread(tl.remarks).map((note, idx) => (
                              <div key={idx} className="rounded-lg bg-white p-2 text-xs border border-slate-200/60 shadow-2xs">
                                <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                                  <span>{note.sender}{note.role ? ` (${note.role})` : ''}</span>
                                  {note.at && (
                                    <span className="font-mono font-normal text-slate-400">
                                      {new Date(note.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-slate-800 break-words">{note.text}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* 3 CLEAN DASHBOARD-STYLE ACTION BUTTONS */}
                        <div className="grid grid-cols-3 gap-2 pt-1">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setActionCard({ id: tl.id, type: 'approve' });
                            }}
                            className="rounded-xl bg-emerald-600 py-2 text-center text-xs font-bold text-white shadow-2xs active:scale-95 disabled:opacity-50"
                          >
                            ✓ Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setActionCard({ id: tl.id, type: 'reject' });
                              setActionInputText('');
                            }}
                            className="rounded-xl bg-rose-600 py-2 text-center text-xs font-bold text-white shadow-2xs active:scale-95 disabled:opacity-50"
                          >
                            ✕ Reject
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setActionCard({ id: tl.id, type: 'note' });
                              setActionInputText('');
                            }}
                            className="rounded-xl border border-slate-200 bg-slate-50 py-2 text-center text-xs font-bold text-slate-700 shadow-2xs active:scale-95 hover:bg-slate-100"
                          >
                            💬 Note
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 2: DECISIONS & UNDO (REVERTS TO PENDING) */}
            {teamApprovalTab === 'reviewed' && (
              <div className="space-y-2.5">
                {reviewedTeamRequests.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                    {t('कोई पिछला फैसला दर्ज नहीं है।', 'No past decisions found.')}
                  </div>
                ) : (
                  reviewedTeamRequests.map((tl) => {
                    const app = Array.isArray(tl.applicant) ? tl.applicant[0] : tl.applicant;
                    const isApproved = tl.manager_status === 'approved';

                    return (
                      <div key={tl.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {app?.full_name}{' '}
                              <span className="font-mono text-[10px] text-slate-400">({app?.emp_code})</span>
                            </p>
                            <p className="font-mono text-[10px] text-slate-500 mt-0.5">
                              {formatDate(tl.start_date)} · {formatLeaveDuration(tl)}
                            </p>
                          </div>
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[9px] font-bold ${
                              isApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isApproved ? '✓ APPROVED' : '✕ DECLINED'}
                          </span>
                        </div>

                        {tl.remarks && (
                          <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                            💬 {tl.remarks}
                          </p>
                        )}

                        {/* FLOW: MODERN IN-APP CONFIRMATION (NO BROWSER POPUP) */}
                        <div className="border-t border-slate-100 pt-2">
                          {confirmingUndoId === tl.id ? (
                            <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-2.5 space-y-2">
                              <p className="text-xs font-bold text-amber-950">
                                ⚠️ {t('क्या आप वाकई फैसला वापस (Undo) लेना चाहते हैं?', 'Are you sure you want to undo this decision?')}
                              </p>
                              <p className="text-[11px] text-amber-800 leading-tight">
                                {t('यह अर्ज़ी दोबारा Pending में आ जाएगी।', 'This request will become pending again.')}
                              </p>
                              <div className="flex gap-2 pt-1">
                              <button
                                  type="button"
                                  onClick={() => {
                                    const targetId = tl.id;
                                    setConfirmingUndoId(null);

                                    // ⚡ Instant optimistic revert to Pending
                                    setLocalTeamRequests((prev) =>
                                      prev.map((item) =>
                                        item.id === targetId
                                          ? { ...item, manager_status: 'pending', status: 'pending', reviewed_by: null }
                                          : item
                                      )
                                    );
                                    setTeamApprovalTab('pending');
                                    setMessage({
                                      type: 'ok',
                                      text: t(
                                        'फैसला वापस ले लिया गया! अर्ज़ी दोबारा Pending में आ गई है।',
                                        'Decision reverted! Leave is back in Pending.'
                                      ),
                                    });

                                    // 🌐 Background sync
                                    undoManagerLeaveReviewAction(targetId, currentUser.id).then((res) => {
                                      if (res?.error) {
                                        setLocalTeamRequests(teamLeaveRequests);
                                        setMessage({ type: 'err', text: res.error });
                                      } else {
                                        router.refresh();
                                      }
                                    });
                                  }}
                                  className="flex-1 rounded-lg bg-amber-600 py-1.5 text-center text-xs font-bold text-white shadow-2xs active:scale-95"
                                >
                                  {t('हाँ, Undo करें', 'Yes, Undo')}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmingUndoId(null)}
                                  className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-center text-xs font-semibold text-slate-700 shadow-2xs active:scale-95"
                                >
                                  {t('रद्द करें', 'Cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => setConfirmingUndoId(tl.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-2xs transition active:scale-95"
                              >
                                ↩ {t('Undo (वापस Pending में भेजें)', 'Undo to Pending')}
                              </button>

                              <span className="font-mono text-[9px] text-slate-400">
                                {tl.manager_reviewed_at ? formatDate(tl.manager_reviewed_at) : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* ALERTS TAB */}
        {activeTab === 'alerts' && (
          <div className="space-y-2.5">
            <div className="sticky top-0 z-10 -mx-3.5 flex items-center justify-between bg-[#F4F6F9]/95 px-3.5 py-2 backdrop-blur-md">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">Audit & Updates Feed</h2>
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                {notifications.length} events
              </span>
            </div>
            {notifications.map((n) => {
              const isGreen = n.title?.includes('🟢') || n.title?.includes('Sanctioned') || n.title?.includes('Disbursed');
              const isRed = n.title?.includes('🔴') || n.title?.includes('Rejected');
              return (
                <div
                  key={n.id}
                  className={`relative rounded-2xl border bg-white p-3.5 shadow-xs transition ${
                    !n.is_read ? 'border-l-4 border-l-blue-600' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-xs font-black tracking-wide ${isGreen ? 'text-emerald-700' : isRed ? 'text-rose-700' : 'text-slate-900'}`}>
                      {n.title}
                    </p>
                    <span className="text-[10px] font-mono font-semibold text-slate-400">
                      {n.created_at ? new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed font-medium">{n.message}</p>
                </div>
              );
            })}
            {notifications.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-400">
                No system alerts or log entries recorded.
              </div>
            )}
          </div>
        )}

        {/* LEAVE FORM */}
        {activeTab === 'leave' && (
          <div className="flex flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="space-y-3">
              <div className="border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold tracking-tight text-slate-900">
                  {t('छुट्टी की अर्जी', 'Apply for Leave')}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {t('तारीख और वजह चुनें', 'Select leave type, dates and reason')}
                </p>
              </div>

              {/* Leave Type Segmented Control */}
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5">
                {[
                  { key: 'full_day', label: t('पूरा दिन', 'Full Day') },
                  { key: 'half_day', label: t('आधा दिन', 'Half Day') },
                  { key: 'short_leave', label: t('कम समय', 'Short') },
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
                        {t('शुरू तारीख', 'From Date')}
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
                        {t('आखिरी तारीख', 'To Date')}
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
                      <span>{t('कुल अवधि', 'Duration')}</span>
                      <span className="font-mono font-bold">{computedDays()} {t('दिन', 'day(s)')}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                    <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                      {t('तारीख', 'Date')}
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
                          {t('कब से', 'From Time')}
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
                          {t('कब तक', 'To Time')}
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
                  {t('छुट्टी की वजह', 'Reason for Leave')}
                </label>
                <select
                  value={reasonCategory}
                  onChange={(e) => {
                    setReasonCategory(e.target.value);
                    setAttachment(null);
                    setAttachmentName('');
                  }}
                  className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-0"
                >
                  <option value="" disabled>
                    {t('-- वजह चुनें --', '-- Select Reason --')}
                  </option>
                  <option value={t('बीमारी', 'Sick')}>{t('🤒 बीमारी', '🤒 Sick')}</option>
                  <option value={t('शादी', 'Marriage')}>{t('💍 शादी', '💍 Marriage')}</option>
                  <option value={t('घरेलू काम', 'Personal Work')}>{t('🏠 घरेलू काम', '🏠 Personal Work')}</option>
                  <option value={t('गांव जाना', 'Native Visit')}>{t('🚆 गांव जाना', '🚆 Native Visit')}</option>
                  <option value={t('डॉक्टर', 'Doctor')}>{t('🩺 डॉक्टर', '🩺 Doctor')}</option>
                  <option value="Other">{t('📝 अन्य', '📝 Other')}</option>
                </select>
              </div>

              {/* Mandatory Document Box */}
              {isAttachmentRequired && (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3 text-xs">
                  <p className="font-semibold text-amber-900">
                    {isMarriage
                      ? t('⚠️ शादी का कार्ड लगाएं (फोटो खींचें या अपलोड करें)', '⚠️ Attach Wedding Card (Take photo or upload)')
                      : t('⚠️ डॉक्टर की पर्ची लगाएं (फोटो खींचें या अपलोड करें)', '⚠️ Attach Doctor Slip (Take photo or upload)')}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {/* Option 1: Live Camera Click */}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition active:scale-95">
                      📸 {t('कैमरा से फोटो खींचें', 'Take Photo')}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setAttachmentName(file.name || 'camera_photo.jpg');
                            const reader = new FileReader();
                            reader.onload = (uploadEvent) => {
                              setAttachment(uploadEvent.target?.result as string);
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>

                    {/* Option 2: Gallery / PDF Upload */}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition active:scale-95">
                      📁 {t('गैलरी / फाइल', 'Choose File')}
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setAttachmentName(file.name);
                            const reader = new FileReader();
                            reader.onload = (uploadEvent) => {
                              setAttachment(uploadEvent.target?.result as string);
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>

                    {attachmentName && (
                      <span className="max-w-[150px] truncate text-[11px] font-semibold text-emerald-700">
                        ✓ {attachmentName}
                      </span>
                    )}
                  </div>
                  {!attachment && (
                    <p className="mt-1.5 text-[10px] font-medium text-rose-600">
                      * {t('डॉक्यूमेंट लगाना जरूरी है', 'Document is required')}
                    </p>
                  )}
                </div>
              )}

              {/* Extra Details */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('अन्य विवरण (वैकल्पिक)', 'Remarks (Optional)')}
                </label>
                <textarea
                  rows={2}
                  placeholder={t('कोई खास बात लिखनी हो तो लिखें...', 'Any additional remarks...')}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  className="mt-0.5 block w-full resize-none border-0 bg-transparent p-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                />
              </div>
            </div>

            {/* Pinned Submit Button */}
            <button
              disabled={busy || !startDate || !reasonCategory || (isAttachmentRequired && !attachment)}
              onClick={async () => {
                setBusy(true);
                const finalEndDate = leaveType === 'full_day' ? (endDate || startDate) : startDate;
                const daysCount = computedDays();
                const trimmedCustom = customReason.trim();
                const fullReason =
                  reasonCategory === 'Other'
                    ? trimmedCustom || t('अन्य', 'Other')
                    : trimmedCustom
                    ? `${reasonCategory}: ${trimmedCustom}`
                    : reasonCategory;

                const res = await applyLeaveAction({
                  userId: currentUser.id,
                  type: leaveType,
                  startDate,
                  endDate: finalEndDate,
                  daysCount,
                  reason: fullReason,
                  attachmentUrl: attachment || undefined,
                  startTime: leaveType === 'short_leave' ? startTime : undefined,
                  endTime: leaveType === 'short_leave' ? endTime : undefined,
                });
                setBusy(false);
                if (res.error) setMessage({ type: 'err', text: res.error });
                else {
                  setMessage({ type: 'ok', text: t(`छुट्टी की अर्जी (${daysCount} दिन) भेज दी गई!`, `Leave request for ${daysCount} day(s) submitted!`) });
                  setStartDate(''); setEndDate(''); setCustomReason(''); setAttachment(null); setAttachmentName('');
                  setActiveTab('home');
                }
              }}
              className="mt-4 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {busy ? t('भेजा जा रहा है...', 'Submitting...') : t('छुट्टी की अर्जी भेजें', 'Submit Leave Request')}
            </button>
          </div>
        )}

        {/* ADVANCE FORM */}
        {activeTab === 'advance' && (
          <div className="flex flex-1 min-h-0 flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="shrink-0 border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                {t('एडवांस पैसा', 'Salary Advance')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t('रकम, किस्त और 4 गारंटर चुनें', 'Amount, EMI & 4 guarantors')}
              </p>
            </div>

            <div className="mt-3 flex flex-1 min-h-0 flex-col space-y-2.5">
              <div className="grid shrink-0 grid-cols-5 gap-2">
                <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                  <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                    {t('रुपये (₹)', 'Amount (₹)')}
                  </label>
                  <input
                    type="number"
                    placeholder="5000"
                    value={advAmount}
                    onChange={(e) => setAdvAmount(e.target.value)}
                    className="mt-0.5 block w-full border-0 bg-transparent p-0 font-mono text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                  />
                </div>

                <div className="col-span-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                  <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                    {t('वजह', 'Reason')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('कारण लिखें...', 'Reason...')}
                    value={advReason}
                    onChange={(e) => setAdvReason(e.target.value)}
                    className="mt-0.5 block w-full border-0 bg-transparent p-0 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                  />
                </div>
              </div>

              <div className="shrink-0">
                <label className="font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('किस्त (महीने)', 'Repayment EMI')}
                </label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {([1, 2, 3] as const).map((months) => (
                    <button
                      key={months}
                      type="button"
                      onClick={() => setAdvInstallments(months)}
                      className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                        advInstallments === months
                          ? 'border-[#090D16] bg-[#090D16] text-white shadow-2xs'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {months} {t(months === 1 ? 'महीना' : 'महीने', months === 1 ? 'Month' : 'Months')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-1 min-h-0 flex-col space-y-2">
                <div className="flex shrink-0 items-center justify-between">
                  <p className="font-mono text-[9px] font-semibold tracking-wider text-slate-500 uppercase">
                    {t('4 गारंटर चुनें', 'Select 4 Guarantors')}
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

                <div className="flex-1 min-h-[110px] space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredGuarantors.map((emp) => {
                    const picked = selectedGuarantors.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        disabled={emp.isLocked}
                        onClick={() => toggleGuarantor(emp.id)}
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
              disabled={busy || selectedGuarantors.length !== 4}
              onClick={async () => {
                setBusy(true);
                const res = await applyAdvanceAction({
                  userId: currentUser.id,
                  amount: Number(advAmount),
                  reason: advReason,
                  installments: advInstallments,
                  guarantorIds: selectedGuarantors,
                });
                setBusy(false);
                if (res.error) setMessage({ type: 'err', text: res.error });
                else {
                  setMessage({ type: 'ok', text: `Sent to 4 guarantors for approval! (${advInstallments} EMI Selected)` });
                  setAdvAmount(''); setAdvReason(''); setAdvInstallments(3); setSelectedGuarantors([]);
                  setActiveTab('home');
                }
              }}
              className="mt-3 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {busy ? t('भेजा जा रहा है...', 'Sending...') : t('एडवांस की अर्जी भेजें', 'Submit Advance Request')}
            </button>
          </div>
        )}

        {/* REQUEST FORM */}
        {activeTab === 'store' && (
          <div className="flex flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="space-y-3">
              <div className="border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold tracking-tight text-slate-900">
                  {t('सामान / रिपेयर रिक्वेस्ट', 'Store & IT Indent')}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {t('वर्दी, स्टेशनरी या रिपेयर की जानकारी भरें', 'Request uniforms, supplies or hardware repair')}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('कैटेगरी', 'Category')}
                </label>
                <select
                  value={storeCat}
                  onChange={(e) => setStoreCat(e.target.value as any)}
                  className="mt-0.5 block min-h-[22px] w-full border-0 bg-transparent p-0 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-0"
                >
                  <option value="uniform">{t('वर्दी (Uniform)', 'Uniform')}</option>
                  <option value="stationery">{t('स्टेशनरी / कॉपी-पेन', 'Stationery')}</option>
                  <option value="laptop_repair">{t('कंप्यूटर / रिपेयर', 'IT / Repair')}</option>
                  <option value="tools_other">{t('अन्य सामान', 'Other')}</option>
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('सामान का नाम', 'Item / Work Title')}
                </label>
                <input
                  type="text"
                  placeholder={t('जैसे: वर्दी L साइज, रजिस्टर...', 'e.g. Uniform Size L, Register...')}
                  value={storeTitle}
                  onChange={(e) => setStoreTitle(e.target.value)}
                  className="mt-0.5 block w-full border-0 bg-transparent p-0 text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition focus-within:border-slate-900 focus-within:bg-white">
                <label className="block font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('विवरण', 'Details')}
                </label>
                <textarea
                  rows={4}
                  placeholder={t('पूरी बात लिखें...', 'Quantity, asset ID or remarks...')}
                  value={storeDesc}
                  onChange={(e) => setStoreDesc(e.target.value)}
                  className="mt-0.5 block w-full resize-none border-0 bg-transparent p-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                />
              </div>
            </div>

            <button
              disabled={busy || !storeTitle.trim()}
              onClick={async () => {
                setBusy(true);
                const res = await createStoreRequestAction({
                  userId: currentUser.id,
                  category: storeCat,
                  title: storeTitle,
                  description: storeDesc,
                });
                setBusy(false);
                if (res.error) setMessage({ type: 'err', text: res.error });
                else {
                  setMessage({ type: 'ok', text: 'Request sent to HR/MDO!' });
                  setStoreTitle(''); setStoreDesc('');
                  setActiveTab('home');
                }
              }}
              className="mt-4 w-full shrink-0 rounded-xl bg-[#090D16] py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {busy ? t('भेजा जा रहा है...', 'Sending...') : t('रिक्वेस्ट भेजें', 'Submit Requirement')}
            </button>
          </div>
        )}
      </div>

      {/* Pinned Bottom Navigation Dock (Always 100% Visible) */}
      <nav className="shrink-0 border-t border-slate-200/80 bg-white/95 px-1.5 py-1.5 backdrop-blur-xl">
        <div className={`grid ${teamLeaveRequests.length > 0 ? 'grid-cols-6' : 'grid-cols-5'} gap-0.5`}>
          {[
            { id: 'home', icon: Home, label: t('होम', 'Home') },
            ...(teamLeaveRequests.length > 0
              ? [
                  {
                    id: 'approvals',
                    icon: UserCheck,
                    label: t('टीम', 'Team'),
                    badge: pendingTeamRequests.length > 0 ? pendingTeamRequests.length : undefined,
                  },
                ]
              : []),
            { id: 'leave', icon: Calendar, label: t('छुट्टी', 'Leave') },
            { id: 'advance', icon: IndianRupee, label: t('एडवांस', 'Advance') },
            { id: 'store', icon: Package, label: t('स्टोर', 'Store') },
            { id: 'alerts', icon: Bell, label: t('अलर्ट', 'Alerts'), badge: unreadCount },
          ].map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={async () => {
                  setActiveTab(nav.id as any);
                  if (nav.id === 'alerts' && unreadCount > 0) {
                    await markNotificationsReadAction(currentUser.id);
                  }
                }}
                className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 transition active:scale-95 ${
                  active ? 'bg-[#090D16] text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="mt-0.5 text-[9px] font-semibold tracking-tight">{nav.label}</span>
                {nav.badge ? (
                  <span className="absolute right-1 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[8px] font-bold text-white">
                    {nav.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        </nav>

      {/* ON-SCREEN LOGOUT CONFIRMATION MODAL */}
      {showLogoutConfirm && (
        <div 
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div 
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 bg-white p-5 shadow-2xl animate-in slide-in-from-bottom duration-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Pull Bar */}
            <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300 sm:hidden" />

            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                <LogOut className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {t('लॉगआउट करना चाहते हैं?', 'Are you sure you want to log out?')}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 truncate">
                  {currentUser.full_name} ({currentUser.emp_code})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {t(
                'लॉगआउट करने के बाद दोबारा लॉगिन करने के लिए आपको अपना फोन नंबर / कोड दर्ज करना होगा।',
                'You will need to sign in again to view your leaves, advance requests and alerts.'
              )}
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-100 py-3 text-xs font-bold text-slate-700 active:scale-95 transition"
              >
                {t('रद्द करें', 'Cancel')}
              </button>

              <button
                type="button"
                onClick={() => logoutAction()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-3 text-xs font-bold text-white shadow-2xs active:scale-95 hover:bg-rose-700 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t('हाँ, लॉगआउट करें', 'Log Out')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HIGH-END MOBILE BOTTOM SHEET ACTION DRAWER */}
{actionCard && (() => {
  const activeLeave = (teamLeaveRequests || []).find((tl) => tl.id === actionCard.id);
  const activeApplicant = Array.isArray(activeLeave?.applicant) ? activeLeave?.applicant[0] : activeLeave?.applicant;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity duration-200"
      onClick={() => {
        setActionCard(null);
        setActionInputText('');
      }}
    >
      <div 
        className="w-full max-w-md rounded-t-3xl border-t border-slate-200 bg-white p-5 shadow-2xl transition-all duration-300 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Swipe Pill / Drag Indicator */}
        <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" />

{/* Sheet Header */}
<div>
                <div className="flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                    actionCard.type === 'approve'
                      ? 'bg-emerald-100 text-emerald-800'
                      : actionCard.type === 'reject'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-800'
                  }`}>
                    {actionCard.type === 'approve'
                      ? '✓ APPROVE LEAVE'
                      : actionCard.type === 'reject'
                      ? '✕ REJECT LEAVE'
                      : '💬 SEND NOTE / QUERY'}
                  </span>
                  {activeLeave && (
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {formatLeaveDuration(activeLeave)}
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  {activeApplicant?.full_name}{' '}
                  <span className="font-mono text-xs font-normal text-slate-500">
                    ({activeApplicant?.emp_code})
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {actionCard.type === 'approve'
                    ? t('क्या आप वाकई यह छुट्टी मंज़ूर करके MDO को भेजना चाहते हैं?', 'Are you sure you want to approve and forward this request?')
                    : actionCard.type === 'reject'
                    ? t('रिजेक्ट करने की वजह दर्ज करें (कर्मचारी को सूचित किया जाएगा)', 'Provide a reason for rejection (staff will be notified)')
                    : t('कर्मचारी को कोई सवाल या संदेश भेजें', 'Send a direct message or query to staff')}
                </p>
              </div>

              {/* Approve Summary Box or Input Box */}
              {actionCard.type === 'approve' ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-1.5">
                  <p className="font-bold">
                    📅 {formatDate(activeLeave.start_date)}
                    {activeLeave.end_date && activeLeave.end_date !== activeLeave.start_date ? ` → ${formatDate(activeLeave.end_date)}` : ''}
                    {' · '}{formatLeaveDuration(activeLeave)}
                  </p>
                  {activeLeave.reason && (
                    <p className="text-[11px] text-emerald-900 leading-snug">
                      <strong className="text-emerald-950">Reason:</strong> {activeLeave.reason}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Pura previous thread Kiran Bhatt ko drawer me saaf dikhega */}
                  {actionCard.type === 'note' && activeLeave.remarks && (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 [scrollbar-width:thin]">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Previous Discussion ({parseRemarksThread(activeLeave.remarks).length})
                      </p>
                      {parseRemarksThread(activeLeave.remarks).map((m, i) => (
                        <div key={i} className="rounded-lg bg-white p-2 text-xs border border-slate-200 shadow-2xs">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                            <span>{m.sender}{m.role ? ` (${m.role})` : ''}</span>
                            {m.at && (
                              <span className="font-mono font-normal text-slate-400">
                                {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-slate-800 break-words">{m.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    autoFocus
                    rows={3}
                    placeholder={
                      actionCard.type === 'reject'
                        ? t('रिजेक्ट करने की वजह लिखें...', 'Enter reason for rejection...')
                        : t('Sir ye Lovelesh ki hi engagement hai...', 'Write note or reply...')
                    }
                    value={actionInputText}
                    onChange={(e) => setActionInputText(e.target.value)}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-900 focus:bg-white"
                  />
                </div>
              )}

              {/* Bottom Actions */}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setActionCard(null);
                    setActionInputText('');
                  }}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-100 py-3 text-xs font-bold text-slate-700 active:scale-95"
                >
                  {t('रद्द करें', 'Cancel')}
                </button>

                <button
                  type="button"
                  disabled={actionCard.type === 'reject' && !actionInputText.trim()}
                  onClick={() => {
                    if (!activeLeave) return;
                    const targetId = activeLeave.id;
                    const applicantName = activeApplicant?.full_name || 'Staff';
                    const actionType = actionCard.type;
                    const noteText = actionInputText.trim();

                    // ⚡ 1. INSTANT CLOSE & OPTIMISTIC UPDATE (0ms DELAY)
                    setActionCard(null);
                    setActionInputText('');

                    if (actionType === 'approve') {
                      setLocalTeamRequests((prev) =>
                        prev.map((item) =>
                          item.id === targetId
                            ? { ...item, manager_status: 'approved', manager_reviewed_at: new Date().toISOString() }
                            : item
                        )
                      );
                      setMessage({ type: 'ok', text: `Forwarded ${applicantName}'s leave to MDO!` });

                      // 🌐 Background sync
                      managerReviewLeaveAction(targetId, currentUser.id, true).then((res) => {
                        if (res?.error) {
                          setLocalTeamRequests(teamLeaveRequests);
                          setMessage({ type: 'err', text: res.error });
                        } else {
                          router.refresh();
                        }
                      });
                    } else if (actionType === 'reject') {
                      setLocalTeamRequests((prev) =>
                        prev.map((item) =>
                          item.id === targetId
                            ? { ...item, manager_status: 'rejected', status: 'rejected', remarks: noteText, manager_reviewed_at: new Date().toISOString() }
                            : item
                        )
                      );
                      setMessage({ type: 'ok', text: `Leave rejected with note!` });

                      // 🌐 Background sync
                      managerReviewLeaveAction(targetId, currentUser.id, false, noteText).then((res) => {
                        if (res?.error) {
                          setLocalTeamRequests(teamLeaveRequests);
                          setMessage({ type: 'err', text: res.error });
                        } else {
                          router.refresh();
                        }
                      });
                    } else {
                      setMessage({ type: 'ok', text: `Message sent to ${applicantName}!` });

                      // 🌐 Background sync
                      sendLeaveRemarkAction(targetId, currentUser.id, noteText).then((res) => {
                        if (res?.error) {
                          setMessage({ type: 'err', text: res.error });
                        } else {
                          router.refresh();
                        }
                      });
                    }
                  }}
                  className={`flex-1 rounded-xl py-3 text-xs font-bold text-white shadow-2xs active:scale-95 disabled:opacity-50 ${
                    actionCard.type === 'approve'
                      ? 'bg-emerald-600'
                      : actionCard.type === 'reject'
                      ? 'bg-rose-600'
                      : 'bg-[#090D16]'
                  }`}
                >
                  {busy
                    ? t('कृपया प्रतीक्षा करें...', 'Processing...')
                    : actionCard.type === 'approve'
                    ? t('हाँ, मंज़ूर करें', 'Yes, Approve')
                    : actionCard.type === 'reject'
                    ? t('Confirm Reject', 'Confirm Reject')
                    : t('Send Message', 'Send Message')}
                </button>
              </div>
              </div>
    </div>
  );
})()}

      {/* 💬 BOTTOM SHEET POPUP: LEAVE DISCUSSION & REPLY */}
      {replyLeaveId && (() => {
        const activeReplyLeave = myLeaves.find((l) => l.id === replyLeaveId);
        const notes = parseRemarksThread(activeReplyLeave?.remarks);

        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity duration-200 animate-in fade-in"
            onClick={() => {
              setReplyLeaveId(null);
              setReplyLeaveText('');
            }}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-md flex-col rounded-t-3xl border-t border-slate-200 bg-white p-5 shadow-2xl transition-all duration-300 space-y-3.5 animate-in slide-in-from-bottom duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag Pill */}
              <div className="mx-auto h-1.5 w-12 shrink-0 rounded-full bg-slate-300" />

              {/* Popup Header */}
              <div className="flex shrink-0 items-start justify-between border-b border-slate-100 pb-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                    💬 LEAVE DISCUSSION ({notes.length})
                  </span>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">
                    Leave · {activeReplyLeave ? formatLeaveDuration(activeReplyLeave) : ''}
                  </h3>
                  <p className="font-mono text-[10px] text-slate-500">
                    {formatDate(activeReplyLeave?.start_date)}
                    {activeReplyLeave?.end_date && activeReplyLeave.end_date !== activeReplyLeave.start_date
                      ? ` → ${formatDate(activeReplyLeave.end_date)}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyLeaveId(null);
                    setReplyLeaveText('');
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  ✕
                </button>
              </div>

              {/* Scrollable Discussion Thread */}
              <div className="flex-1 space-y-2 overflow-y-auto pr-0.5 max-h-56 [scrollbar-width:thin]">
                {notes.map((note, idx) => {
                  const isMe = note.sender === currentUser.full_name || note.sender_id === currentUser.id;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl p-2.5 text-xs shadow-2xs ${
                        isMe
                          ? 'ml-6 border border-emerald-200/80 bg-emerald-50 text-emerald-950'
                          : 'mr-6 border border-amber-200/80 bg-amber-50 text-amber-950'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 mb-1">
                        <span>{isMe ? t('आप (You)', 'You') : `💬 ${note.sender}${note.role ? ` (${note.role})` : ''}`}</span>
                        {note.at && (
                          <span className="font-mono font-normal text-slate-400">
                            {new Date(note.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>
                      <p className="font-medium break-words leading-relaxed">{note.text}</p>
                    </div>
                  );
                })}
              </div>

              {/* Input Area */}
              <div className="shrink-0 space-y-2.5 border-t border-slate-100 pt-2">
                <textarea
                  rows={2}
                  autoFocus
                  value={replyLeaveText}
                  onChange={(e) => setReplyLeaveText(e.target.value)}
                  placeholder={t('यहाँ अपना जवाब या वजह लिखें...', 'Type your reply or explanation here...')}
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-900 focus:bg-white"
                />

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setReplyLeaveId(null);
                      setReplyLeaveText('');
                    }}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-100 py-3 text-xs font-bold text-slate-700 active:scale-95"
                  >
                    {t('रद्द करें', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !replyLeaveText.trim()}
                    onClick={async () => {
                      if (!activeReplyLeave) return;
                      setBusy(true);
                      const res = await sendLeaveRemarkAction(activeReplyLeave.id, currentUser.id, replyLeaveText);
                      setBusy(false);
                      if (res?.error) {
                        setMessage({ type: 'err', text: res.error });
                      } else {
                        setMessage({ type: 'ok', text: t('जवाब भेज दिया गया!', 'Reply sent!') });
                        setReplyLeaveId(null);
                        setReplyLeaveText('');
                        router.refresh();
                      }
                    }}
                    className="flex-1 rounded-xl bg-[#090D16] py-3 text-xs font-bold text-white shadow-2xs hover:bg-slate-800 active:scale-95 disabled:opacity-50"
                  >
                    {busy ? t('भेज रहे हैं...', 'Sending...') : t('जवाब भेजें', 'Send Reply')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
</div>
);
}