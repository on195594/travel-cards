import { ThemeToggle } from "@/components/theme-toggle";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <ThemeToggle floating />
    </>
  );
}
