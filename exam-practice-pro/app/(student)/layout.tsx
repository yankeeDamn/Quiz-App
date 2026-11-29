import { ThemeProvider } from '@/components/layout/theme-provider';
import { FloatingWhatsApp } from '@/components/mocks/whatsapp-button';

// Existing student pages retain their own navigation and exam-specific chrome.
export default function StudentLayout({children}:{children:React.ReactNode}) {
  return <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
    {children}
    <FloatingWhatsApp />
  </ThemeProvider>;
}
