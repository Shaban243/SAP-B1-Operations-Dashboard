import { Navigate, Route, Routes } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import MainLayout from './pages/MainLayout';
import ProtectedRoute from './components/ProtectedRoute';

import CustomerTab from './pages/tabs/CustomerTab';
import VendorTab from './pages/tabs/VendorTab';
import PurchaseTab from './pages/tabs/PurchaseTab';
import ProductionTab from './pages/tabs/ProductionTab';
import SalesDashboard from './pages/dashboards/SalesDashboard';
import FinanceDashboard from './pages/dashboards/FinanceDashboard';
import InventoryDashboard from './pages/dashboards/InventoryDashboard';
import AssistantPage from './pages/AssistantPage';
import WhatsAppSyncPage from './pages/WhatsAppSyncPage';
import EmailSyncPage from './pages/EmailSyncPage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<MainLayout />}>
          <Route index element={<Navigate to="sales" replace />} />
          <Route path="customers" element={<CustomerTab />} />
          <Route path="vendors" element={<VendorTab />} />
          <Route path="sales" element={<SalesDashboard />} />
          <Route path="purchase" element={<PurchaseTab />} />
          <Route path="inventory" element={<InventoryDashboard />} />
          <Route path="finance" element={<FinanceDashboard />} />
          <Route path="production" element={<ProductionTab />} />
          <Route path="email" element={<EmailSyncPage />} />
          <Route path="whatsapp" element={<WhatsAppSyncPage />} />
          <Route path="assistant" element={<AssistantPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
