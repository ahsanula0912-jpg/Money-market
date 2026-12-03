import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Gift,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Minus,
  Play,
  Plus,
  Save,
  Search,
  Send,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';

// ============================================================================
// ADMIN CONFIGURATION — Default PIN (also editable inside Admin Panel)
// ============================================================================
const DEFAULT_ADMIN_PIN = '2026';
const ADMIN_PIN_STORAGE_KEY = 'mm_admin_pin';
const LOCAL_STATE_STORAGE_KEY = 'mm_app_state_v1';
const BOT_USERNAME = 'MoneyMarketTask_bot';
const AD_COUNTDOWN_SECONDS = 15;
const BDT_PER_USDT = 120;

// ============================================================================
// TYPES & SUPABASE CLIENT
// ============================================================================
type TabKey = 'ads' | 'tasks' | 'refer' | 'withdraw';
type AdminTabKey = 'tasks' | 'settings' | 'withdraws' | 'users';
type TaskFilter = 'all' | 'channel' | 'group' | 'verified';
type AdminWithdrawFilter = 'all' | 'প্রক্রিয়াধীন' | 'সম্পন্ন' | 'বাতিল';
type TaskCategory = 'channel' | 'group';
type WithdrawMethod = 'bkash' | 'nagad' | 'binance';
type WithdrawStatus = 'প্রক্রিয়াধীন' | 'সম্পন্ন' | 'বাতিল';

export interface DbTask {
  id: string;
  name: string;
  handle: string;
  category: TaskCategory;
  members: string;
  url: string;
  description: string;
  reward_bdt: number;
  created_at?: string;
}

export interface DbAppSettings {
  id?: number;
  daily_ad_limit: number;
  reward_per_ad_bdt: number;
  min_withdraw_bdt: number;
  referral_reward_bdt: number;
  referral_required_ads: number;
  referral_required_tasks: number;
  admin_pin?: string;
}

export interface DbUser {
  id: string;
  telegram_id: string;
  display_name: string;
  username: string;
  balance_bdt: number;
  ads_watched: number;
  tasks_completed: number;
  referred_by: string | null;
  referral_credited: boolean;
  is_banned: boolean;
  created_at?: string;
}

export interface DbWithdrawRequest {
  id: string;
  user_id: string;
  user_name: string;
  username: string;
  method: WithdrawMethod;
  account: string;
  amount_bdt: number;
  status: WithdrawStatus;
  created_at?: string;
}

interface TelegramWebAppUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready?: () => void;
        expand?: () => void;
        initDataUnsafe?: {
          start_param?: string;
          user?: TelegramWebAppUser;
        };
      };
    };
  }
}

interface EarningLogItem {
  id: string;
  title: string;
  source: 'বিজ্ঞাপন আয়' | 'চ্যানেল টাস্ক' | 'রেফারেল বোনাস';
  amountBdt: number;
  timestamp: string;
}

interface TelegramTask extends DbTask {
  visited: boolean;
  verified: boolean;
}

interface WithdrawalRecord extends DbWithdrawRequest {
  timestamp: string;
}

// Safe env read (works in both Vite browser and Node tsx tests)
const runtimeEnv =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const rawSupabaseUrl = runtimeEnv.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = runtimeEnv.VITE_SUPABASE_ANON_KEY?.trim() || '';

export function normalizeSupabaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl);

const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// ============================================================================
// PURE HELPERS (Exported for unit testing)
// ============================================================================
export function roundBdt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatBdt(bdt: number): string {
  return roundBdt(bdt).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function sanitizeExternalUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isReferralQualified(
  adsWatched: number,
  tasksCompleted: number,
  requiredAds: number = 20,
  requiredTasks: number = 10
): boolean {
  return adsWatched >= requiredAds && tasksCompleted >= requiredTasks;
}

export function calculateReferralProgress(
  adsWatched: number,
  tasksCompleted: number,
  requiredAds: number = 20,
  requiredTasks: number = 10
): {
  adsDone: number;
  tasksDone: number;
  adsRemaining: number;
  tasksRemaining: number;
  qualified: boolean;
} {
  const adsDone = Math.max(0, Math.floor(adsWatched));
  const tasksDone = Math.max(0, Math.floor(tasksCompleted));
  return {
    adsDone,
    tasksDone,
    adsRemaining: Math.max(0, requiredAds - adsDone),
    tasksRemaining: Math.max(0, requiredTasks - tasksDone),
    qualified: isReferralQualified(adsDone, tasksDone, requiredAds, requiredTasks),
  };
}

export function validatePinChange(
  storedPin: string,
  currentPin: string,
  newPin: string,
  confirmPin: string
): { valid: true; sanitizedPin: string } | { valid: false; error: string } {
  const trimmedCurrent = currentPin.trim();
  const trimmedNew = newPin.trim();
  const trimmedConfirm = confirmPin.trim();

  if (trimmedCurrent !== storedPin) {
    return { valid: false, error: 'বর্তমান পিন সঠিক নয়।' };
  }
  if (trimmedNew.length < 4) {
    return { valid: false, error: 'নতুন পিন কমপক্ষে ৪ অক্ষরের হতে হবে।' };
  }
  if (trimmedNew !== trimmedConfirm) {
    return { valid: false, error: 'নতুন পিন এবং নিশ্চিতকরণ পিন মেলেনি।' };
  }
  if (trimmedNew === storedPin) {
    return { valid: false, error: 'নতুন পিন অবশ্যই আগের পিনের চেয়ে আলাদা হতে হবে।' };
  }
  return { valid: true, sanitizedPin: trimmedNew };
}

// ============================================================================
// SUPABASE CRUD HELPERS
// ============================================================================
async function fetchTasksFromSupabase(): Promise<DbTask[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    ...row,
    reward_bdt: Number(row.reward_bdt ?? 0),
  })) as DbTask[];
}

async function createTaskInSupabase(
  payload: Omit<DbTask, 'id' | 'created_at'>
): Promise<DbTask> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('tasks')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return { ...data, reward_bdt: Number(data.reward_bdt ?? 0) } as DbTask;
}

async function updateTaskInSupabase(
  id: string,
  updates: Partial<Omit<DbTask, 'id' | 'created_at'>>
): Promise<DbTask> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('tasks')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return { ...data, reward_bdt: Number(data.reward_bdt ?? 0) } as DbTask;
}

async function deleteTaskInSupabase(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  if (error) throw error;
}

async function fetchSettingsFromSupabase(): Promise<DbAppSettings | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('app_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    daily_ad_limit: Number(data.daily_ad_limit ?? 20),
    reward_per_ad_bdt: Number(data.reward_per_ad_bdt ?? 0.2),
    min_withdraw_bdt: Number(data.min_withdraw_bdt ?? 200),
    referral_reward_bdt: Number(data.referral_reward_bdt ?? 3),
    referral_required_ads: Number(data.referral_required_ads ?? 20),
    referral_required_tasks: Number(data.referral_required_tasks ?? 10),
    admin_pin:
      typeof data.admin_pin === 'string' && data.admin_pin
        ? data.admin_pin
        : DEFAULT_ADMIN_PIN,
  };
}

async function saveSettingsInSupabase(
  settings: DbAppSettings
): Promise<DbAppSettings> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('app_settings')
    .upsert({
      id: 1,
      daily_ad_limit: settings.daily_ad_limit,
      reward_per_ad_bdt: settings.reward_per_ad_bdt,
      min_withdraw_bdt: settings.min_withdraw_bdt,
      referral_reward_bdt: settings.referral_reward_bdt,
      referral_required_ads: settings.referral_required_ads,
      referral_required_tasks: settings.referral_required_tasks,
      admin_pin: settings.admin_pin ?? DEFAULT_ADMIN_PIN,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return data as DbAppSettings;
}

async function fetchWithdrawRequestsFromSupabase(): Promise<DbWithdrawRequest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('withdraw_requests')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    ...row,
    amount_bdt: Number(row.amount_bdt ?? 0),
  })) as DbWithdrawRequest[];
}

async function createWithdrawRequestInSupabase(
  record: Omit<DbWithdrawRequest, 'created_at'>
): Promise<DbWithdrawRequest> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('withdraw_requests')
    .insert(record)
    .select()
    .single();
  if (error) throw error;
  return { ...data, amount_bdt: Number(data.amount_bdt ?? 0) } as DbWithdrawRequest;
}

async function updateWithdrawStatusInSupabase(
  id: string,
  status: WithdrawStatus
): Promise<DbWithdrawRequest> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('withdraw_requests')
    .update({ status })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return { ...data, amount_bdt: Number(data.amount_bdt ?? 0) } as DbWithdrawRequest;
}

async function fetchUsersFromSupabase(): Promise<DbUser[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    ...row,
    balance_bdt: Number(row.balance_bdt ?? 0),
    ads_watched: Number(row.ads_watched ?? 0),
    tasks_completed: Number(row.tasks_completed ?? 0),
    referred_by: row.referred_by ?? null,
    referral_credited: Boolean(row.referral_credited),
  })) as DbUser[];
}

async function upsertUserInSupabase(
  user: Omit<DbUser, 'created_at'>
): Promise<DbUser> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('users')
    .upsert(user, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return { ...data, balance_bdt: Number(data.balance_bdt ?? 0) } as DbUser;
}

async function updateUserInSupabase(
  id: string,
  updates: Partial<Omit<DbUser, 'id' | 'created_at'>>
): Promise<DbUser> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return { ...data, balance_bdt: Number(data.balance_bdt ?? 0) } as DbUser;
}

// ============================================================================
// CONSTANTS & FORMATTERS
// ============================================================================
const DEFAULT_SETTINGS: DbAppSettings = {
  daily_ad_limit: 20,
  reward_per_ad_bdt: 0.2,
  min_withdraw_bdt: 200,
  referral_reward_bdt: 3,
  referral_required_ads: 20,
  referral_required_tasks: 10,
  admin_pin: DEFAULT_ADMIN_PIN,
};

function getMethodConfig(minWithdrawBdt: number): Record<
  WithdrawMethod,
  {
    label: string;
    subtitle: string;
    minBdt: number;
    accountLabel: string;
    placeholder: string;
    hint: string;
  }
> {
  const binanceMin = Math.max(minWithdrawBdt, 500);
  return {
    bkash: {
      label: 'বিকাশ',
      subtitle: `তাৎক্ষণিক · সর্বনিম্ন ৳${minWithdrawBdt}`,
      minBdt: minWithdrawBdt,
      accountLabel: 'বিকাশ পার্সোনাল নম্বর',
      placeholder: '017XXXXXXXX',
      hint: '১১ ডিজিটের সচল বাংলাদেশি মোবাইল নম্বর লিখুন',
    },
    nagad: {
      label: 'নগদ',
      subtitle: `তাৎক্ষণিক · সর্বনিম্ন ৳${minWithdrawBdt}`,
      minBdt: minWithdrawBdt,
      accountLabel: 'নগদ পার্সোনাল নম্বর',
      placeholder: '018XXXXXXXX',
      hint: '১১ ডিজিটের সচল বাংলাদেশি মোবাইল নম্বর লিখুন',
    },
    binance: {
      label: 'বাইন্যান্স',
      subtitle: `USDT · সর্বনিম্ন ৳${binanceMin}`,
      minBdt: binanceMin,
      accountLabel: 'বাইন্যান্স পে আইডি বা TRC20 ঠিকানা',
      placeholder: '482910442 অথবা T...',
      hint: 'বাইন্যান্স পে আইডিতে কোনো নেটওয়ার্ক ফি নেই',
    },
  };
}

function maskAccount(method: WithdrawMethod, value: string): string {
  const clean = value.trim();
  if (clean.length <= 6) return clean;
  if (method === 'binance') {
    return `${clean.slice(0, 4)}•••${clean.slice(-3)}`;
  }
  return `${clean.slice(0, 5)}•••${clean.slice(-3)}`;
}

function extractHandleFromUrl(url: string, fallbackName: string): string {
  try {
    const parsed = new URL(url);
    const slug = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (slug && !slug.startsWith('+')) {
      return `@${slug}`;
    }
  } catch {
    // ignore
  }
  return fallbackName.trim()
    ? `@${fallbackName.trim().toLowerCase().replace(/\s+/g, '_')}`
    : '@channel';
}

function readStoredAdminPin(): string {
  try {
    const saved = window.localStorage.getItem(ADMIN_PIN_STORAGE_KEY);
    if (saved && saved.trim().length >= 4) return saved.trim();
  } catch {
    // ignore storage restriction
  }
  return DEFAULT_ADMIN_PIN;
}

function persistAdminPinLocally(pin: string): void {
  try {
    window.localStorage.setItem(ADMIN_PIN_STORAGE_KEY, pin);
  } catch {
    // ignore storage restriction
  }
}

interface LocalAppSnapshot {
  appSettings?: DbAppSettings;
  balanceBdt?: number;
  todayEarnedBdt?: number;
  lifetimeEarnedBdt?: number;
  adsWatched?: number;
  tasksCompleted?: number;
  isBanned?: boolean;
  earningLogs?: EarningLogItem[];
  tasks?: TelegramTask[];
  withdrawals?: WithdrawalRecord[];
  adminUsers?: DbUser[];
}

function readLocalAppSnapshot(): LocalAppSnapshot {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalAppSnapshot;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalAppSnapshot(snapshot: LocalAppSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STATE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage restriction
  }
}

