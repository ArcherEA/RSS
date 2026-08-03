import SettingsSidebar from "@/components/SettingsSidebar";
import { Outlet } from "react-router-dom";

export default function SettingsPage() {
    return (
        <div className="flex h-screen overflow-hidden bg-white text-zinc-900">
            <SettingsSidebar />
            <div className="flex-1 overflow-y-auto">
                <Outlet />                {/* the matched panel renders here */}
            </div>

        </div>
    )
}