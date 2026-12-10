import { createContext, useContext, useState, type ReactNode } from "react";

export const ROLES = ["Tax Officer", "Data Protection Officer", "System Admin"] as const;
export type Role = (typeof ROLES)[number];

const Ctx = createContext<{ role: Role; setRole: (r: Role) => void }>({ role: "Tax Officer", setRole: () => {} });

export function RoleProvider({ children, initialRole = "Tax Officer" }: { children: ReactNode; initialRole?: Role }) {
  const [role, setRole] = useState<Role>(initialRole);
  return <Ctx.Provider value={{ role, setRole }}>{children}</Ctx.Provider>;
}
export const useRole = () => useContext(Ctx);
