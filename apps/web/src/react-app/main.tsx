import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./index.css";
import Layout from "./Layout";
import AppPage from "./pages/AppPage";
import Home from "./pages/Home";
import Keywords from "./pages/Keywords";

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<BrowserRouter>
			<Routes>
				<Route element={<Layout />}>
					<Route index element={<Home />} />
					<Route path="keywords" element={<Keywords />} />
					<Route path="app/:country/:id" element={<AppPage />} />
				</Route>
			</Routes>
		</BrowserRouter>
	</StrictMode>,
);
