import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminAttendees from './pages/AdminAttendees.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import AdminEventForm from './pages/AdminEventForm.jsx';
import EventDetail from './pages/EventDetail.jsx';
import EventList from './pages/EventList.jsx';
import Register from './pages/Register.jsx';
import RequireAdmin from './pages/RequireAdmin.jsx';
import StaffLogin from './pages/StaffLogin.jsx';
import Ticket from './pages/Ticket.jsx';
import './styles.css';

// The scanner pulls in the QR library; load it only for staff who open it.
const Scanner = lazy(() => import('./pages/Scanner.jsx'));

const staff = (page) => <RequireAdmin>{page}</RequireAdmin>;

// No <StrictMode>: its double-mount in development starts the camera twice.
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      {/* Attendees */}
      <Route path="/" element={<EventList />} />
      <Route path="/events/:id" element={<EventDetail />} />
      <Route path="/events/:id/register" element={<Register />} />
      <Route path="/tickets/:code" element={<Ticket />} />

      {/* Staff and admin */}
      <Route path="/staff/login" element={<StaffLogin />} />
      <Route path="/staff/checkin" element={staff(<Suspense fallback={null}><Scanner /></Suspense>)} />
      <Route path="/admin" element={staff(<AdminDashboard />)} />
      <Route path="/admin/events/new" element={staff(<AdminEventForm />)} />
      <Route path="/admin/events/:id" element={staff(<AdminAttendees />)} />
      <Route path="/admin/events/:id/edit" element={staff(<AdminEventForm />)} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>,
);
