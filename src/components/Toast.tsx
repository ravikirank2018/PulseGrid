import { CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'warning';
  text: string;
}

interface ToastProps {
  messages: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ messages, onDismiss }: ToastProps) {
  if (messages.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-md flex-col gap-2"
    >
      {messages.map((msg) => {
        const toneStyles =
          msg.tone === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : msg.tone === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-rose-200 bg-rose-50 text-rose-900';
        const Icon =
          msg.tone === 'success'
            ? CheckCircle2
            : msg.tone === 'warning'
              ? AlertTriangle
              : XCircle;
        return (
          <div
            key={msg.id}
            className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm shadow-lg ${toneStyles}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 leading-snug">{msg.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(msg.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
