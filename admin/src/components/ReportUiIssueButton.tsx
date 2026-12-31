import { MessageSquareWarning } from 'lucide-react';
import { openWhatsApp } from '../utils/whatsapp';

interface Props {
  compact?: boolean;
}

export default function ReportUiIssueButton({ compact = false }: Props) {
  const supportPhone = import.meta.env.VITE_SUPPORT_WHATSAPP;

  if (!supportPhone) return null;

  const handleReport = () => {
    const diagnostics = [
      'UI Issue Report (Admin CRM)',
      `URL: ${window.location.href}`,
      `Viewport: ${window.innerWidth}x${window.innerHeight}`,
      `Time: ${new Date().toISOString()}`,
      `Agent: ${navigator.userAgent}`,
    ].join('\n');

    openWhatsApp(supportPhone, diagnostics);
  };

  if (compact) {
    return (
      <button
        onClick={handleReport}
        className="p-2 rounded-lg text-amber-400 hover:bg-slate-800 transition-colors"
        title="Report UI issue via WhatsApp"
        aria-label="Report UI issue"
      >
        <MessageSquareWarning className="h-4 w-4" />
      </button>
    );
  }

  return (
    <button
      onClick={handleReport}
      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-amber-400 hover:bg-slate-800 transition-colors"
    >
      <MessageSquareWarning className="h-4 w-4" />
      Report UI Issue
    </button>
  );
}
