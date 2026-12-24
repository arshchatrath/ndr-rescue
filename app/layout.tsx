import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const sans = Geist({ subsets: ['latin'], variable: '--font' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--mono' });
export const metadata: Metadata = { title: 'NDR Rescue', description: 'Turns failed deliveries into booked ones, over chat, in the customer’s language.' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${mono.variable}`}><body>{children}</body></html>;
}
