import { Outlet } from 'react-router-dom';
import ModeBanner from '../components/ModeBanner';
import Sidebar from '../components/Sidebar';

export default function MainLayout() {
  return (
    <div className="flex h-screen bg-surface-muted">
      <Sidebar />
      <main className="thin-scroll flex-1 overflow-y-auto">
        <ModeBanner />
        <Outlet />
      </main>
    </div>
  );
}
