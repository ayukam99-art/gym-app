import { MessageSquareWarning } from 'lucide-react';
import { openWhatsApp } from '../utils/whatsapp';

export default function ReportUiIssueButton() {
  const supportPhone = import.meta.env.VITE_SUPPORT_WHATSAPP;

  if (!supportPhone) return null;

  const handleReport = () => {
    const diagnostics = [
      'UI Issue Report (Customer App)',
      `URL: ${window.location.href}`,
      `Viewport: ${window.innerWidth}x${window.innerHeight}`,
      `Time: ${new Date().toISOString()}`,
      `Agent: ${navigator.userAgent}`,
    ].join('\n');

    openWhatsApp(supportPhone, diagnostics);
  };

  return (
    <button
      onClick={handleReport}
      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-sm font-medium hover:bg-amber-500/20 transition-colors"
    >
      <MessageSquareWarning className="h-4 w-4" />
      Report UI Issue via WhatsApp
    </button>
  );
}
