import { createContext, useContext } from "react";
import { ArrowLeftRight } from "lucide-react";

export const ProfileContext = createContext({ profile: "Stella", switchProfile: () => {} });

export function ProfileSwitch() {
  const { profile, switchProfile } = useContext(ProfileContext);
  const next = profile === "Stella" ? "Arena" : "Stella";
  return <button className="profile-switch" onClick={switchProfile} aria-label={`Switch to ${next}`} title={`切换到 ${next}`}>
    <span className={`profile-avatar ${profile === "Arena" ? "is-arena" : ""}`}>{profile[0]}</span>
    <span className="profile-switch-copy"><small>PROFILE</small><strong>{profile}</strong></span>
    <ArrowLeftRight size={16} />
  </button>;
}
