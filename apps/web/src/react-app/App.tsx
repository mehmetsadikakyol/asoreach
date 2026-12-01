import { Navigate, Route, Routes } from "react-router";
import { AuthContext, useSession } from "./auth";
import Layout from "./Layout";
import AppPage from "./pages/AppPage";
import Charts from "./pages/Charts";
import Keywords from "./pages/Keywords";
import KeywordTracking from "./pages/KeywordTracking";
import Login from "./pages/Login";
import MyApps from "./pages/MyApps";
import Reset from "./pages/Reset";
import SearchAds from "./pages/SearchAds";

export default function App() {
	const { user, refresh, logout } = useSession();
	if (user === undefined) return null;

	if (!user)
		return (
			<Routes>
				<Route index element={<Login mode="login" onSignedIn={refresh} />} />
				<Route path="signup" element={<Login mode="signup" onSignedIn={refresh} />} />
				<Route path="forgot" element={<Login mode="forgot" onSignedIn={refresh} />} />
				<Route path="reset" element={<Reset onSignedIn={refresh} />} />
				<Route path="*" element={<Navigate to="/" replace />} />
			</Routes>
		);

	return (
		<AuthContext value={{ user, logout }}>
			<Routes>
				<Route element={<Layout />}>
					<Route index element={<MyApps />} />
					<Route path="keywords" element={<Keywords />} />
					<Route path="app/:country/:id" element={<AppPage />} />
					<Route path="charts/:chart" element={<Charts />} />
					<Route path="tracking" element={<KeywordTracking />} />
					<Route path="search-ads" element={<SearchAds />} />
					<Route path="*" element={<Navigate to="/" replace />} />
				</Route>
			</Routes>
		</AuthContext>
	);
}
