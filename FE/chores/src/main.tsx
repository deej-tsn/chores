import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import DogChores from "./pages/DogChores.tsx";
import FoodCalendar from "./pages/FoodCalendar.tsx";
import HomeChores from "./pages/HomeChores.tsx";
import { BrowserRouter, Navigate, Route } from "react-router";
import { Routes } from "react-router";
import Settings from "./pages/Settings.tsx";
import Login from "./pages/Login.tsx";
import { UserProvider } from "./context/UserContext.ts";
import ProtectedRoute from "./components/ProtectedRoute.tsx";
import { EditPanelProvider } from "./context/EditContext.ts";
import SignUp from "./pages/SignUp.tsx";
import StatsPage from "./pages/Stats.tsx";
import ProtectedAdminRoute from "./components/ProtectedAdminRoute.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UserProvider>
      <EditPanelProvider>
        <BrowserRouter>
          <Routes>
            <Route index element={<Navigate to="/login" />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/chores/dog-walking" element={<DogChores />} />
              <Route path="/chores/home" element={<HomeChores />} />
              <Route path="/chores/food" element={<FoodCalendar />} />
              <Route
                path="/home"
                element={<Navigate to="/chores/dog-walking" replace />}
              />

              <Route path="/settings" element={<Settings />} />
            </Route>

            <Route element={<ProtectedAdminRoute/>}>
              <Route path="/stats" element={<StatsPage/>}/>
            </Route>

            <Route path="/login" element={<Login />} />
            <Route path="/sign-up" element={<SignUp />} />
          </Routes>
        </BrowserRouter>
      </EditPanelProvider>
    </UserProvider>
  </StrictMode>,
);
