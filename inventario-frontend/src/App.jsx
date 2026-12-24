import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import Layout from "./components/Layout.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Today from "./pages/Today.jsx";
import Items from "./pages/Items.jsx";
import KitDetail from "./pages/KitDetail.jsx";
import UnitDetail from "./pages/UnitDetail.jsx";
import Loans from "./pages/Loans.jsx";
import Schools from "./pages/Schools.jsx";
import Sessions from "./pages/Sessions.jsx";
import SessionDetail from "./pages/SessionDetail.jsx";
import Reports from "./pages/Reports.jsx";
import Users from "./pages/Users.jsx";
import Verification from "./pages/Verification.jsx";

function Protected({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function AdminOnly({ children }) {
  const { user } = useAuth();
  return user.role === "ADMIN" ? children : <Navigate to="/" replace />;
}

function StaffOnly({ children }) {
  const { user } = useAuth();
  return user.role !== "ADMIN" ? children : <Navigate to="/dashboard" replace />;
}

function ManageOnly({ children }) {
  const { user } = useAuth();
  return ["ADMIN", "ENCARGADO"].includes(user.role) ? children : <Navigate to="/" replace />;
}

// Cada rol entra a su vista: el admin a las estadísticas, el resto al registro del día
function Home() {
  const { user } = useAuth();
  return <Navigate to={user.role === "ADMIN" ? "/dashboard" : "/hoy"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="/" element={<Home />} />
        <Route path="/dashboard" element={<AdminOnly><Dashboard /></AdminOnly>} />
        <Route path="/users" element={<AdminOnly><Users /></AdminOnly>} />
        <Route path="/sessions" element={<AdminOnly><Sessions /></AdminOnly>} />
        <Route path="/hoy" element={<Today />} />
        <Route path="/sessions/:id" element={<SessionDetail />} />
        <Route path="/items" element={<Items />} />
        <Route path="/loans" element={<AdminOnly><Loans /></AdminOnly>} />
        <Route path="/kits/:id" element={<KitDetail />} />
        <Route path="/units/:id" element={<UnitDetail />} />
        <Route path="/schools" element={<Schools />} />
        <Route path="/verification" element={<ManageOnly><Verification /></ManageOnly>} />
        <Route path="/reports" element={<StaffOnly><Reports /></StaffOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