export default function App() {
  const initialSnapshot = useMemo(() => readLocalAppSnapshot(), []);
  const [activeTab, setActiveTab] = useState<TabKey>('ads');
  const [supabaseSyncActive, setSupabaseSyncActive] = useState<boolean>(false);

  // Telegram user profile & referral attribution
  const [tgUser, setTgUser] = useState<TelegramWebAppUser | null>(null);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const [referredBy, setReferredBy] = useState<string | null>(null);
  const [referralCredited, setReferralCredited] = useState<boolean>(false);

  // App dynamic settings (synced with Admin Panel & Supabase)
  const [appSettings, setAppSettings] = useState<DbAppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...(initialSnapshot.appSettings ?? {}),
    admin_pin:
      initialSnapshot.appSettings?.admin_pin ||
      (typeof window !== 'undefined' ? readStoredAdminPin() : DEFAULT_ADMIN_PIN),
  }));
  const [adminPin, setAdminPin] = useState<string>(
    () =>
      initialSnapshot.appSettings?.admin_pin ||
      (typeof window !== 'undefined' ? readStoredAdminPin() : DEFAULT_ADMIN_PIN)
  );

  // Clean zeroed initial state — no pre-seeded demo data (Taka-only)
  const [balanceBdt, setBalanceBdt] = useState<number>(
    typeof initialSnapshot.balanceBdt === 'number' ? roundBdt(initialSnapshot.balanceBdt) : 0
  );
  const [todayEarnedBdt, setTodayEarnedBdt] = useState<number>(
    typeof initialSnapshot.todayEarnedBdt === 'number'
      ? roundBdt(initialSnapshot.todayEarnedBdt)
      : 0
  );
  const [lifetimeEarnedBdt, setLifetimeEarnedBdt] = useState<number>(
    typeof initialSnapshot.lifetimeEarnedBdt === 'number'
      ? roundBdt(initialSnapshot.lifetimeEarnedBdt)
      : 0
  );
  const [adsWatched, setAdsWatched] = useState<number>(
    typeof initialSnapshot.adsWatched === 'number' ? initialSnapshot.adsWatched : 0
  );
  const [tasksCompleted, setTasksCompleted] = useState<number>(
    typeof initialSnapshot.tasksCompleted === 'number' ? initialSnapshot.tasksCompleted : 0
  );
  const [isBanned, setIsBanned] = useState<boolean>(Boolean(initialSnapshot.isBanned));
  const [earningLogs, setEarningLogs] = useState<EarningLogItem[]>(() =>
    Array.isArray(initialSnapshot.earningLogs) ? initialSnapshot.earningLogs : []
  );

  // Ad viewer modal state (15 seconds)
  const [adModalOpen, setAdModalOpen] = useState<boolean>(false);
  const [adSecondsLeft, setAdSecondsLeft] = useState<number>(AD_COUNTDOWN_SECONDS);
  const [adClaimed, setAdClaimed] = useState<boolean>(false);
  const [adEarlyNotice, setAdEarlyNotice] = useState<string | null>(null);

  // Tasks state
  const [tasks, setTasks] = useState<TelegramTask[]>(() =>
    Array.isArray(initialSnapshot.tasks) ? initialSnapshot.tasks : []
  );
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');
  const [verifyingTaskId, setVerifyingTaskId] = useState<string | null>(null);
  const [taskPromptId, setTaskPromptId] = useState<string | null>(null);

  // Referrals copy feedback
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | 'weblink' | null>(null);

  // Withdraw state (Taka-only)
  const [withdrawMethod, setWithdrawMethod] = useState<WithdrawMethod>('bkash');
  const [withdrawAccount, setWithdrawAccount] = useState<string>('');
  const [withdrawAmountBdt, setWithdrawAmountBdt] = useState<string>('');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>(() =>
    Array.isArray(initialSnapshot.withdrawals) ? initialSnapshot.withdrawals : []
  );
  const [submittedWithdrawal, setSubmittedWithdrawal] = useState<WithdrawalRecord | null>(null);

  // Hidden Admin Panel & PIN Modal state
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const [adminTab, setAdminTab] = useState<AdminTabKey>('tasks');
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  // Admin: Tasks Manager form & edit state
  const [newTaskTitle, setNewTaskTitle] = useState<string>('');
  const [newTaskCategory, setNewTaskCategory] = useState<TaskCategory>('channel');
  const [newTaskUrl, setNewTaskUrl] = useState<string>('');
  const [newTaskRewardBdt, setNewTaskRewardBdt] = useState<string>('1.00');
  const [taskFormError, setTaskFormError] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState<string>('');
  const [editTaskUrl, setEditTaskUrl] = useState<string>('');
  const [editTaskRewardBdt, setEditTaskRewardBdt] = useState<string>('');

  // Admin: Settings form state
  const [settingsDailyLimit, setSettingsDailyLimit] = useState<string>(() =>
    String(initialSnapshot.appSettings?.daily_ad_limit ?? DEFAULT_SETTINGS.daily_ad_limit)
  );
  const [settingsRewardPerAdBdt, setSettingsRewardPerAdBdt] = useState<string>(() =>
    Number(
      initialSnapshot.appSettings?.reward_per_ad_bdt ?? DEFAULT_SETTINGS.reward_per_ad_bdt
    ).toFixed(2)
  );
  const [settingsMinWithdraw, setSettingsMinWithdraw] = useState<string>(() =>
    String(initialSnapshot.appSettings?.min_withdraw_bdt ?? DEFAULT_SETTINGS.min_withdraw_bdt)
  );
  const [settingsReferralRewardBdt, setSettingsReferralRewardBdt] = useState<string>(() =>
    Number(
      initialSnapshot.appSettings?.referral_reward_bdt ?? DEFAULT_SETTINGS.referral_reward_bdt
    ).toFixed(2)
  );
  const [settingsReferralReqAds, setSettingsReferralReqAds] = useState<string>(() =>
    String(
      initialSnapshot.appSettings?.referral_required_ads ??
        DEFAULT_SETTINGS.referral_required_ads
    )
  );
  const [settingsReferralReqTasks, setSettingsReferralReqTasks] = useState<string>(() =>
    String(
      initialSnapshot.appSettings?.referral_required_tasks ??
        DEFAULT_SETTINGS.referral_required_tasks
    )
  );
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [settingsErrorMsg, setSettingsErrorMsg] = useState<string | null>(null);

  // Admin: Change PIN form state
  const [currentPinInput, setCurrentPinInput] = useState<string>('');
  const [newPinInput, setNewPinInput] = useState<string>('');
  const [confirmPinInput, setConfirmPinInput] = useState<string>('');
  const [pinChangeMsg, setPinChangeMsg] = useState<string | null>(null);
  const [pinChangeError, setPinChangeError] = useState<string | null>(null);

  // Admin: Withdraw Requests filter
  const [adminWithdrawFilter, setAdminWithdrawFilter] = useState<AdminWithdrawFilter>('all');

  // Admin: Users Control state
  const [adminUsers, setAdminUsers] = useState<DbUser[]>(() =>
    Array.isArray(initialSnapshot.adminUsers) ? initialSnapshot.adminUsers : []
  );
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');
  const [balanceDeltaByUser, setBalanceDeltaByUser] = useState<Record<string, string>>({});

  // Refs for timers & 5-tap secret gesture
  const verifyTimeoutRef = useRef<number | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);
  const tapCountRef = useRef<number>(0);
  const tapResetTimerRef = useRef<number | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Compute current user identity & unique per-user referral links
  const currentUserId = useMemo(() => {
    return tgUser?.id ? String(tgUser.id) : 'local-user';
  }, [tgUser]);

  const displayName = useMemo(() => {
    if (!tgUser) return 'টেলিগ্রাম ব্যবহারকারী';
    const full = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim();
    return full || 'টেলিগ্রাম ব্যবহারকারী';
  }, [tgUser]);

  const userHandle = tgUser?.username ? `@${tgUser.username}` : 'অ্যাকাউন্ট সংযুক্ত';
  const referralCode = `MM-${currentUserId}`;
  const telegramInviteLink = `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(
    currentUserId
  )}`;
  const webInviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?start=${encodeURIComponent(currentUserId)}`
      : telegramInviteLink;
  const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
    telegramInviteLink
  )}&text=${encodeURIComponent(
    `Money Market-এ যুক্ত হয়ে বিজ্ঞাপন ও টাস্ক করে টাকা আয় করুন! আমার রেফার লিংক:`
  )}`;

  const dailyAdLimit = appSettings.daily_ad_limit;
  const adRewardBdt = appSettings.reward_per_ad_bdt;
  const referralRewardBdt = appSettings.referral_reward_bdt;
  const referralRequiredAds = appSettings.referral_required_ads;
  const referralRequiredTasks = appSettings.referral_required_tasks;

  const methodConfigs = useMemo(
    () => getMethodConfig(appSettings.min_withdraw_bdt),
    [appSettings.min_withdraw_bdt]
  );

  // Initialize Telegram WebApp, referral param + hydrate from Supabase when configured
  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    let detectedUser: TelegramWebAppUser | null = null;
    let detectedStartParam: string | null = null;

    if (webApp) {
      webApp.ready?.();
      webApp.expand?.();
      if (webApp.initDataUnsafe?.user) {
        detectedUser = webApp.initDataUnsafe.user;
        setTgUser(detectedUser);
      }
      if (webApp.initDataUnsafe?.start_param) {
        detectedStartParam = webApp.initDataUnsafe.start_param.trim();
      }
    }

    if (!detectedStartParam && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlRef = params.get('start') || params.get('ref');
      if (urlRef) {
        detectedStartParam = urlRef.replace(/^MM-/i, '').trim();
      }
    }

    const activeId = detectedUser?.id ? String(detectedUser.id) : 'local-user';
    const validReferrer =
      detectedStartParam && detectedStartParam !== activeId ? detectedStartParam : null;
    if (validReferrer) {
      setReferredBy(validReferrer);
    }

    const activeName =
      [detectedUser?.first_name, detectedUser?.last_name].filter(Boolean).join(' ').trim() ||
      'টেলিগ্রাম ব্যবহারকারী';
    const activeHandle = detectedUser?.username ? `@${detectedUser.username}` : '';

    // Register current user cleanly in local users registry without wiping stored users
    setAdminUsers((prev) => {
      const exists = prev.some((u) => u.id === activeId);
      if (exists) {
        return prev.map((u) =>
          u.id === activeId
            ? {
                ...u,
                display_name: activeName,
                username: activeHandle || u.username,
                referred_by: u.referred_by ?? validReferrer,
              }
            : u
        );
      }
      return [
        {
          id: activeId,
          telegram_id: activeId,
          display_name: activeName,
          username: activeHandle,
          balance_bdt: balanceBdt,
          ads_watched: adsWatched,
          tasks_completed: tasksCompleted,
          referred_by: validReferrer,
          referral_credited: false,
          is_banned: false,
        },
        ...prev,
      ];
    });

    if (!isSupabaseConfigured) return;

    const loadInitialSupabase = async () => {
      try {
        const [remoteTasks, remoteSettings, remoteUsers, remoteWithdraws] =
          await Promise.all([
            fetchTasksFromSupabase(),
            fetchSettingsFromSupabase(),
            fetchUsersFromSupabase(),
            fetchWithdrawRequestsFromSupabase(),
          ]);

        setSupabaseSyncActive(true);

        if (remoteTasks.length > 0) {
          setTasks((prev) =>
            remoteTasks.map((t) => {
              const existing = prev.find((p) => p.id === t.id);
              return {
                ...t,
                visited: existing?.visited ?? false,
                verified: existing?.verified ?? false,
              };
            })
          );
        }
        if (remoteSettings) {
          setAppSettings(remoteSettings);
          setSettingsDailyLimit(String(remoteSettings.daily_ad_limit));
          setSettingsRewardPerAdBdt(remoteSettings.reward_per_ad_bdt.toFixed(2));
          setSettingsMinWithdraw(String(remoteSettings.min_withdraw_bdt));
          setSettingsReferralRewardBdt(remoteSettings.referral_reward_bdt.toFixed(2));
          setSettingsReferralReqAds(String(remoteSettings.referral_required_ads));
          setSettingsReferralReqTasks(String(remoteSettings.referral_required_tasks));
          if (remoteSettings.admin_pin) {
            setAdminPin(remoteSettings.admin_pin);
            persistAdminPinLocally(remoteSettings.admin_pin);
          }
        }

        const existingUser = remoteUsers.find((u) => u.id === activeId);
        if (existingUser) {
          setBalanceBdt(roundBdt(existingUser.balance_bdt));
          setAdsWatched(existingUser.ads_watched);
          setTasksCompleted(existingUser.tasks_completed);
          setReferredBy(existingUser.referred_by ?? validReferrer);
          setReferralCredited(existingUser.referral_credited);
          setIsBanned(existingUser.is_banned);
          setAdminUsers(remoteUsers);
        } else {
          const syncedUser = await upsertUserInSupabase({
            id: activeId,
            telegram_id: activeId,
            display_name: activeName,
            username: activeHandle,
            balance_bdt: balanceBdt,
            ads_watched: adsWatched,
            tasks_completed: tasksCompleted,
            referred_by: validReferrer,
            referral_credited: false,
            is_banned: false,
          });
          setAdminUsers([syncedUser, ...remoteUsers]);
        }

        if (remoteWithdraws.length > 0) {
          setWithdrawals(
            remoteWithdraws.map((w) => ({
              ...w,
              timestamp: w.created_at
                ? new Date(w.created_at).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'সাম্প্রতিক',
            }))
          );
        }
      } catch {
        setSupabaseSyncActive(false);
        // Keep app fully functional in local mode if Supabase tables are not created yet
      }
    };

    void loadInitialSupabase();
  }, []);

  // Persist local snapshot cleanly across reloads (zero fake data)
  useEffect(() => {
    writeLocalAppSnapshot({
      appSettings,
      balanceBdt,
      todayEarnedBdt,
      lifetimeEarnedBdt,
      adsWatched,
      tasksCompleted,
      isBanned,
      earningLogs,
      tasks,
      withdrawals,
      adminUsers,
    });
  }, [
    appSettings,
    balanceBdt,
    todayEarnedBdt,
    lifetimeEarnedBdt,
    adsWatched,
    tasksCompleted,
    isBanned,
    earningLogs,
    tasks,
    withdrawals,
    adminUsers,
  ]);

  // Keep current user record synced in adminUsers list
  useEffect(() => {
    setAdminUsers((prev) => {
      const exists = prev.some((u) => u.id === currentUserId);
      if (!exists) {
        return [
          {
            id: currentUserId,
            telegram_id: currentUserId,
            display_name: displayName,
            username: tgUser?.username ? `@${tgUser.username}` : '',
            balance_bdt: balanceBdt,
            ads_watched: adsWatched,
            tasks_completed: tasksCompleted,
            referred_by: referredBy,
            referral_credited: referralCredited,
            is_banned: isBanned,
          },
          ...prev,
        ];
      }
      return prev.map((u) =>
        u.id === currentUserId
          ? {
              ...u,
              balance_bdt: balanceBdt,
              ads_watched: adsWatched,
              tasks_completed: tasksCompleted,
              referred_by: referredBy,
              referral_credited: referralCredited,
              is_banned: isBanned,
            }
          : u
      );
    });
  }, [
    currentUserId,
    displayName,
    tgUser,
    balanceBdt,
    adsWatched,
    tasksCompleted,
    referredBy,
    referralCredited,
    isBanned,
  ]);

  // Ad modal countdown timer (15 seconds)
  useEffect(() => {
    if (!adModalOpen || adClaimed || adSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setAdSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [adModalOpen, adClaimed, adSecondsLeft]);

  useEffect(() => {
    if (pinModalOpen) {
      window.setTimeout(() => pinInputRef.current?.focus(), 60);
    }
  }, [pinModalOpen]);

  useEffect(() => {
    return () => {
      if (verifyTimeoutRef.current) window.clearTimeout(verifyTimeoutRef.current);
      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
      if (tapResetTimerRef.current) window.clearTimeout(tapResetTimerRef.current);
    };
  }, []);

  // Check and credit referrer once invited user qualifies (20 ads + 10 tasks)
  const checkAndCreditReferrer = async (
    nextAdsWatched: number,
    nextTasksCompleted: number
  ) => {
    if (
      !referredBy ||
      referralCredited ||
      !isReferralQualified(
        nextAdsWatched,
        nextTasksCompleted,
        referralRequiredAds,
        referralRequiredTasks
      )
    ) {
      return;
    }

    setReferralCredited(true);

    setAdminUsers((prev) =>
      prev.map((u) => {
        if (u.id === currentUserId) {
          return { ...u, referral_credited: true };
        }
        if (u.id === referredBy) {
          return {
            ...u,
            balance_bdt: roundBdt(u.balance_bdt + referralRewardBdt),
          };
        }
        return u;
      })
    );

    if (isSupabaseConfigured && supabase) {
      try {
        await updateUserInSupabase(currentUserId, { referral_credited: true });
        const { data: referrerRow } = await supabase
          .from('users')
          .select('id, balance_bdt')
          .eq('id', referredBy)
          .maybeSingle();
        if (referrerRow) {
          const updatedReferrerBalance = roundBdt(
            Number(referrerRow.balance_bdt ?? 0) + referralRewardBdt
          );
          await updateUserInSupabase(referredBy, {
            balance_bdt: updatedReferrerBalance,
          });
        }
      } catch {
        // Ignore network errors
      }
    }
  };

  // 5-Tap Hidden Admin Trigger
  const handleSecretHeaderTap = () => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current) window.clearTimeout(tapResetTimerRef.current);

    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setPinError(null);
      setPinInput('');
      setPinModalOpen(true);
      return;
    }

    tapResetTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2200);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() !== adminPin) {
      setPinError('ভুল পিন কোড! সঠিক পিন দিয়ে আবার চেষ্টা করুন।');
      return;
    }

    setPinError(null);
    setPinModalOpen(false);
    setPinInput('');
    setAdminUnlocked(true);
    setAdminNotice(null);

    if (isSupabaseConfigured) {
      setAdminLoading(true);
      try {
        const [remoteTasks, remoteSettings, remoteUsers, remoteWithdraws] =
          await Promise.all([
            fetchTasksFromSupabase(),
            fetchSettingsFromSupabase(),
            fetchUsersFromSupabase(),
            fetchWithdrawRequestsFromSupabase(),
          ]);

        setSupabaseSyncActive(true);

        if (remoteTasks.length > 0) {
          setTasks((prev) =>
            remoteTasks.map((rt) => {
              const existing = prev.find((p) => p.id === rt.id);
              return {
                ...rt,
                visited: existing?.visited ?? false,
                verified: existing?.verified ?? false,
              };
            })
          );
        }
        if (remoteSettings) {
          setAppSettings(remoteSettings);
          setSettingsDailyLimit(String(remoteSettings.daily_ad_limit));
          setSettingsRewardPerAdBdt(remoteSettings.reward_per_ad_bdt.toFixed(2));
          setSettingsMinWithdraw(String(remoteSettings.min_withdraw_bdt));
          setSettingsReferralRewardBdt(remoteSettings.referral_reward_bdt.toFixed(2));
          setSettingsReferralReqAds(String(remoteSettings.referral_required_ads));
          setSettingsReferralReqTasks(String(remoteSettings.referral_required_tasks));
          if (remoteSettings.admin_pin) {
            setAdminPin(remoteSettings.admin_pin);
            persistAdminPinLocally(remoteSettings.admin_pin);
          }
        }
        if (remoteUsers.length > 0) setAdminUsers(remoteUsers);
        if (remoteWithdraws.length > 0) {
          setWithdrawals(
            remoteWithdraws.map((w) => ({
              ...w,
              timestamp: w.created_at
                ? new Date(w.created_at).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'সাম্প্রতিক',
            }))
          );
        }
      } catch {
        setSupabaseSyncActive(false);
        setAdminNotice('লোকাল মোডে চলছে — সব পরিবর্তন ডিভাইসে সংরক্ষিত হবে।');
      } finally {
        setAdminLoading(false);
      }
    }
  };

  // --- Mini App User Handlers ---
  const usdtEstimate = balanceBdt / BDT_PER_USDT;
  const adProgressPercent = Math.min(100, Math.round((adsWatched / dailyAdLimit) * 100));

  // Real referrals computed from registered users (no fake seed data)
  const invitedFriends = useMemo(
    () => adminUsers.filter((u) => u.referred_by === currentUserId),
    [adminUsers, currentUserId]
  );

  const qualifiedReferralsCount = useMemo(
    () =>
      invitedFriends.filter(
        (u) =>
          u.referral_credited ||
          isReferralQualified(
            u.ads_watched,
            u.tasks_completed,
            referralRequiredAds,
            referralRequiredTasks
          )
      ).length,
    [invitedFriends, referralRequiredAds, referralRequiredTasks]
  );

  const pendingReferralsCount = invitedFriends.length - qualifiedReferralsCount;
  const referralBonusBdt = roundBdt(qualifiedReferralsCount * referralRewardBdt);

  const handleOpenAdModal = () => {
    if (adsWatched >= dailyAdLimit || isBanned) return;
    window.open('https://uplcm.com/4/12404382', '_blank', 'noopener,noreferrer');
    setAdEarlyNotice(null);
    setAdClaimed(false);
    setAdSecondsLeft(AD_COUNTDOWN_SECONDS);
    setAdModalOpen(true);
  };

  const handleCloseAdModal = () => {
    if (adSecondsLeft > 0 && !adClaimed) {
      setAdEarlyNotice('সমাপ্তির আগে বিজ্ঞাপন বন্ধ করায় কোনো টাকা যোগ হয়নি।');
    }
    setAdModalOpen(false);
  };

  const handleClaimAdReward = () => {
    if (adSecondsLeft > 0 || adClaimed || adsWatched >= dailyAdLimit || isBanned) return;
    const nextAdNumber = adsWatched + 1;
    const nextBalance = roundBdt(balanceBdt + adRewardBdt);
    setAdsWatched(nextAdNumber);
    setBalanceBdt(nextBalance);
    setTodayEarnedBdt((prev) => roundBdt(prev + adRewardBdt));
    setLifetimeEarnedBdt((prev) => roundBdt(prev + adRewardBdt));
    setAdClaimed(true);
    setEarningLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        title: `স্পনসরড বিজ্ঞাপন #${nextAdNumber}`,
        source: 'বিজ্ঞাপন আয়',
        amountBdt: adRewardBdt,
        timestamp: 'এইমাত্র',
      },
      ...prev,
    ]);
    if (isSupabaseConfigured) {
      void updateUserInSupabase(currentUserId, {
        balance_bdt: nextBalance,
        ads_watched: nextAdNumber,
      }).catch(() => undefined);
    }
    void checkAndCreditReferrer(nextAdNumber, tasksCompleted);
  };

  const handleVisitTask = (taskId: string) => {
    setTaskPromptId(null);
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, visited: true } : task))
    );
  };

  const handleVerifyTask = (task: TelegramTask) => {
    if (task.verified || verifyingTaskId || isBanned) return;
    if (!task.visited) {
      setTaskPromptId(task.id);
      return;
    }
    setTaskPromptId(null);
    setVerifyingTaskId(task.id);

    verifyTimeoutRef.current = window.setTimeout(() => {
      const nextBalance = roundBdt(balanceBdt + task.reward_bdt);
      const nextTasksCompleted = tasksCompleted + 1;
      setTasks((prev) =>
        prev.map((item) =>
          item.id === task.id ? { ...item, verified: true, visited: true } : item
        )
      );
      setBalanceBdt(nextBalance);
      setTasksCompleted(nextTasksCompleted);
      setTodayEarnedBdt((prev) => roundBdt(prev + task.reward_bdt));
      setLifetimeEarnedBdt((prev) => roundBdt(prev + task.reward_bdt));
      setEarningLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          title: `যুক্ত হয়েছেন ${task.handle}`,
          source: 'চ্যানেল টাস্ক',
          amountBdt: task.reward_bdt,
          timestamp: 'এইমাত্র',
        },
        ...prev,
      ]);
      setVerifyingTaskId(null);

      if (isSupabaseConfigured) {
        void updateUserInSupabase(currentUserId, {
          balance_bdt: nextBalance,
          tasks_completed: nextTasksCompleted,
        }).catch(() => undefined);
      }
      void checkAndCreditReferrer(adsWatched, nextTasksCompleted);
    }, 850);
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (taskFilter === 'channel') return task.category === 'channel';
      if (taskFilter === 'group') return task.category === 'group';
      if (taskFilter === 'verified') return task.verified;
      return true;
    });
  }, [tasks, taskFilter]);

  const taskCounts = useMemo(() => {
    return {
      all: tasks.length,
      channel: tasks.filter((t) => t.category === 'channel').length,
      group: tasks.filter((t) => t.category === 'group').length,
      verified: tasks.filter((t) => t.verified).length,
    };
  }, [tasks]);

  const handleCopy = async (text: string, target: 'code' | 'link' | 'weblink') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Clipboard fallback
    }
    setCopiedTarget(target);
    if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopiedTarget(null);
    }, 2200);
  };

  const activeMethodCfg = methodConfigs[withdrawMethod];
  const parsedAmountBdt = roundBdt(Number(withdrawAmountBdt));

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBanned) return;
    setWithdrawError(null);

    const trimmedAccount = withdrawAccount.trim();
    if (!trimmedAccount) {
      setWithdrawError(`অনুগ্রহ করে আপনার ${activeMethodCfg.accountLabel} লিখুন।`);
      return;
    }

    if (withdrawMethod !== 'binance' && !/^01[3-9]\d{8}$/.test(trimmedAccount)) {
      setWithdrawError('01 দিয়ে শুরু সঠিক ১১ ডিজিটের মোবাইল নম্বর লিখুন।');
      return;
    }

    if (withdrawMethod === 'binance' && trimmedAccount.length < 6) {
      setWithdrawError('সঠিক বাইন্যান্স পে আইডি বা TRC20 ওয়ালেট ঠিকানা লিখুন।');
      return;
    }

    if (!Number.isFinite(parsedAmountBdt) || parsedAmountBdt <= 0) {
      setWithdrawError('টাকার সঠিক পরিমাণ লিখুন।');
      return;
    }

    if (parsedAmountBdt < activeMethodCfg.minBdt) {
      setWithdrawError(
        `${activeMethodCfg.label}-এ সর্বনিম্ন উত্তোলন ৳${formatBdt(activeMethodCfg.minBdt)}।`
      );
      return;
    }

    if (parsedAmountBdt > balanceBdt) {
      setWithdrawError(
        `পর্যাপ্ত ব্যালেন্স নেই। আপনার বর্তমান ব্যালেন্স ৳${formatBdt(balanceBdt)}।`
      );
      return;
    }

    const newRecord: WithdrawalRecord = {
      id: `WD-${Math.floor(10000 + Math.random() * 89999)}`,
      user_id: currentUserId,
      user_name: displayName,
      username: tgUser?.username ? `@${tgUser.username}` : currentUserId,
      method: withdrawMethod,
      account: trimmedAccount,
      amount_bdt: parsedAmountBdt,
      status: 'প্রক্রিয়াধীন',
      timestamp: 'এইমাত্র',
    };

    const nextBalance = roundBdt(balanceBdt - parsedAmountBdt);
    setBalanceBdt(nextBalance);
    setWithdrawals((prev) => [newRecord, ...prev]);
    setSubmittedWithdrawal(newRecord);
    setWithdrawAccount('');
    setWithdrawAmountBdt('');

    if (isSupabaseConfigured) {
      try {
        await createWithdrawRequestInSupabase({
          id: newRecord.id,
          user_id: newRecord.user_id,
          user_name: newRecord.user_name,
          username: newRecord.username,
          method: newRecord.method,
          account: newRecord.account,
          amount_bdt: newRecord.amount_bdt,
          status: newRecord.status,
        });
        await updateUserInSupabase(currentUserId, { balance_bdt: nextBalance });
      } catch {
        // Keep local record visible
      }
    }
  };

  const switchToWithdraw = () => {
    setSubmittedWithdrawal(null);
    setWithdrawError(null);
    setActiveTab('withdraw');
  };

  // --- Admin Panel Handlers ---

  const handleAdminCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaskFormError(null);

    const title = newTaskTitle.trim();
    const safeUrl = sanitizeExternalUrl(newTaskUrl);
    const rewardBdt = roundBdt(Number(newTaskRewardBdt));

    if (!title) {
      setTaskFormError('টাস্কের শিরোনাম লিখুন।');
      return;
    }
    if (!safeUrl) {
      setTaskFormError('সঠিক টেলিগ্রাম URL দিন (যেমন https://t.me/channel)।');
      return;
    }
    if (!Number.isFinite(rewardBdt) || rewardBdt <= 0) {
      setTaskFormError('টাকার সঠিক পরিমাণ লিখুন।');
      return;
    }

    const handle = extractHandleFromUrl(safeUrl, title);
    const payload = {
      name: title,
      handle,
      category: newTaskCategory,
      members: 'নতুন',
      url: safeUrl,
      description: `${
        newTaskCategory === 'channel' ? 'টেলিগ্রাম চ্যানেল' : 'টেলিগ্রাম গ্রুপ'
      }-এ যুক্ত হয়ে ভেরিফাই করুন।`,
      reward_bdt: rewardBdt,
    };

    let syncedRemotely = false;
    let createdTask: TelegramTask = {
      id: `task-${Date.now()}`,
      ...payload,
      visited: false,
      verified: false,
    };

    if (isSupabaseConfigured) {
      try {
        const remoteCreated = await createTaskInSupabase(payload);
        createdTask = { ...remoteCreated, visited: false, verified: false };
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }

    setTasks((prev) => [createdTask, ...prev]);
    setNewTaskTitle('');
    setNewTaskUrl('');
    setNewTaskRewardBdt('1.00');
    setAdminNotice(
      syncedRemotely
        ? 'নতুন টাস্ক Supabase-এ যুক্ত হয়েছে।'
        : 'নতুন টাস্ক যুক্ত হয়েছে (লোকাল মোড)।'
    );
  };

  const startEditingTask = (task: TelegramTask) => {
    setEditingTaskId(task.id);
    setEditTaskTitle(task.name);
    setEditTaskUrl(task.url);
    setEditTaskRewardBdt(task.reward_bdt.toFixed(2));
  };

  const handleAdminSaveEditTask = async (taskId: string) => {
    const title = editTaskTitle.trim();
    const safeUrl = sanitizeExternalUrl(editTaskUrl);
    const rewardBdt = roundBdt(Number(editTaskRewardBdt));
    if (!title || !safeUrl || !Number.isFinite(rewardBdt) || rewardBdt <= 0) {
      setAdminNotice('সঠিক শিরোনাম, URL এবং টাকার পরিমাণ দিন।');
      return;
    }
    const handle = extractHandleFromUrl(safeUrl, title);

    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await updateTaskInSupabase(taskId, {
          name: title,
          handle,
          url: safeUrl,
          reward_bdt: rewardBdt,
        });
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, name: title, handle, url: safeUrl, reward_bdt: rewardBdt }
          : t
      )
    );
    setEditingTaskId(null);
    setAdminNotice(
      syncedRemotely ? 'টাস্ক আপডেট করা হয়েছে।' : 'টাস্ক আপডেট হয়েছে (লোকাল মোড)।'
    );
  };

  const handleAdminDeleteTask = async (taskId: string) => {
    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await deleteTaskInSupabase(taskId);
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setAdminNotice(
      syncedRemotely ? 'টাস্ক মুছে ফেলা হয়েছে।' : 'টাস্ক মুছে ফেলা হয়েছে (লোকাল মোড)।'
    );
  };

  const handleAdminSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSavedMsg(null);
    setSettingsErrorMsg(null);

    const limit = Math.round(Number(settingsDailyLimit));
    const rewardBdt = roundBdt(Number(settingsRewardPerAdBdt));
    const minW = roundBdt(Number(settingsMinWithdraw));
    const refReward = roundBdt(Number(settingsReferralRewardBdt));
    const refAds = Math.round(Number(settingsReferralReqAds));
    const refTasks = Math.round(Number(settingsReferralReqTasks));

    if (
      !Number.isFinite(limit) ||
      limit <= 0 ||
      !Number.isFinite(rewardBdt) ||
      rewardBdt <= 0 ||
      !Number.isFinite(minW) ||
      minW <= 0 ||
      !Number.isFinite(refReward) ||
      refReward < 0 ||
      !Number.isFinite(refAds) ||
      refAds < 0 ||
      !Number.isFinite(refTasks) ||
      refTasks < 0
    ) {
      setSettingsErrorMsg('সব ক্ষেত্রে সঠিক সংখ্যা লিখুন।');
      return;
    }

    const updated: DbAppSettings = {
      daily_ad_limit: limit,
      reward_per_ad_bdt: rewardBdt,
      min_withdraw_bdt: minW,
      referral_reward_bdt: refReward,
      referral_required_ads: refAds,
      referral_required_tasks: refTasks,
      admin_pin: adminPin,
    };

    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await saveSettingsInSupabase(updated);
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }

    setAppSettings(updated);
    setSettingsSavedMsg(
      syncedRemotely
        ? 'সেটিংস সফলভাবে Supabase-এ সেভ হয়েছে।'
        : 'সেটিংস সফলভাবে সেভ হয়েছে (লোকাল মোড)।'
    );
  };

  const handleAdminChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeMsg(null);
    setPinChangeError(null);

    const validation = validatePinChange(
      adminPin,
      currentPinInput,
      newPinInput,
      confirmPinInput
    );

    if (validation.valid === false) {
      setPinChangeError(validation.error);
      return;
    }

    const nextPin = validation.sanitizedPin;
    const updatedSettings: DbAppSettings = {
      ...appSettings,
      admin_pin: nextPin,
    };

    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await saveSettingsInSupabase(updatedSettings);
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }

    setAdminPin(nextPin);
    setAppSettings(updatedSettings);
    persistAdminPinLocally(nextPin);
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setPinChangeMsg(
      syncedRemotely
        ? 'অ্যাডমিন পিন সফলভাবে পরিবর্তন হয়েছে।'
        : 'অ্যাডমিন পিন সফলভাবে পরিবর্তন হয়েছে (লোকাল মোড)।'
    );
  };

  const handleAdminWithdrawAction = async (
    record: WithdrawalRecord,
    nextStatus: WithdrawStatus
  ) => {
    if (record.status !== 'প্রক্রিয়াধীন') return;
    let syncedRemotely = false;

    if (isSupabaseConfigured) {
      try {
        await updateWithdrawStatusInSupabase(record.id, nextStatus);
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }

    setWithdrawals((prev) =>
      prev.map((w) => (w.id === record.id ? { ...w, status: nextStatus } : w))
    );

    if (nextStatus === 'বাতিল') {
      const targetUser = adminUsers.find((u) => u.id === record.user_id);
      if (targetUser) {
        const refundedBalance = roundBdt(targetUser.balance_bdt + record.amount_bdt);
        if (isSupabaseConfigured) {
          try {
            await updateUserInSupabase(targetUser.id, { balance_bdt: refundedBalance });
          } catch {
            // Keep local refund applied
          }
        }
        setAdminUsers((prev) =>
          prev.map((u) =>
            u.id === targetUser.id ? { ...u, balance_bdt: refundedBalance } : u
          )
        );
        if (targetUser.id === currentUserId) {
          setBalanceBdt(refundedBalance);
        }
      }
    }
    setAdminNotice(
      nextStatus === 'সম্পন্ন'
        ? `${record.id} অনুমোদিত হয়েছে${syncedRemotely ? '' : ' (লোকাল মোড)'}।`
        : `${record.id} বাতিল করে ৳${formatBdt(record.amount_bdt)} ফেরত দেওয়া হয়েছে${
            syncedRemotely ? '' : ' (লোকাল মোড)'
          }।`
    );
  };

  const handleAdminAdjustBalance = async (user: DbUser, direction: 1 | -1) => {
    const rawDelta = balanceDeltaByUser[user.id] ?? '5.00';
    const delta = roundBdt(Number(rawDelta));
    if (!Number.isFinite(delta) || delta <= 0) {
      setAdminNotice('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }

    const nextBalance = roundBdt(Math.max(0, user.balance_bdt + direction * delta));
    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await updateUserInSupabase(user.id, { balance_bdt: nextBalance });
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }
    setAdminUsers((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, balance_bdt: nextBalance } : u))
    );
    if (user.id === currentUserId) {
      setBalanceBdt(nextBalance);
    }
    setAdminNotice(
      `${user.display_name}-এর ব্যালেন্স ${
        direction > 0 ? `+৳${formatBdt(delta)}` : `-৳${formatBdt(delta)}`
      } আপডেট হয়েছে${syncedRemotely ? '' : ' (লোকাল মোড)'}।`
    );
  };

  const handleAdminToggleBan = async (user: DbUser) => {
    const nextBanned = !user.is_banned;
    let syncedRemotely = false;
    if (isSupabaseConfigured) {
      try {
        await updateUserInSupabase(user.id, { is_banned: nextBanned });
        syncedRemotely = true;
        setSupabaseSyncActive(true);
      } catch {
        setSupabaseSyncActive(false);
      }
    }
    setAdminUsers((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, is_banned: nextBanned } : u))
    );
    if (user.id === currentUserId) {
      setIsBanned(nextBanned);
    }
    setAdminNotice(
      `${
        nextBanned
          ? `${user.display_name}-কে ব্যান করা হয়েছে`
          : `${user.display_name}-কে আনব্যান করা হয়েছে`
      }${syncedRemotely ? '' : ' (লোকাল মোড)'}।`
    );
  };

  const filteredAdminWithdrawals = useMemo(() => {
    if (adminWithdrawFilter === 'all') return withdrawals;
    return withdrawals.filter((w) => w.status === adminWithdrawFilter);
  }, [withdrawals, adminWithdrawFilter]);

  const filteredAdminUsers = useMemo(() => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.telegram_id.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }, [adminUsers, userSearchQuery]);

  const circleRadius = 42;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const countdownProgress =
    ((AD_COUNTDOWN_SECONDS - adSecondsLeft) / AD_COUNTDOWN_SECONDS) * circleCircumference;

  // ============================================================================
  // ADMIN PANEL VIEW
  // ============================================================================
  if (adminUnlocked) {
    return (
      <div className="min-h-screen bg-[#05070A] text-[#F8FAFC] relative overflow-x-hidden pb-12">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          <div
            className="absolute -top-44 left-1/2 -translate-x-1/2 w-[780px] h-[380px] rounded-full blur-3xl opacity-35"
            style={{
              background:
                'radial-gradient(circle, rgba(235,193,88,0.22) 0%, rgba(16,185,129,0.09) 52%, transparent 74%)',
            }}
          />
        </div>

        {/* Admin Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#06080C]/90 backdrop-blur-2xl border-b border-[#D4AF37]/20">
          <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#F6DC8C]/20 to-[#10B981]/10 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-[#F3D37A]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-[#F8FAFC] truncate">
                  Money Market · অ্যাডমিন প্যানেল
                </h1>
                <p className="text-[11px] text-[#94A3B8] truncate flex items-center gap-1">
                  <Database className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span>
                    {isSupabaseConfigured
                      ? supabaseSyncActive
                        ? 'Supabase সংযুক্ত'
                        : 'লোকাল মোড (Supabase-এ schema.sql রান করুন)'
                      : 'লোকাল মোড (.env-এ Supabase যুক্ত করুন)'}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAdminUnlocked(false)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#171C26] to-[#10141C] hover:from-[#1D2430] hover:to-[#141923] border border-[#D4AF37]/40 text-xs font-semibold text-[#F6DC8C] flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#E5C158]" aria-hidden="true" />
              <span>অ্যাপে ফিরে যান</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
          {/* Admin 4-Tab Navigation */}
          <div
            role="tablist"
            aria-label="অ্যাডমিন বিভাগ"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl bg-[#0B0F16]/90 border border-white/[0.08]"
          >
            {(
              [
                { key: 'tasks', label: 'টাস্ক ম্যানেজার', icon: Layers },
                { key: 'settings', label: 'বিজ্ঞাপন ও সেটিংস', icon: Settings },
                { key: 'withdraws', label: 'উত্তোলনের অনুরোধ', icon: Wallet },
                { key: 'users', label: 'ইউজার কন্ট্রোল', icon: Users },
              ] as {
                key: AdminTabKey;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = adminTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setAdminTab(tab.key);
                    setAdminNotice(null);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] shadow-[0_6px_18px_rgba(223,180,69,0.22)]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {adminLoading && (
            <div className="flex items-center gap-2 text-xs text-[#E5C158] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Supabase থেকে তথ্য লোড হচ্ছে...</span>
            </div>
          )}

          {adminNotice && (
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-[#34D399] flex items-center justify-between gap-3"
            >
              <span>{adminNotice}</span>
              <button
                type="button"
                onClick={() => setAdminNotice(null)}
                className="text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                aria-label="নোটিশ বন্ধ করুন"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* ADMIN TAB 1: TASKS MANAGER */}
          {adminTab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleAdminCreateTask}
                className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-[#121620]/95 to-[#0B0E14]/95 border border-white/[0.09] p-5 sm:p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  নতুন টাস্ক যুক্ত করুন
                </h2>

                <div>
                  <label
                    htmlFor="admin-task-title"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    টাস্কের শিরোনাম (Task Title)
                  </label>
                  <input
                    id="admin-task-title"
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => {
                      setNewTaskTitle(e.target.value);
                      setTaskFormError(null);
                    }}
                    placeholder="যেমন: Money Market Official"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>

                <div>
                  <span className="block text-xs text-[#CBD5E1] mb-1.5">ধরন</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['channel', 'group'] as TaskCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNewTaskCategory(cat)}
                        className={`min-h-[40px] rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                          newTaskCategory === cat
                            ? 'bg-[#181E2A] border-[#D4AF37]/60 text-[#F3D37A]'
                            : 'bg-[#07090C]/70 border-white/[0.08] text-[#94A3B8]'
                        }`}
                      >
                        {cat === 'channel' ? 'টেলিগ্রাম চ্যানেল' : 'টেলিগ্রাম গ্রুপ'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-task-url"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    চ্যানেল / গ্রুপ URL
                  </label>
                  <input
                    id="admin-task-url"
                    type="url"
                    value={newTaskUrl}
                    onChange={(e) => {
                      setNewTaskUrl(e.target.value);
                      setTaskFormError(null);
                    }}
                    placeholder="https://t.me/your_channel"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-task-reward"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    পুরস্কার — টাকা (Reward BDT)
                  </label>
                  <input
                    id="admin-task-reward"
                    type="number"
                    min={0.01}
                    step="0.01"
                    value={newTaskRewardBdt}
                    onChange={(e) => {
                      setNewTaskRewardBdt(e.target.value);
                      setTaskFormError(null);
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                  />
                </div>

                {taskFormError && (
                  <p className="text-xs text-[#F87171]" role="alert">
                    {taskFormError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>টাস্ক যুক্ত করুন</span>
                </button>
              </form>

              <div className="lg:col-span-7 rounded-3xl bg-[#0B0F16]/90 border border-white/[0.08] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-base font-semibold text-[#F8FAFC]">
                    বিদ্যমান টাস্ক তালিকা
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                    মোট {tasks.length} টি
                  </span>
                </div>

                {tasks.length === 0 ? (
                  <p className="py-8 text-center text-xs sm:text-sm text-[#94A3B8]">
                    এখনো কোনো টাস্ক যুক্ত করা হয়নি। পাশের ফর্ম থেকে নতুন টাস্ক যোগ করুন।
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {tasks.map((task) => {
                      const isEditing = editingTaskId === task.id;
                      return (
                        <div key={task.id} className="py-4 first:pt-1 last:pb-0">
                          {isEditing ? (
                            <div className="space-y-2.5">
                              <input
                                type="text"
                                value={editTaskTitle}
                                onChange={(e) => setEditTaskTitle(e.target.value)}
                                aria-label="টাস্কের শিরোনাম সম্পাদনা"
                                className="w-full min-h-[40px] px-3 rounded-lg bg-[#07090C] border border-white/[0.12] text-sm text-[#F8FAFC]"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  type="url"
                                  value={editTaskUrl}
                                  onChange={(e) => setEditTaskUrl(e.target.value)}
                                  aria-label="টাস্ক URL সম্পাদনা"
                                  className="sm:col-span-2 min-h-[40px] px-3 rounded-lg bg-[#07090C] border border-white/[0.12] text-xs font-mono text-[#F8FAFC]"
                                />
                                <input
                                  type="number"
                                  min={0.01}
                                  step="0.01"
                                  value={editTaskRewardBdt}
                                  onChange={(e) => setEditTaskRewardBdt(e.target.value)}
                                  aria-label="পুরস্কার টাকা সম্পাদনা"
                                  className="min-h-[40px] px-3 rounded-lg bg-[#07090C] border border-white/[0.12] text-xs font-mono text-[#F8FAFC]"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleAdminSaveEditTask(task.id)}
                                  className="min-h-[38px] px-3.5 rounded-lg bg-emerald-500 text-[#04120C] text-xs font-semibold cursor-pointer"
                                >
                                  সেভ করুন
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTaskId(null)}
                                  className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.06] text-[#CBD5E1] text-xs font-medium cursor-pointer"
                                >
                                  বাতিল
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                                  {task.name}
                                </p>
                                <p className="text-xs text-[#94A3B8] truncate font-mono mt-0.5">
                                  {task.url}
                                </p>
                                <p className="text-xs text-[#E5C158] font-mono tabular-nums mt-1">
                                  {task.category === 'channel' ? 'চ্যানেল' : 'গ্রুপ'} · +৳
                                  {formatBdt(task.reward_bdt)}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startEditingTask(task)}
                                  aria-label={`সম্পাদনা ${task.name}`}
                                  className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAdminDeleteTask(task.id)}
                                  aria-label={`মুছুন ${task.name}`}
                                  className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-[#F87171] flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ADMIN TAB 2: ADS, REFERRAL & PASSWORD SETTINGS */}
          {adminTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleAdminSaveSettings}
                className="lg:col-span-7 rounded-3xl bg-gradient-to-br from-[#121620]/95 to-[#0B0E14]/95 border border-white/[0.09] p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-lg font-semibold text-[#F8FAFC]">
                    বিজ্ঞাপন, রেফারেল ও অ্যাপ সেটিংস
                  </h2>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    দৈনিক বিজ্ঞাপন সীমা, প্রতি বিজ্ঞাপনের আয় (৳), রেফারেল শর্ত ও উত্তোলন সীমা পরিবর্তন করুন।
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="setting-daily-ad-limit"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      দৈনিক বিজ্ঞাপন সীমা
                    </label>
                    <input
                      id="setting-daily-ad-limit"
                      type="number"
                      min={1}
                      value={settingsDailyLimit}
                      onChange={(e) => {
                        setSettingsDailyLimit(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setting-reward-per-ad"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      প্রতি বিজ্ঞাপনে আয় — টাকা (৳)
                    </label>
                    <input
                      id="setting-reward-per-ad"
                      type="number"
                      min={0.01}
                      step="0.01"
                      value={settingsRewardPerAdBdt}
                      onChange={(e) => {
                        setSettingsRewardPerAdBdt(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="setting-min-withdraw"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      সর্বনিম্ন উত্তোলন সীমা — টাকা (৳)
                    </label>
                    <input
                      id="setting-min-withdraw"
                      type="number"
                      min={1}
                      step="1"
                      value={settingsMinWithdraw}
                      onChange={(e) => {
                        setSettingsMinWithdraw(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setting-referral-reward"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      প্রতি সফল রেফার বোনাস — টাকা (৳)
                    </label>
                    <input
                      id="setting-referral-reward"
                      type="number"
                      min={0}
                      step="0.01"
                      value={settingsReferralRewardBdt}
                      onChange={(e) => {
                        setSettingsReferralRewardBdt(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="setting-referral-ads"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      রেফার গণনার জন্য বিজ্ঞাপন শর্ত
                    </label>
                    <input
                      id="setting-referral-ads"
                      type="number"
                      min={0}
                      value={settingsReferralReqAds}
                      onChange={(e) => {
                        setSettingsReferralReqAds(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setting-referral-tasks"
                      className="block text-xs text-[#CBD5E1] mb-1.5"
                    >
                      রেফার গণনার জন্য টাস্ক শর্ত
                    </label>
                    <input
                      id="setting-referral-tasks"
                      type="number"
                      min={0}
                      value={settingsReferralReqTasks}
                      onChange={(e) => {
                        setSettingsReferralReqTasks(e.target.value);
                        setSettingsSavedMsg(null);
                        setSettingsErrorMsg(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC]"
                    />
                  </div>
                </div>

                {settingsErrorMsg && (
                  <p className="text-xs text-[#F87171]" role="alert">
                    {settingsErrorMsg}
                  </p>
                )}

                {settingsSavedMsg && (
                  <p className="text-xs text-[#34D399]" role="status">
                    {settingsSavedMsg}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>সেটিংস সেভ করুন</span>
                </button>
              </form>

              {/* Admin PIN / Password Change Card */}
              <form
                onSubmit={handleAdminChangePin}
                className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-[#121620]/95 to-[#0B0E14]/95 border border-[#D4AF37]/25 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4 text-[#F3D37A]" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[#F8FAFC]">
                      অ্যাডমিন পিন পরিবর্তন করুন
                    </h2>
                    <p className="text-xs text-[#94A3B8]">
                      প্যানেল আনলক করার গোপন পাসওয়ার্ড আপডেট করুন
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-current-pin"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    বর্তমান পিন
                  </label>
                  <input
                    id="admin-current-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    value={currentPinInput}
                    onChange={(e) => {
                      setCurrentPinInput(e.target.value);
                      setPinChangeError(null);
                      setPinChangeMsg(null);
                    }}
                    placeholder="বর্তমান পিন লিখুন"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-new-pin"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    নতুন পিন (কমপক্ষে ৪ ডিজিট)
                  </label>
                  <input
                    id="admin-new-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    value={newPinInput}
                    onChange={(e) => {
                      setNewPinInput(e.target.value);
                      setPinChangeError(null);
                      setPinChangeMsg(null);
                    }}
                    placeholder="নতুন পিন লিখুন"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-confirm-pin"
                    className="block text-xs text-[#CBD5E1] mb-1.5"
                  >
                    নতুন পিন নিশ্চিত করুন
                  </label>
                  <input
                    id="admin-confirm-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    value={confirmPinInput}
                    onChange={(e) => {
                      setConfirmPinInput(e.target.value);
                      setPinChangeError(null);
                      setPinChangeMsg(null);
                    }}
                    placeholder="আবার নতুন পিন লিখুন"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>

                {pinChangeError && (
                  <p className="text-xs text-[#F87171]" role="alert">
                    {pinChangeError}
                  </p>
                )}

                {pinChangeMsg && (
                  <p className="text-xs text-[#34D399]" role="status">
                    {pinChangeMsg}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.13] border border-[#D4AF37]/40 text-[#F6DC8C] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>পিন পরিবর্তন করুন</span>
                </button>
              </form>
            </div>
          )}

          {/* ADMIN TAB 3: WITHDRAW REQUESTS */}
          {adminTab === 'withdraws' && (
            <div className="rounded-3xl bg-[#0B0F16]/90 border border-white/[0.08] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  উত্তোলনের অনুরোধসমূহ
                </h2>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#07090C]/80 border border-white/[0.07]">
                  {(
                    [
                      { key: 'all', label: 'সব' },
                      { key: 'প্রক্রিয়াধীন', label: 'অপেক্ষমাণ' },
                      { key: 'সম্পন্ন', label: 'সম্পন্ন' },
                      { key: 'বাতিল', label: 'বাতিল' },
                    ] as { key: AdminWithdrawFilter; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setAdminWithdrawFilter(f.key)}
                      className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        adminWithdrawFilter === f.key
                          ? 'bg-[#171C26] text-[#F8FAFC]'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAdminWithdrawals.length === 0 ? (
                <p className="py-8 text-center text-xs sm:text-sm text-[#94A3B8]">
                  এই বিভাগে কোনো উত্তোলনের অনুরোধ নেই।
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredAdminWithdrawals.map((req) => (
                    <div
                      key={req.id}
                      className="py-4 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                          {req.user_name}{' '}
                          <span className="text-xs font-normal text-[#94A3B8]">
                            ({req.username || req.user_id})
                          </span>
                        </p>
                        <p className="text-xs text-[#CBD5E1] font-mono">
                          {methodConfigs[req.method].label} · {req.account}
                        </p>
                        <p className="text-xs text-[#94A3B8] font-mono tabular-nums">
                          {req.id} · ৳{formatBdt(req.amount_bdt)} · {req.timestamp}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {req.status === 'প্রক্রিয়াধীন' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdminWithdrawAction(req, 'সম্পন্ন')}
                              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>অনুমোদন</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminWithdrawAction(req, 'বাতিল')}
                              className="min-h-[40px] px-3.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-[#F87171] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>বাতিল</span>
                            </button>
                          </>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              req.status === 'সম্পন্ন'
                                ? 'text-[#34D399]'
                                : 'text-[#F87171]'
                            }`}
                          >
                            {req.status === 'সম্পন্ন' ? (
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <X className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>{req.status}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ADMIN TAB 4: USERS CONTROL */}
          {adminTab === 'users' && (
            <div className="rounded-3xl bg-[#0B0F16]/90 border border-white/[0.08] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  ইউজার কন্ট্রোল
                </h2>
                <div className="relative w-full sm:w-72">
                  <Search
                    className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="ইউজারনেম বা আইডি দিয়ে খুঁজুন..."
                    className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-xs text-[#F8FAFC] placeholder:text-[#475569]"
                  />
                </div>
              </div>

              {filteredAdminUsers.length === 0 ? (
                <p className="py-8 text-center text-xs sm:text-sm text-[#94A3B8]">
                  কোনো ইউজার পাওয়া যায়নি।
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredAdminUsers.map((u) => {
                    const deltaVal = balanceDeltaByUser[u.id] ?? '5.00';
                    return (
                      <div
                        key={u.id}
                        className="py-4 first:pt-1 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                              {u.display_name}
                            </p>
                            <span
                              className={`text-[11px] font-medium ${
                                u.is_banned ? 'text-[#F87171]' : 'text-[#34D399]'
                              }`}
                            >
                              · {u.is_banned ? 'ব্যানড' : 'সক্রিয়'}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8] font-mono truncate mt-0.5">
                            {u.username || 'নো ইউজারনেম'} · ID: {u.telegram_id}
                          </p>
                          <p className="text-xs text-[#F3D37A] font-mono tabular-nums mt-1">
                            ব্যালেন্স: ৳{formatBdt(u.balance_bdt)} · বিজ্ঞাপন {u.ads_watched} · টাস্ক{' '}
                            {u.tasks_completed}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={0.01}
                            step="0.50"
                            value={deltaVal}
                            onChange={(e) =>
                              setBalanceDeltaByUser((prev) => ({
                                ...prev,
                                [u.id]: e.target.value,
                              }))
                            }
                            aria-label="টাকার পরিমাণ"
                            className="w-20 min-h-[40px] px-2.5 rounded-lg bg-[#07090C] border border-white/[0.1] text-xs font-mono tabular-nums text-[#F8FAFC]"
                          />
                          <button
                            type="button"
                            onClick={() => handleAdminAdjustBalance(u, 1)}
                            className="min-h-[40px] px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[#34D399] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>যোগ (৳)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminAdjustBalance(u, -1)}
                            className="min-h-[40px] px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[#F3D37A] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>কাটুন (৳)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminToggleBan(u)}
                            className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                              u.is_banned
                                ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-[#04120C]'
                                : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/30 text-[#F87171]'
                            }`}
                          >
                            {u.is_banned ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>আনব্যান</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>ব্যান</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ============================================================================
  // MAIN USER MINI APP VIEW
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#05070A] text-[#F8FAFC] relative overflow-x-hidden pb-24">
      {/* Velvety luxury obsidian, champagne-gold & emerald ambient lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-44 left-1/2 -translate-x-1/2 w-[780px] h-[380px] rounded-full blur-3xl opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(235,193,88,0.22) 0%, rgba(16,185,129,0.09) 52%, transparent 74%)',
          }}
        />
        <div
          className="absolute -bottom-32 -right-24 w-[420px] h-[320px] rounded-full blur-3xl opacity-25"
          style={{
            background:
              'radial-gradient(circle, rgba(16,185,129,0.2) 0%, rgba(212,175,55,0.06) 55%, transparent 75%)',
          }}
        />
      </div>

      {/* Compact Sticky Top Bar — Tapping the Logo/Header Title 5 times opens Admin PIN Modal */}
      <header className="sticky top-0 z-30 h-14 bg-[#06080C]/88 backdrop-blur-2xl border-b border-[#D4AF37]/15">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleSecretHeaderTap}
            aria-label="Money Market ব্যবহারকারীর তথ্য"
            className="flex items-center gap-3 min-w-0 text-left select-none cursor-pointer focus:outline-none"
          >
            <div className="relative w-9 h-9 rounded-full shrink-0 overflow-hidden border border-[#E5C158]/55 bg-gradient-to-br from-[#1B202B] to-[#0B0E14] shadow-[0_0_16px_rgba(212,175,55,0.18)] flex items-center justify-center">
              {tgUser?.photo_url && !avatarFailed ? (
                <img
                  src={tgUser.photo_url}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-4 h-4 text-[#F3D37A]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#F8FAFC] truncate">
                  {displayName}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] truncate">
                {userHandle} · <span className="text-[#E5C158] font-medium">Money Market</span>
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={switchToWithdraw}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#171C26] to-[#10141C] hover:from-[#1D2430] hover:to-[#141923] border border-[#D4AF37]/40 text-xs font-semibold text-[#F6DC8C] flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_4px_16px_rgba(0,0,0,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C158]"
          >
            <Wallet className="w-3.5 h-3.5 text-[#E5C158]" aria-hidden="true" />
            <span>উত্তোলন</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#E5C158]" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Banned State Banner (still permits 5-tap Admin unlock on header) */}
      {isBanned ? (
        <main className="relative z-10 max-w-lg mx-auto px-4 pt-12">
          <div className="rounded-3xl bg-[#0D1117]/95 border border-red-500/30 p-6 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#F87171]">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-semibold text-[#F8FAFC]">
              অ্যাকাউন্ট সাময়িকভাবে স্থগিত
            </h1>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              নীতিমালা লঙ্ঘনের কারণে আপনার অ্যাকাউন্টটি সাময়িকভাবে সীমাবদ্ধ করা হয়েছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।
            </p>
          </div>
        </main>
      ) : (
        <main className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Live Balance Vault Card (Taka-only) */}
            <section
              aria-label="ওয়ালেট ব্যালেন্স"
              className="lg:col-span-5 lg:sticky lg:top-20"
            >
              <div
                className="relative rounded-3xl backdrop-blur-2xl border border-[#D4AF37]/30 p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden"
                style={{
                  background:
                    'linear-gradient(135deg, #161B26 0%, #0D1118 50%, #091512 100%)',
                }}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#F6DC8C]/70 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-14 -bottom-14 w-44 h-44 rounded-full blur-2xl opacity-30"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(16,185,129,0.45), transparent 70%)',
                  }}
                />

                <div className="flex items-start justify-between gap-4 relative">
                  <div>
                    <p className="text-xs font-medium text-[#CBD5E1]">
                      Money Market · বর্তমান ব্যালেন্স
                    </p>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono tabular-nums text-3xl sm:text-4xl font-semibold tracking-tight text-[#FFFFFF]">
                        ৳ {formatBdt(balanceBdt)}
                      </span>
                      <span className="text-sm font-semibold text-[#F3D37A]">টাকা</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={switchToWithdraw}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-xs font-bold hover:brightness-105 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_20px_rgba(223,180,69,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6DC8C]"
                  >
                    টাকা তুলুন
                  </button>
                </div>

                <div className="mt-4 pt-4 border-t border-white/[0.08] flex items-center justify-between gap-4 relative">
                  <div>
                    <p className="text-xs text-[#94A3B8]">আজকের আয়</p>
                    <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-[#34D399]">
                      +৳ {formatBdt(todayEarnedBdt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#94A3B8]">সর্বমোট আয়</p>
                    <p className="mt-0.5 font-mono tabular-nums text-sm font-medium text-[#F3D37A]">
                      ৳ {formatBdt(lifetimeEarnedBdt)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8] relative">
                  <span className="font-mono tabular-nums">
                    প্রতি বিজ্ঞাপন: ৳{formatBdt(adRewardBdt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    প্রতি সফল রেফার: ৳{formatBdt(referralRewardBdt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">≈ ${usdtEstimate.toFixed(2)} USDT</span>
                </div>
              </div>

              {/* Desktop Summary */}
              <div className="hidden lg:block mt-4 rounded-2xl bg-[#0B0F16]/85 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] p-5">
                <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                  <span>দৈনিক বিজ্ঞাপন কোটা</span>
                  <span className="font-mono tabular-nums text-[#F8FAFC]">
                    {adsWatched} / {dailyAdLimit}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#10B981] transition-all duration-300"
                    style={{ width: `${adProgressPercent}%` }}
                  />
                </div>
                <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#94A3B8]">
                  <span>সম্পন্ন টাস্ক</span>
                  <span className="font-mono tabular-nums text-[#34D399]">
                    {taskCounts.verified} / {taskCounts.all} সম্পন্ন
                  </span>
                </div>
              </div>
            </section>

            {/* Main Tab Workspace */}
            <section className="lg:col-span-7 min-w-0">
              <AnimatePresence mode="wait">
                {/* TAB 1: বিজ্ঞাপন (ADS) */}
                {activeTab === 'ads' && (
                  <motion.div
                    key="ads"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-5"
                  >
                    <div className="relative rounded-3xl bg-gradient-to-br from-[#121620]/95 via-[#0C1017]/95 to-[#0A1312]/95 backdrop-blur-2xl border border-white/[0.1] shadow-[0_18px_45px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] p-5 sm:p-6 overflow-hidden">
                      <div
                        aria-hidden="true"
                        className="absolute -right-12 -top-12 w-44 h-44 rounded-full blur-2xl opacity-30 pointer-events-none"
                        style={{
                          background:
                            'radial-gradient(circle, rgba(243,211,122,0.42), transparent 70%)',
                        }}
                      />

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-[#F3D37A]">
                          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>দৈনিক বিজ্ঞাপন পুরস্কার</span>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[#CBD5E1]">
                          {adsWatched}/{dailyAdLimit} আজকে
                        </span>
                      </div>

                      <h1 className="mt-2.5 text-xl sm:text-2xl font-semibold text-[#F8FAFC] tracking-tight text-balance">
                        বিজ্ঞাপন দেখুন ও টাকা আয় করুন
                      </h1>
                      <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                        প্রতিটি বিজ্ঞাপন সম্পূর্ণ ১৫ সেকেন্ড দেখলে সরাসরি আপনার ওয়ালেটে ৳{formatBdt(adRewardBdt)} যোগ হবে।
                      </p>

                      <div className="mt-5 pt-4 border-t border-white/[0.08]">
                        <div className="flex items-center justify-between gap-4 text-sm">
                          <span className="text-[#CBD5E1]">প্রতি বিজ্ঞাপনে আয়</span>
                          <span className="font-mono tabular-nums font-semibold text-[#34D399]">
                            +৳{formatBdt(adRewardBdt)}
                          </span>
                        </div>

                        <div className="mt-3">
                          <div className="flex items-center justify-between text-xs text-[#94A3B8] mb-1.5">
                            <span>দৈনিক অগ্রগতি</span>
                            <span className="font-mono tabular-nums text-[#F8FAFC]">
                              {adsWatched} / {dailyAdLimit} দেখা হয়েছে ({adProgressPercent}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#10B981] transition-all duration-300"
                              style={{ width: `${adProgressPercent}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {adEarlyNotice && (
                        <p className="mt-3 text-xs text-[#FBBF24]" role="status">
                          {adEarlyNotice}
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={handleOpenAdModal}
                        disabled={adsWatched >= dailyAdLimit}
                        className={`mt-5 w-full min-h-[48px] px-5 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6DC8C] ${
                          adsWatched >= dailyAdLimit
                            ? 'bg-white/[0.06] text-[#64748B] cursor-not-allowed'
                            : 'bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] hover:brightness-105 active:scale-[0.985] shadow-[0_10px_28px_rgba(223,180,69,0.25)]'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>
                          {adsWatched >= dailyAdLimit
                            ? `আজকের কোটা পূর্ণ হয়েছে (${dailyAdLimit}/${dailyAdLimit})`
                            : `বিজ্ঞাপন দেখুন (+৳${formatBdt(adRewardBdt)})`}
                        </span>
                      </button>
                    </div>

                    {/* Recent Earning Log */}
                    <div className="rounded-3xl bg-[#0B0F16]/90 backdrop-blur-xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h2 className="text-base font-semibold text-[#F8FAFC]">
                          সাম্প্রতিক আয়ের তালিকা
                        </h2>
                        <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                          {earningLogs.length} টি
                        </span>
                      </div>

                      {earningLogs.length === 0 ? (
                        <p className="py-6 text-center text-xs sm:text-sm text-[#94A3B8]">
                          এখনো কোনো আয়ের রেকর্ড নেই।
                        </p>
                      ) : (
                        <div className="divide-y divide-white/[0.06]">
                          {earningLogs.slice(0, 6).map((item) => (
                            <div
                              key={item.id}
                              className="py-3.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center shrink-0">
                                  {item.source === 'বিজ্ঞাপন আয়' && (
                                    <Play className="w-4 h-4 text-[#E5C158]" aria-hidden="true" />
                                  )}
                                  {item.source === 'চ্যানেল টাস্ক' && (
                                    <Send className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                                  )}
                                  {item.source === 'রেফারেল বোনাস' && (
                                    <Gift className="w-4 h-4 text-[#E5C158]" aria-hidden="true" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#F1F5F9] truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-xs text-[#94A3B8] truncate">
                                    {item.source} · {item.timestamp}
                                  </p>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <p className="font-mono tabular-nums text-sm font-semibold text-[#34D399]">
                                  +৳{formatBdt(item.amountBdt)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* TAB 2: টাস্ক (TASKS) */}
                {activeTab === 'tasks' && (
                  <motion.div
                    key="tasks"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-4"
                  >
                    <div className="rounded-3xl bg-gradient-to-br from-[#111620]/95 to-[#0B0E14]/95 backdrop-blur-xl border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] p-5 sm:p-6">
                      <div>
                        <h1 className="text-xl font-semibold text-[#F8FAFC] tracking-tight">
                          চ্যানেল ও গ্রুপ টাস্ক
                        </h1>
                        <p className="mt-1 text-xs text-[#94A3B8]">
                          টেলিগ্রাম চ্যানেল বা গ্রুপে যুক্ত হয়ে ভেরিফাই করলে সাথে সাথে টাকা পাবেন।
                        </p>
                      </div>

                      <div
                        role="tablist"
                        aria-label="টাস্ক ফিল্টার"
                        className="mt-4 grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#07090C]/80 border border-white/[0.07]"
                      >
                        {(
                          [
                            { key: 'all', label: `সব (${taskCounts.all})` },
                            { key: 'channel', label: `চ্যানেল (${taskCounts.channel})` },
                            { key: 'group', label: `গ্রুপ (${taskCounts.group})` },
                            { key: 'verified', label: `সম্পন্ন (${taskCounts.verified})` },
                          ] as { key: TaskFilter; label: string }[]
                        ).map((tab) => {
                          const isActive = taskFilter === tab.key;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              onClick={() => setTaskFilter(tab.key)}
                              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                                isActive
                                  ? 'bg-[#171C26] text-[#F8FAFC] border border-white/[0.1]'
                                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {filteredTasks.length === 0 ? (
                      <div className="rounded-2xl bg-[#0D1117]/80 border border-white/[0.08] p-8 text-center">
                        <p className="text-sm text-[#94A3B8]">
                          বর্তমানে কোনো সক্রিয় টাস্ক নেই। নতুন চ্যানেল বা গ্রুপ যুক্ত হলে এখানে দেখাবে।
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredTasks.map((task) => {
                          const isVerifying = verifyingTaskId === task.id;
                          const needsJoinPrompt = taskPromptId === task.id;

                          return (
                            <div
                              key={task.id}
                              className="rounded-2xl bg-[#0D1117]/90 backdrop-blur-xl border border-white/[0.08] p-4 sm:p-5 transition-colors hover:border-white/[0.14]"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 min-w-0">
                                  <div
                                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                                      task.verified
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-[#34D399]'
                                        : 'bg-[#131822] border-white/[0.08] text-[#E5C158]'
                                    }`}
                                  >
                                    <Send className="w-5 h-5" aria-hidden="true" />
                                  </div>
                                  <div className="min-w-0">
                                    <h2 className="text-sm sm:text-base font-semibold text-[#F8FAFC] truncate">
                                      {task.name}
                                    </h2>
                                    <p className="text-xs text-[#94A3B8] truncate">
                                      {task.handle} · {task.category === 'channel' ? 'চ্যানেল' : 'গ্রুপ'}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#F3D785]">
                                  <Coins className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                                  <span className="font-mono tabular-nums text-xs font-semibold whitespace-nowrap">
                                    +৳{formatBdt(task.reward_bdt)}
                                  </span>
                                </div>
                              </div>

                              <p className="mt-2.5 text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                                {task.description}
                              </p>

                              {needsJoinPrompt && !task.verified && (
                                <p className="mt-2.5 text-xs text-[#FBBF24]" role="alert">
                                  প্রথমে &ldquo;{task.category === 'channel' ? 'চ্যানেলে যোগ দিন' : 'গ্রুপে যোগ দিন'}&rdquo; বাটনে চাপুন, তারপর ভেরিফাই করুন।
                                </p>
                              )}

                              <div className="mt-4 pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
                                {task.verified ? (
                                  <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#34D399]">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>ভেরিফায়েড ও যুক্ত হয়েছে (+৳{formatBdt(task.reward_bdt)})</span>
                                  </div>
                                ) : (
                                  <>
                                    <a
                                      href={task.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => handleVisitTask(task.id)}
                                      className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-xs sm:text-sm font-medium text-[#F8FAFC] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
                                    >
                                      <span>
                                        {task.visited
                                          ? 'টেলিগ্রামে খোলা হয়েছে'
                                          : task.category === 'channel'
                                          ? 'চ্যানেলে যোগ দিন'
                                          : 'গ্রুপে যোগ দিন'}
                                      </span>
                                      <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                                    </a>

                                    <button
                                      type="button"
                                      onClick={() => handleVerifyTask(task)}
                                      disabled={isVerifying}
                                      className={`flex-1 min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#10B981] ${
                                        task.visited
                                          ? 'bg-emerald-500 hover:bg-emerald-400 text-[#04120C] active:scale-[0.985]'
                                          : 'bg-[#171D26] hover:bg-[#1E2633] text-[#CBD5E1] border border-white/[0.08]'
                                      }`}
                                    >
                                      {isVerifying ? (
                                        <>
                                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                          <span>যাচাই হচ্ছে...</span>
                                        </>
                                      ) : (
                                        <>
                                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                                          <span>ভেরিফাই করুন</span>
                                        </>
                                      )}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* TAB 3: রেফার (REFER) */}
                {activeTab === 'refer' && (
                  <motion.div
                    key="refer"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-5"
                  >
                    <div className="rounded-3xl bg-gradient-to-br from-[#121620]/95 via-[#0C1017]/95 to-[#0A1312]/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_18px_45px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] p-5 sm:p-6">
                      <h1 className="text-xl sm:text-2xl font-semibold text-[#F8FAFC] tracking-tight text-balance">
                        বন্ধুদের আমন্ত্রণ জানান, প্রতি সফল রেফারে ৳{formatBdt(referralRewardBdt)} পান
                      </h1>
                      <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                        আপনার রেফারেল লিংকে যুক্ত হয়ে কেউ কমপক্ষে{' '}
                        <span className="text-[#F3D37A] font-semibold">
                          {referralRequiredAds}টি বিজ্ঞাপন
                        </span>{' '}
                        দেখলে এবং{' '}
                        <span className="text-[#F3D37A] font-semibold">
                          {referralRequiredTasks}টি টাস্ক
                        </span>{' '}
                        সম্পন্ন করলেই রেফারটি গণনা হবে ও সাথে সাথে পাবেন{' '}
                        <span className="text-[#34D399] font-semibold">
                          ৳{formatBdt(referralRewardBdt)}
                        </span>
                        ।
                      </p>

                      {/* Qualification Requirements Summary */}
                      <div className="mt-4 rounded-2xl bg-[#07090C]/80 border border-[#D4AF37]/25 p-4 space-y-2">
                        <p className="text-xs font-semibold text-[#F3D37A]">
                          রেফার গণনার শর্তাবলি (প্রতি রেফার ৳{formatBdt(referralRewardBdt)}):
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#CBD5E1]">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                            <span>
                              আমন্ত্রিত বন্ধুকে <strong className="text-[#F8FAFC]">{referralRequiredAds}টি বিজ্ঞাপন</strong> দেখতে হবে
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                            <span>
                              আমন্ত্রিত বন্ধুকে <strong className="text-[#F8FAFC]">{referralRequiredTasks}টি টাস্ক</strong> সম্পন্ন করতে হবে
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-2 border-y border-white/[0.07] py-4">
                        <div className="pr-4">
                          <p className="text-xs text-[#94A3B8]">সফল রেফারেল</p>
                          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#F8FAFC]">
                            {qualifiedReferralsCount}
                          </p>
                          <p className="mt-0.5 text-xs text-[#94A3B8]">
                            অপেক্ষমাণ: {pendingReferralsCount} জন
                          </p>
                        </div>
                        <div className="pl-4 border-l border-white/[0.07]">
                          <p className="text-xs text-[#94A3B8]">মোট রেফার আয়</p>
                          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#34D399]">
                            ৳ {formatBdt(referralBonusBdt)}
                          </p>
                          <p className="mt-0.5 font-mono tabular-nums text-xs text-[#94A3B8]">
                            প্রতি সফল রেফারে ৳{formatBdt(referralRewardBdt)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-5 space-y-3">
                        <div>
                          <label className="block text-xs text-[#94A3B8] mb-1.5">
                            আপনার রেফারেল কোড
                          </label>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#07090C]/90 border border-white/[0.09] flex items-center font-mono text-sm font-semibold text-[#E5C158] tracking-wider truncate">
                              {referralCode}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(referralCode, 'code')}
                              className="min-h-[46px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
                            >
                              {copiedTarget === 'code' ? (
                                <>
                                  <Check className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                                  <span className="text-[#34D399]">কপি হয়েছে</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                                  <span>কোড কপি</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-[#94A3B8] mb-1.5">
                            টেলিগ্রাম ইনভাইট লিংক (@{BOT_USERNAME})
                          </label>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#07090C]/90 border border-white/[0.09] font-mono text-xs text-[#CBD5E1] truncate flex items-center">
                              {telegramInviteLink}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(telegramInviteLink, 'link')}
                              className="min-h-[46px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
                            >
                              {copiedTarget === 'link' ? (
                                <>
                                  <Check className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                                  <span className="text-[#34D399]">কপি হয়েছে</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                                  <span>কপি</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-[#94A3B8] mb-1.5">
                            সরাসরি ওয়েব ইনভাইট লিংক
                          </label>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#07090C]/90 border border-white/[0.09] font-mono text-xs text-[#CBD5E1] truncate flex items-center">
                              {webInviteLink}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(webInviteLink, 'weblink')}
                              className="min-h-[46px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
                            >
                              {copiedTarget === 'weblink' ? (
                                <>
                                  <Check className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                                  <span className="text-[#34D399]">কপি হয়েছে</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                                  <span>কপি</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(telegramInviteLink, 'link')}
                            className="min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer shadow-[0_10px_28px_rgba(223,180,69,0.22)] focus-visible:outline-2 focus-visible:outline-[#F6DC8C]"
                          >
                            {copiedTarget === 'link' ? (
                              <>
                                <Check className="w-4 h-4" aria-hidden="true" />
                                <span>ইনভাইট লিংক কপি হয়েছে!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4" aria-hidden="true" />
                                <span>ইনভাইট লিংক কপি করুন</span>
                              </>
                            )}
                          </button>

                          <a
                            href={telegramShareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[#34D399] text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#10B981]"
                          >
                            <Share2 className="w-4 h-4" aria-hidden="true" />
                            <span>টেলিগ্রামে শেয়ার করুন</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-3xl bg-[#0D1117]/85 backdrop-blur-xl border border-white/[0.08] p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h2 className="text-base font-semibold text-[#F8FAFC]">
                          আমন্ত্রিত বন্ধুদের তালিকা
                        </h2>
                        <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                          মোট {invitedFriends.length} জন (সফল {qualifiedReferralsCount})
                        </span>
                      </div>

                      {invitedFriends.length === 0 ? (
                        <p className="py-6 text-center text-xs sm:text-sm text-[#94A3B8]">
                          এখনো কেউ আপনার রেফারেল লিংকে যুক্ত হয়নি। আপনার লিংক শেয়ার করে আয় শুরু করুন।
                        </p>
                      ) : (
                        <div className="divide-y divide-white/[0.06]">
                          {invitedFriends.map((friend) => {
                            const progress = calculateReferralProgress(
                              friend.ads_watched,
                              friend.tasks_completed,
                              referralRequiredAds,
                              referralRequiredTasks
                            );
                            const isPaid = friend.referral_credited || progress.qualified;
                            return (
                              <div
                                key={friend.id}
                                className="py-3.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#F1F5F9] truncate">
                                    {friend.display_name}{' '}
                                    {friend.username ? `(${friend.username})` : ''}
                                  </p>
                                  <p className="text-xs text-[#94A3B8] font-mono tabular-nums">
                                    বিজ্ঞাপন {progress.adsDone}/{referralRequiredAds} · টাস্ক{' '}
                                    {progress.tasksDone}/{referralRequiredTasks}
                                  </p>
                                </div>
                                <span
                                  className={`font-mono tabular-nums text-xs sm:text-sm font-semibold shrink-0 ${
                                    isPaid ? 'text-[#34D399]' : 'text-[#E5C158]'
                                  }`}
                                >
                                  {isPaid ? `+৳${formatBdt(referralRewardBdt)}` : 'অপেক্ষমাণ'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* TAB 4: উত্তোলন (WITHDRAW) */}
                {activeTab === 'withdraw' && (
                  <motion.div
                    key="withdraw"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-5"
                  >
                    <div className="rounded-3xl bg-gradient-to-br from-[#111620]/95 to-[#0B0E14]/95 backdrop-blur-xl border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] p-5 sm:p-6">
                      <h1 className="text-xl font-semibold text-[#F8FAFC] tracking-tight">
                        টাকা উত্তোলন করুন
                      </h1>
                      <p className="mt-1 text-xs text-[#94A3B8]">
                        পছন্দের পেমেন্ট মাধ্যম নির্বাচন করে আপনার অ্যাকাউন্ট তথ্য দিন।
                      </p>

                      <div
                        role="tablist"
                        aria-label="পেমেন্ট মাধ্যম"
                        className="mt-4 grid grid-cols-3 gap-2"
                      >
                        {(['bkash', 'nagad', 'binance'] as WithdrawMethod[]).map((method) => {
                          const cfg = methodConfigs[method];
                          const isActive = withdrawMethod === method;
                          return (
                            <button
                              key={method}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              onClick={() => {
                                setWithdrawMethod(method);
                                setWithdrawError(null);
                                setSubmittedWithdrawal(null);
                              }}
                              className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                                isActive
                                  ? 'bg-gradient-to-br from-[#1C212C] to-[#12161E] border-[#E5C158]/70 text-[#F8FAFC] shadow-[0_0_0_1px_rgba(229,193,88,0.22)]'
                                  : 'bg-[#07090D]/80 border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-white/[0.16]'
                              }`}
                            >
                              <span className="block text-sm font-semibold">{cfg.label}</span>
                              <span className="block text-[11px] text-[#94A3B8] truncate">
                                {cfg.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {submittedWithdrawal ? (
                        <div className="mt-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5">
                          <div className="flex items-start gap-3">
                            <CheckCircle2
                              className="w-6 h-6 text-[#34D399] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <h2 className="text-base font-semibold text-[#F8FAFC]">
                                উত্তোলনের আবেদন সফল হয়েছে
                              </h2>
                              <p className="mt-1 text-xs text-[#CBD5E1] leading-relaxed">
                                {methodConfigs[submittedWithdrawal.method].label}-এর মাধ্যমে আপনার পেমেন্টটি প্রক্রিয়াধীন রয়েছে এবং সাধারণত ৫–১৫ মিনিটের মধ্যে পৌঁছে যায়।
                              </p>

                              <div className="mt-4 pt-3 border-t border-emerald-500/20 space-y-1.5 text-xs">
                                <div className="flex justify-between">
                                  <span className="text-[#94A3B8]">রেফারেন্স আইডি</span>
                                  <span className="font-mono text-[#F8FAFC]">
                                    {submittedWithdrawal.id}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[#94A3B8]">অ্যাকাউন্ট</span>
                                  <span className="font-mono text-[#F8FAFC]">
                                    {maskAccount(submittedWithdrawal.method, submittedWithdrawal.account)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[#94A3B8]">পরিমাণ</span>
                                  <span className="font-mono tabular-nums font-semibold text-[#34D399]">
                                    ৳{formatBdt(submittedWithdrawal.amount_bdt)}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setSubmittedWithdrawal(null)}
                                className="mt-4 min-h-[44px] w-full px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                নতুন আবেদন করুন
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitWithdrawal} className="mt-5 space-y-4">
                          <div>
                            <label
                              htmlFor="withdraw-account"
                              className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
                            >
                              {activeMethodCfg.accountLabel}
                            </label>
                            <input
                              id="withdraw-account"
                              type="text"
                              value={withdrawAccount}
                              onChange={(e) => {
                                setWithdrawAccount(e.target.value);
                                setWithdrawError(null);
                              }}
                              placeholder={activeMethodCfg.placeholder}
                              className="w-full min-h-[48px] px-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono text-[#F8FAFC] placeholder:text-[#475569]"
                            />
                            <p className="mt-1.5 text-xs text-[#94A3B8]">
                              {activeMethodCfg.hint}
                            </p>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label
                                htmlFor="withdraw-amount"
                                className="text-xs font-medium text-[#CBD5E1]"
                              >
                                টাকার পরিমাণ (BDT)
                              </label>
                              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                                উত্তোলনযোগ্য: ৳{formatBdt(balanceBdt)}
                              </span>
                            </div>

                            <div className="relative">
                              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm text-[#94A3B8]">
                                ৳
                              </span>
                              <input
                                id="withdraw-amount"
                                type="number"
                                min={activeMethodCfg.minBdt}
                                step="1"
                                value={withdrawAmountBdt}
                                onChange={(e) => {
                                  setWithdrawAmountBdt(e.target.value);
                                  setWithdrawError(null);
                                }}
                                placeholder={String(activeMethodCfg.minBdt)}
                                className="w-full min-h-[48px] pl-9 pr-4 rounded-xl bg-[#07090C]/90 border border-white/[0.1] focus:border-[#D4AF37] focus:outline-none text-sm font-mono tabular-nums text-[#F8FAFC] placeholder:text-[#475569]"
                              />
                            </div>

                            <div className="mt-2.5 flex items-center gap-2">
                              {[activeMethodCfg.minBdt, 500, 1000]
                                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                                .map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => {
                                      setWithdrawAmountBdt(String(preset));
                                      setWithdrawError(null);
                                    }}
                                    className="min-h-[38px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-mono tabular-nums text-[#CBD5E1] transition-colors cursor-pointer"
                                  >
                                    ৳{preset}
                                  </button>
                                ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setWithdrawAmountBdt(String(roundBdt(balanceBdt)));
                                  setWithdrawError(null);
                                }}
                                className="min-h-[38px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#E5C158] transition-colors cursor-pointer"
                              >
                                সবটুকু
                              </button>
                            </div>

                            <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
                              <span>
                                সর্বনিম্ন সীমা:{' '}
                                <strong className="text-[#CBD5E1] font-mono tabular-nums">
                                  ৳{formatBdt(activeMethodCfg.minBdt)}
                                </strong>
                              </span>
                              <span className="font-mono tabular-nums text-[#E5C158]">
                                প্রাপ্য পরিমাণ: ৳
                                {formatBdt(
                                  Number.isFinite(parsedAmountBdt) && parsedAmountBdt > 0
                                    ? parsedAmountBdt
                                    : 0
                                )}
                              </span>
                            </div>
                          </div>

                          {withdrawError && (
                            <p className="text-xs text-[#F87171]" role="alert">
                              {withdrawError}
                            </p>
                          )}

                          <button
                            type="submit"
                            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer shadow-[0_10px_28px_rgba(223,180,69,0.24)] focus-visible:outline-2 focus-visible:outline-[#F6DC8C]"
                          >
                            উত্তোলনের আবেদন করুন
                          </button>
                        </form>
                      )}
                    </div>

                    {/* Withdrawal Status History */}
                    <div className="rounded-3xl bg-[#0B0F16]/90 backdrop-blur-xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h2 className="text-base font-semibold text-[#F8FAFC]">
                          উত্তোলনের ইতিহাস
                        </h2>
                        <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                          {withdrawals.length} টি লেনদেন
                        </span>
                      </div>

                      {withdrawals.length === 0 ? (
                        <p className="py-6 text-center text-xs sm:text-sm text-[#94A3B8]">
                          এখনো কোনো উত্তোলনের ইতিহাস নেই।
                        </p>
                      ) : (
                        <div className="divide-y divide-white/[0.06]">
                          {withdrawals.map((wd) => (
                            <div
                              key={wd.id}
                              className="py-3.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#F1F5F9] truncate">
                                  {methodConfigs[wd.method].label} · {maskAccount(wd.method, wd.account)}
                                </p>
                                <p className="text-xs text-[#94A3B8] truncate">
                                  {wd.id} · {wd.timestamp}
                                </p>
                              </div>

                              <div className="text-right shrink-0">
                                <p className="font-mono tabular-nums text-sm font-semibold text-[#F8FAFC]">
                                  ৳{formatBdt(wd.amount_bdt)}
                                </p>
                                <div
                                  className={`mt-0.5 inline-flex items-center gap-1 text-xs font-medium ${
                                    wd.status === 'সম্পন্ন'
                                      ? 'text-[#34D399]'
                                      : wd.status === 'বাতিল'
                                      ? 'text-[#F87171]'
                                      : 'text-[#E5C158]'
                                  }`}
                                >
                                  {wd.status === 'সম্পন্ন' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : wd.status === 'বাতিল' ? (
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>{wd.status}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </div>
        </main>
      )}

      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label="প্রধান নেভিগেশন"
        className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#07090D]/92 backdrop-blur-2xl border-t border-[#D4AF37]/15"
      >
        <div className="max-w-5xl mx-auto h-full grid grid-cols-4 items-center px-2">
          {(
            [
              { key: 'ads', label: 'বিজ্ঞাপন', icon: Play },
              { key: 'tasks', label: 'টাস্ক', icon: Layers },
              { key: 'refer', label: 'রেফার', icon: Users },
              { key: 'withdraw', label: 'উত্তোলন', icon: Wallet },
            ] as { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                aria-current={isActive ? 'page' : undefined}
                className="relative h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#D4AF37]"
              >
                {isActive && (
                  <motion.span
                    layoutId="bottom-nav-indicator"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-0 w-11 h-0.5 rounded-full bg-gradient-to-r from-[#F6DC8C] to-[#10B981]"
                  />
                )}
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    isActive ? 'text-[#F3D37A]' : 'text-[#64748B]'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`text-[11px] font-medium tracking-tight whitespace-nowrap ${
                    isActive ? 'text-[#F8FAFC]' : 'text-[#64748B]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Hidden Admin PIN Modal */}
      <AnimatePresence>
        {pinModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pin-modal-title"
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm rounded-3xl bg-gradient-to-br from-[#121620] to-[#0B0E14] border border-[#D4AF37]/30 p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F3D37A]">
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  <span>অ্যাডমিন যাচাইকরণ</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  aria-label="বন্ধ করুন"
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#94A3B8] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <h2 id="pin-modal-title" className="mt-3 text-lg font-semibold text-[#F8FAFC]">
                গোপন পিন কোড লিখুন
              </h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Money Market অ্যাডমিন প্যানেল আনলক করতে গোপন পিন দিন।
              </p>

              <form onSubmit={handlePinSubmit} className="mt-4 space-y-3">
                <input
                  ref={pinInputRef}
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  aria-label="গোপন পিন কোড"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="••••"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#07090C] border border-white/[0.12] focus:border-[#E5C158] focus:outline-none text-center font-mono text-xl tracking-[0.4em] text-[#F8FAFC] placeholder:text-[#475569]"
                />

                {pinError && (
                  <p className="text-xs text-[#F87171] text-center" role="alert">
                    {pinError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold hover:brightness-105 cursor-pointer"
                >
                  আনলক করুন
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ad Countdown & Reward Modal (15 seconds) */}
      <AnimatePresence>
        {adModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ad-modal-title"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0E131B] border border-white/[0.1] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#E5C158]">
                  স্পনসরড বিজ্ঞাপন
                </span>
                <button
                  type="button"
                  onClick={handleCloseAdModal}
                  aria-label="বিজ্ঞাপন বন্ধ করুন"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#94A3B8] hover:text-[#F8FAFC] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#141A24] to-[#0B1211] border border-white/[0.08] p-5 text-center">
                {!adClaimed ? (
                  <>
                    <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
                      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                        <circle
                          cx="48"
                          cy="48"
                          r={circleRadius}
                          fill="none"
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth="5"
                        />
                        <circle
                          cx="48"
                          cy="48"
                          r={circleRadius}
                          fill="none"
                          stroke={adSecondsLeft === 0 ? '#10B981' : '#E5C158'}
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={circleCircumference}
                          strokeDashoffset={circleCircumference - countdownProgress}
                          className="transition-all duration-700 ease-out"
                        />
                      </svg>
                      <span className="absolute font-mono tabular-nums text-xl font-semibold text-[#F8FAFC]">
                        {adSecondsLeft > 0 ? `${adSecondsLeft}s` : 'প্রস্তুত'}
                      </span>
                    </div>

                    <h2
                      id="ad-modal-title"
                      className="mt-4 text-lg font-semibold text-[#F8FAFC]"
                    >
                      {adSecondsLeft > 0 ? 'বিজ্ঞাপন চলছে' : 'পুরস্কার আনলক হয়েছে'}
                    </h2>
                    <p className="mt-1 text-xs text-[#94A3B8] leading-relaxed">
                      {adSecondsLeft > 0
                        ? 'পুরস্কার সংগ্রহ করতে নির্ধারিত ১৫ সেকেন্ড পর্যন্ত অপেক্ষা করুন।'
                        : 'আপনার টাকা সংগ্রহ করার জন্য নিচের বাটনে চাপুন।'}
                    </p>
                  </>
                ) : (
                  <div className="py-4">
                    <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-[#34D399]">
                      <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <h2
                      id="ad-modal-title"
                      className="mt-4 text-lg font-semibold text-[#F8FAFC]"
                    >
                      +৳{formatBdt(adRewardBdt)} যুক্ত হয়েছে!
                    </h2>
                    <p className="mt-1 font-mono tabular-nums text-sm text-[#34D399]">
                      আপনার ওয়ালেট ব্যালেন্সে যোগ হয়েছে
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5">
                {!adClaimed ? (
                  <button
                    type="button"
                    disabled={adSecondsLeft > 0}
                    onClick={handleClaimAdReward}
                    className={`w-full min-h-[48px] px-5 py-3 rounded-xl font-semibold text-sm transition-all cursor-pointer ${
                      adSecondsLeft > 0
                        ? 'bg-white/[0.06] text-[#94A3B8] cursor-not-allowed'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-[#04120C] active:scale-[0.985]'
                    }`}
                  >
                    {adSecondsLeft > 0
                      ? `পুরস্কার আনলক হতে ${adSecondsLeft} সেকেন্ড বাকি...`
                      : `সংগ্রহ করুন +৳${formatBdt(adRewardBdt)}`}
                  </button>
                ) : (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAdModalOpen(false)}
                      className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-sm font-medium text-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      সম্পন্ন
                    </button>
                    {adsWatched < dailyAdLimit && (
                      <button
                        type="button"
                        onClick={handleOpenAdModal}
                        className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#F6DC8C] via-[#DFB445] to-[#C29224] text-[#07090C] text-sm font-semibold hover:brightness-105 transition-all cursor-pointer"
                      >
                        পরবর্তী বিজ্ঞাপন
                      </button>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
  }
