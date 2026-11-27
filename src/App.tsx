// Điều hướng + kiểm tra trạng thái tài khoản trước khi vào ứng dụng.
import { AlbumPage } from './pages/Album';
import { AssistantPage } from './pages/Assistant';
import { InboxPage } from './pages/Inbox';
import { CalendarPage } from './pages/Calendar';
import { DocumentsPage } from './pages/Documents';
import { HealthPage } from './pages/Health';
import { HomePage } from './pages/Home';
import { NotebookPage } from './pages/Notebook';
import { TasksPage } from './pages/Tasks';
import { VaultPage } from './pages/Vault';
import { BabyPage } from './pages/Baby';
import { FamilyTreePage } from './pages/FamilyTree';
import { TimeCapsulePage } from './pages/TimeCapsule';
import { AuthProvider, useAuth } from './lib/auth';
import { configError } from './lib/supabase';
import { matchPath, Redirect, RouterProvider, useRouter } from './lib/router';
import { Layout, MenuPage } from './ui/Layout';
import { Loading, ToastProvider } from './ui/kit';
import { AcceptInvitePage, AuthLayout, BootstrapPage, ForgotPasswordPage, LoginPage, NoFamilyPage, ResetPasswordPage } from './pages/AuthPages';
import { MfaChallengePage, MfaRequiredPage } from './pages/MfaPages';
import { Dashboard } from './pages/Dashboard';
import { PeoplePage } from './pages/People';
import { PersonDetailPage } from './pages/PersonDetail';
import { FamilyAccountsPage } from './pages/FamilyAccounts';
import { SecurityPage } from './pages/Security';
import { ActivityLogPage, BackupPage, NotificationsPage, SettingsPage, TrashPage } from './pages/AdminPages';
import { FinancePage } from './pages/Finance';
import { BillsPage } from './pages/Bills';
import { ShoppingPage } from './pages/Shopping';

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
  return <Layout><Routes path={path} /></Layout>;
}

function Routes({ path }: { path: string }) {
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
