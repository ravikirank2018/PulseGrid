import { useState, type FormEvent } from 'react';
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
import { hubApi } from '../api/hubClient';

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
  mode?: 'gemini' | 'local-engine';
}

export function AssistantChatbot({ programId }: { programId?: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: 'Hi! Ask me about courses, faculty, timetables, placement scores, nearby hackathons, startups, higher ed paths, research papers, or the question bank.',
      mode: 'local-engine',
    },
  ]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setBusy(true);
    try {
      const res = await hubApi.assistantChat(programId, trimmed);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, mode: res.mode },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Sorry, could not reach the assistant right now.' },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open ? (
        <div className="flex h-[460px] w-[340px] max-w-[92vw] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-[#d8e4c5] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-slate-950">Academic Assistant</div>
                <div className="text-[10px] text-slate-700">Live Atlas context</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full bg-white/70 p-1.5 text-slate-700 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#f6f8fa] p-3 text-xs">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'ml-8 bg-slate-900 text-white'
                    : 'mr-6 bg-white text-slate-800 shadow-xs ring-1 ring-slate-200/70'
                }`}
              >
                {m.text.replace(/\*\*/g, '')}
                {m.role === 'assistant' && m.mode && (
                  <div className="mt-1 text-[9px] uppercase tracking-wider text-slate-400">
                    {m.mode === 'gemini' ? 'Powered by Gemini' : 'Grounded Atlas Engine'}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="mr-10 rounded-2xl bg-white px-3.5 py-2 text-slate-400">
                Thinking…
              </div>
            )}
          </div>

          <div className="flex gap-1 overflow-x-auto border-t border-slate-100 bg-white px-3 pt-2 pb-1">
            {['Placement scores', 'Hackathons', 'Research count'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void send(chip)}
                className="shrink-0 rounded-full bg-[#f8df72]/80 px-2.5 py-1 text-[10px] font-bold text-slate-900 hover:bg-[#f8df72]"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2 bg-white p-3 pt-1">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything…"
              className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs outline-none focus:border-blue-400"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-slate-950 px-4 py-3 text-xs font-bold text-white shadow-lg transition hover:bg-slate-800"
        >
          <MessageCircle className="h-4 w-4 text-[#f8df72]" />
          Ask AI Assistant
        </button>
      )}
    </div>
  );
}
