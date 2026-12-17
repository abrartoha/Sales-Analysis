import { Suspense, lazy } from "react";
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import { AppProvider, useApp } from "./context/AppContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { StaffAuthProvider, useStaffAuth } from "./context/StaffAuthContext";
import { ToastProvider } from "./context/ToastContext";
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";

// Everything behind the dashboard is loaded on first visit, which keeps the
// initial download small (the charting and PDF libraries are large).
const Analytics = lazy(() => import("./pages/Analytics"));
const AIInsights = lazy(() => import("./pages/AIInsights"));
const Chat = lazy(() => import("./pages/Chat"));
const Orders = lazy(() => import("./pages/Orders"));
const Products = lazy(() => import("./pages/Products"));
const Customers = lazy(() => import("./pages/Customers"));
const Marketing = lazy(() => import("./pages/Marketing"));
const Branches = lazy(() => import("./pages/Branches"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Staff = lazy(() => import("./pages/Staff"));
const Roster = lazy(() => import("./pages/Roster"));
const AvailabilityAdmin = lazy(() => import("./pages/AvailabilityAdmin"));
const BusinessOverview = lazy(() => import("./pages/BusinessOverview"));
const Invoices = lazy(() => import("./pages/Invoices"));
const Compliance = lazy(() => import("./pages/Compliance"));
const Reports = lazy(() => import("./pages/Reports"));
const AvailabilityForm = lazy(() => import("./pages/AvailabilityForm"));
const StaffLogin = lazy(() => import("./pages/StaffLogin"));
const StaffPortal = lazy(() => import("./pages/StaffPortal"));

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center" role="status">
      <div className="text-center">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-slate-400 text-sm">Loading InsightBrew…</p>
      </div>
    </div>
  );
}

function PageLoader() {
  return (
    <div className="flex justify-center py-24" role="status" aria-label="Loading page">
      <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function AppLayout() {
  const { mobileSidebarOpen, closeMobileSidebar } = useApp();
  const location = useLocation();

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-slate-900 text-gray-800 dark:text-slate-200 font-sans">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={closeMobileSidebar}
          aria-hidden="true"
        />
      )}
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <Header />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/ai-insights" element={<AIInsights />} />
                <Route path="/chat" element={<Chat />} />
                <Route path="/orders" element={<Orders />} />
                <Route path="/products" element={<Products />} />
                <Route path="/customers" element={<Customers />} />
                <Route path="/marketing" element={<Marketing />} />
                <Route path="/branches" element={<Branches />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/staff" element={<Staff />} />
                <Route path="/roster" element={<Roster />} />
                <Route path="/availability" element={<AvailabilityAdmin />} />
                <Route path="/business-overview" element={<BusinessOverview />} />
                <Route path="/invoices" element={<Invoices />} />
                <Route path="/compliance" element={<Compliance />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/login" element={<Navigate to="/" replace />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

function ProtectedApp() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <FullScreenLoader />;

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/availability-form" element={<AvailabilityForm />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <AppProvider>
      <Routes>
        <Route path="/availability-form" element={<AvailabilityForm />} />
        <Route path="/*" element={<AppLayout />} />
      </Routes>
    </AppProvider>
  );
}

function StaffPortalEntry() {
  const { staffUser, isLoading } = useStaffAuth();

  if (isLoading) return <FullScreenLoader />;
  if (!staffUser) {
    return (
      <Routes>
        <Route index element={<StaffLogin />} />
        <Route path="*" element={<Navigate to="/staff_login" replace />} />
      </Routes>
    );
  }
  return <StaffPortal />;
}

export default function App() {
  return (
    <Router>
      <ToastProvider>
        <Suspense fallback={<FullScreenLoader />}>
          <Routes>
            {/* The staff portal has its own sign-in and its own session. */}
            <Route
              path="/staff_login/*"
              element={
                <StaffAuthProvider>
                  <StaffPortalEntry />
                </StaffAuthProvider>
              }
            />
            <Route
              path="/*"
              element={
                <AuthProvider>
                  <ProtectedApp />
                </AuthProvider>
              }
            />
          </Routes>
        </Suspense>
      </ToastProvider>
    </Router>
  );
}
