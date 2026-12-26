'use client';
import { useEffect, useRef } from 'react';

const TZ = { timeZone: 'Asia/Kolkata' } as const;
export const time = (at: string) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', ...TZ });
export const day = (at: string) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...TZ });

export interface Detail {
  id: string; status: string; control: string; stage: string; language: string; source: string; humanReason: string | null; call: 'ringing' | 'answered' | 'missed' | 'ended' | null; voice: boolean; drill: boolean;
  shipment: { awb: string; brand: string; reason: string; remark: string; attempt: number; amount: number; payment: string; tms: string; next: { date: string; slot: string } | null; name: string; phone: string; city: string; address: string; items: string };
  messages: { id: number; sender: 'bot' | 'customer' | 'ops'; text: string; at: string }[];
  events: { id: number; at: string; kind: string; detail: string }[];
}

/** So that a screen reader uses the right voice. The first message can hold two languages, one in each paragraph. */
const langOf = (t: string) => (/[\u0900-\u097f]/.test(t) ? 'hi' : /[\u0b80-\u0bff]/.test(t) ? 'ta' : undefined);

export function Messages({ list, pending }: { list: Detail['messages']; pending?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [list.length, pending]);
  return (
    <div className="log" ref={box} role="log" aria-label="Conversation" tabIndex={0}>
      {list.map((m) => (
        <div key={m.id} className={`msg ${m.sender}`}><span className="sr">{m.sender === 'ops' ? 'Desk' : m.sender === 'bot' ? 'Assistant' : 'Customer'}: </span>{m.text.split('\n\n').map((p, i) => <span key={i} lang={langOf(p)}>{i ? '\n\n' : ''}{p}</span>)}
          <time dateTime={m.at}>{m.sender === 'ops' ? 'Desk, ' : ''}{time(m.at)}</time></div>
      ))}
      {pending && <div className="msg customer">{pending}<time>Sending</time></div>}
      {!list.length && <p className="muted">No messages. This customer has opted out.</p>}
    </div>
  );
}

export function Timeline({ events }: { events: Detail['events'] }) {
  const NAMES: Record<string, string> = { ndr_received: 'Delivery failed', contacted: 'Customer contacted', customer_message: '', bot_message: 'Bot', pincode_checked: 'Pincode checked', handover: 'Handed to a person', reminder: '', closed: '', call: '', read: '', proof: 'Checked in the TMS' };
  return (
    <ol className="line">
      {events.map((e) => <li key={e.id} className={e.kind}><span>{NAMES[e.kind] ? `${NAMES[e.kind]}: ` : ''}{e.detail.replaceAll('_', ' ').replace(/^[A-Z ]+$/, (s) => s.toLowerCase())}</span><time dateTime={e.at}>{day(e.at)}</time></li>)}
    </ol>
  );
}
