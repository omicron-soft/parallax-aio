// A template remounts on every navigation, so each page plays its fade-in (see Page: the top bar does not fade).
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
