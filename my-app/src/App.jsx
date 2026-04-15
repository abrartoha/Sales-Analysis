import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AppProvider, useApp } from "./context/AppContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { StaffAuthProvider, useStaffAuth } from "./context/StaffAuthContext";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import Dashboard from "./pages/Dashboard";
import Analytics from "./pages/Analytics";
import Products from "./pages/Products";
import Inventory from "./pages/Inventory";
import Customers from "./pages/Customers";
import AIInsights from "./pages/AIInsights";
import Chat from "./pages/Chat";
import Reports from "./pages/Reports";
import Invoices from "./pages/Invoices";
import Marketing from "./pages/Marketing";
import Branches from "./pages/Branches";
import Staff from "./pages/Staff";
import Roster from "./pages/Roster";
import Compliance from "./pages/Compliance";
import BusinessOverview from "./pages/BusinessOverview";
import AvailabilityAdmin from "./pages/AvailabilityAdmin";
import AvailabilityForm from "./pages/AvailabilityForm";
import Login from "./pages/Login";
import StaffLogin from "./pages/StaffLogin";
import StaffPortal from "./pages/StaffPortal";

function AppLayout() {
  const { darkMode, mobileSidebarOpen, closeMobileSidebar } = useApp();

  return (
    <div className={darkMode ? "dark" : ""}>
      <div className="flex h-screen bg-gray-50 dark:bg-slate-900 text-gray-800 dark:text-slate-200 font-sans">
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />
        )}
        <Sidebar />
        <main className="flex-1 flex flex-col overflow-hidden min-w-0">
          <Header />
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/products" element={<Products />} />
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/ai-insights" element={<AIInsights />} />
              <Route path="/chat" element={<Chat />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/invoices" element={<Invoices />} />
              <Route path="/marketing" element={<Marketing />} />
              <Route path="/branches" element={<Branches />} />
              <Route path="/staff" element={<Staff />} />
              <Route path="/roster" element={<Roster />} />
              <Route path="/compliance" element={<Compliance />} />
              <Route path="/availability" element={<AvailabilityAdmin />} />
              <Route path="/business-overview" element={<BusinessOverview />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}

function ProtectedApp() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Loading InsightBrew...</p>
        </div>
      </div>
    );
  }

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

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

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
      <Routes>
        {/* Staff portal — completely separate auth context */}
        <Route
          path="/staff_login/*"
          element={
            <StaffAuthProvider>
              <StaffPortalEntry />
            </StaffAuthProvider>
          }
        />
        {/* Admin app */}
        <Route
          path="/*"
          element={
            <AuthProvider>
              <ProtectedApp />
            </AuthProvider>
          }
        />
      </Routes>
    </Router>
  );
}
