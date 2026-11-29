import type { Metadata } from 'next';
import { ThemeProvider } from '@/components/layout/theme-provider';
import { AdminStudioShell } from '@/components/admin/studio-shell';

export const metadata: Metadata = {title:'Owner Administration',robots:{index:false,follow:false}};

export default function AdminLayout({children}:{children:React.ReactNode}) {
  return <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
    <AdminStudioShell>{children}</AdminStudioShell>
  </ThemeProvider>;
}
