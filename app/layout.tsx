import type { Metadata, Viewport } from 'next';
import { Anek_Devanagari, Anek_Latin, Anek_Tamil, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// One family drawn for all three scripts, so a Hindi or Tamil chat looks as cared for as an English one.
const latin = Anek_Latin({ subsets: ['latin'], variable: '--font' });
const hindi = Anek_Devanagari({ subsets: ['devanagari'], variable: '--font-hi', preload: false });
const tamil = Anek_Tamil({ subsets: ['tamil'], variable: '--font-ta', preload: false });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--mono', preload: false });
const title = 'NDR Rescue', description = 'Turns failed deliveries into booked ones, over chat, in the customer’s language.';
export const metadata: Metadata = { title: { default: title, template: `%s | ${title}` }, description, openGraph: { title, description, type: 'website' } };
export const viewport: Viewport = { themeColor: '#06352b' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${latin.variable} ${hindi.variable} ${tamil.variable} ${mono.variable}`}><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>;
}
