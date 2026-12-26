import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { RootState } from '../app/store';
import type { User } from '../features/auth/authApi';

export default function ProtectedRoute({ roles }: { roles?: User['role'][] }) {
  const user = useSelector((state: RootState) => state.auth.user);
  const { pathname, search, hash } = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ returnTo: pathname + search + hash }} />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />;
  }
  return <Outlet />;
}
