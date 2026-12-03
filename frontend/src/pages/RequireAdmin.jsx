import { Navigate, useLocation } from 'react-router-dom';
import { adminSession } from '../api.js';

// Sends staff to the login page if they haven't entered the password yet.
export default function RequireAdmin({ children }) {
  const location = useLocation();
  if (!adminSession.get()) {
    return <Navigate to={`/staff/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return children;
}
