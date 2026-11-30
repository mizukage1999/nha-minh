// Điều hướng + kiểm tra trạng thái tài khoản trước khi vào ứng dụng.
import { UiPrefsProvider } from './lib/uiPrefs';
import { ReauthProvider } from './lib/reauth';
import { AuthProvider, useAuth } from './lib/auth';
import { configError } from './lib/supabase';
import { matchPath, Redirect, RouterProvider, useRouter } from './lib/router';
import { Layout, MenuPage, NAV, navAllowed } from './ui/Layout';
import { usePerms } from './lib/auth';
import { Loading, ToastProvider } from './ui/kit';
import { AcceptInvitePage, AuthLayout, BootstrapPage, ForgotPasswordPage, LoginPage, NoFamilyPage, ResetPasswordPage } from './pages/AuthPages';
import { MfaChallengePage, MfaRequiredPage } from './pages/MfaPages';
import { Dashboard } from './pages/Dashboard';

import { lazy, Suspense, type ComponentType } from 'react';

// Tải từng trang khi cần (điện thoại mở nhanh hơn: chỉ tải mã của trang đang xem).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function page<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType<any> })));
}
const PeoplePage = page(() => import('./pages/People'), 'PeoplePage');
const PersonDetailPage = page(() => import('./pages/PersonDetail'), 'PersonDetailPage');
const FamilyAccountsPage = page(() => import('./pages/FamilyAccounts'), 'FamilyAccountsPage');
const SecurityPage = page(() => import('./pages/Security'), 'SecurityPage');
const ActivityLogPage = page(() => import('./pages/AdminPages'), 'ActivityLogPage');
const BackupPage = page(() => import('./pages/AdminPages'), 'BackupPage');
const NotificationsPage = page(() => import('./pages/AdminPages'), 'NotificationsPage');
const SettingsPage = page(() => import('./pages/AdminPages'), 'SettingsPage');
const TrashPage = page(() => import('./pages/AdminPages'), 'TrashPage');
const FinancePage = page(() => import('./pages/Finance'), 'FinancePage');
const BillsPage = page(() => import('./pages/Bills'), 'BillsPage');
const ShoppingPage = page(() => import('./pages/Shopping'), 'ShoppingPage');
const AlbumPage = page(() => import('./pages/Album'), 'AlbumPage');
const BabyPage = page(() => import('./pages/Baby'), 'BabyPage');
const FamilyTreePage = page(() => import('./pages/FamilyTree'), 'FamilyTreePage');
const TimeCapsulePage = page(() => import('./pages/TimeCapsule'), 'TimeCapsulePage');
const CalendarPage = page(() => import('./pages/Calendar'), 'CalendarPage');
const TasksPage = page(() => import('./pages/Tasks'), 'TasksPage');
const HealthPage = page(() => import('./pages/Health'), 'HealthPage');
const DocumentsPage = page(() => import('./pages/Documents'), 'DocumentsPage');
const VaultPage = page(() => import('./pages/Vault'), 'VaultPage');
const HomePage = page(() => import('./pages/Home'), 'HomePage');
const NotebookPage = page(() => import('./pages/Notebook'), 'NotebookPage');
const InboxPage = page(() => import('./pages/Inbox'), 'InboxPage');
const AssistantPage = page(() => import('./pages/Assistant'), 'AssistantPage');
const InfoCardPage = page(() => import('./pages/InfoCard'), 'InfoCardPage');
const SearchPage = page(() => import('./pages/SystemPages'), 'SearchPage');
const PermissionsPage = page(() => import('./pages/Permissions'), 'PermissionsPage');
const SystemHealthPage = page(() => import('./pages/SystemPages'), 'SystemHealthPage');

const PUBLIC = ['/dang-nhap', '/quen-mat-khau'];

function Gate() {
  const { loading, session, me, aal } = useAuth();
  const { path } = useRouter();

  if (configError) return <AuthLayout title="Chưa cấu hình"><div className="alert error">{configError}</div></AuthLayout>;
  if (loading) return <Loading />;
  if (path === '/dat-lai-mat-khau') return <ResetPasswordPage />;
  if (!session) {
    if (path === '/quen-mat-khau') return <ForgotPasswordPage />;
    if (path !== '/dang-nhap') return <Redirect to="/dang-nhap" />;
    return <LoginPage />;
  }
  if (!me) return <Loading />;
  // Đã bật 2 lớp nhưng phiên mới ở mức 1 → bắt nhập mã.
  if (aal.next === 'aal2' && aal.current !== 'aal2') return <MfaChallengePage />;
  if (!me.membership) return me.can_bootstrap ? <BootstrapPage /> : <NoFamilyPage />;
  if (me.membership.status === 'invited') return <AcceptInvitePage />;
  // Quản trị bắt buộc có 2 lớp.
  if (['owner', 'admin', 'backup_admin'].includes(me.membership.role) && !me.has_mfa) return <MfaRequiredPage />;
  if (PUBLIC.includes(path) || path === '/chap-nhan-loi-moi') return <Redirect to="/" />;
  return <UiPrefsProvider><ReauthProvider><Layout><Suspense fallback={<Loading />}><Routes path={path} /></Suspense></Layout></ReauthProvider></UiPrefsProvider>;
}

function Routes({ path }: { path: string }) {
  const perms = usePerms();
  const { me } = useAuth();
  // Chặn mở thẳng bằng địa chỉ trang khi không có quyền (database vẫn chặn dữ liệu — đây chỉ để báo rõ ràng).
  const nav = NAV.find((n) => n.to === path);
  if (me && nav && !navAllowed(nav, perms)) return <div className="empty"><span className="ico">🔒</span>Tài khoản của bạn không được mở mục này. <a href="/">Về Trang chủ</a></div>;
  const person = matchPath('/thanh-vien/:id', path);
  if (person) return <PersonDetailPage id={person.id} />;
  switch (path) {
    case '/': return <Dashboard />;
    case '/thanh-vien': return <PeoplePage />;
    case '/thong-bao': return <NotificationsPage />;
    case '/tai-chinh': return <FinancePage />;
    case '/hoa-don': return <BillsPage />;
    case '/mua-sam': return <ShoppingPage />;
    case '/hop-thu': return <InboxPage />;
    case '/tro-ly': return <AssistantPage />;
    case '/lich': return <CalendarPage />;
    case '/cong-viec': return <TasksPage />;
    case '/suc-khoe': return <HealthPage />;
    case '/giay-to': return <DocumentsPage />;
    case '/kho-bao-mat': return <VaultPage />;
    case '/nha-cua': return <HomePage />;
    case '/so-tay': return <NotebookPage />;
    case '/album': return <AlbumPage />;
    case '/hanh-trinh-cua-be': return <BabyPage />;
    case '/cay-gia-dinh': return <FamilyTreePage />;
    case '/hop-thoi-gian': return <TimeCapsulePage />;
    case '/tai-khoan-gia-dinh': return <FamilyAccountsPage />;
    case '/thung-rac': return <TrashPage />;
    case '/nhat-ky': return <ActivityLogPage />;
    case '/sao-luu': return <BackupPage />;
    case '/bao-mat': return <SecurityPage />;
    case '/cai-dat': return <SettingsPage />;
    case '/the-thong-tin': return <InfoCardPage />;
    case '/tim-kiem': return <SearchPage />;
    case '/phan-quyen': return <PermissionsPage />;
    case '/tinh-trang': return <SystemHealthPage />;
    case '/menu': return <MenuPage />;
    default: return <div className="empty"><span className="ico">🧭</span>Không có trang này. <a href="/">Về Tổng quan</a></div>;
  }
}

export function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}
