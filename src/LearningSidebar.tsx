import type { ReactNode } from "react";
import { Settings } from "lucide-react";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar } from "@/components/ui/sidebar";
import { ProfileSwitch } from "./ProfileSwitch";
import prompthonLogo from "./assets/prompthon-community-light.png";
import prompthonSquareDarkLogo from "./assets/prompthon-square-dark.png";

export function LearningSidebar<T extends string>({ applications, activeId, onSelect, onSettings, groupLabel = "Applications" }: {
  applications: { id: T; name: string; icon: ReactNode }[];
  activeId: string;
  onSelect: (id: T) => void;
  onSettings?: () => void;
  groupLabel?: string;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  function select(id: T) { onSelect(id); if (isMobile) setOpenMobile(false); }
  return <Sidebar collapsible="icon" variant="sidebar" aria-label="Primary applications">
    <SidebarHeader className="h-14 justify-center border-b p-0">
      <div className="flex h-full w-full items-center overflow-hidden pl-3 pr-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0">
        <img className="h-full w-auto max-w-none origin-left scale-[1.18] object-contain object-left group-data-[collapsible=icon]:hidden" src={prompthonLogo} alt="Prompthon Community" />
        <img className="hidden size-11 rounded-lg object-contain group-data-[collapsible=icon]:block" src={prompthonSquareDarkLogo} alt="Prompthon" />
      </div>
    </SidebarHeader>
    <SidebarSeparator />
    <SidebarContent>
      <div className="p-2 group-data-[collapsible=icon]:p-1"><ProfileSwitch /></div>
      <SidebarGroup className="min-h-0 flex-1"><SidebarGroupLabel>{groupLabel}</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>
        {applications.map(application => <SidebarMenuItem key={application.id}><SidebarMenuButton isActive={application.id === activeId} tooltip={application.name} aria-label={`Open ${application.name}`} onClick={() => select(application.id)}>{application.icon}<span>{application.name}</span></SidebarMenuButton></SidebarMenuItem>)}
      </SidebarMenu></SidebarGroupContent></SidebarGroup>
      {onSettings && <SidebarGroup className="mt-auto border-t border-sidebar-border pt-2"><SidebarGroupContent><SidebarMenu><SidebarMenuItem><SidebarMenuButton isActive={activeId === "settings"} tooltip="Settings" aria-label="Open Settings" onClick={() => { onSettings(); if (isMobile) setOpenMobile(false); }}><Settings /><span>Settings</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu></SidebarGroupContent></SidebarGroup>}
    </SidebarContent>
  </Sidebar>;
}
