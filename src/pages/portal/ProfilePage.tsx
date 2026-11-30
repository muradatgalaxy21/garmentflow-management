import { Navigate } from "react-router-dom";

// Profile moved into Settings; App.tsx still routes /client-portal/profile here.
export default function ProfilePage() {
  return <Navigate to="/client-portal/settings" replace />;
}
