import { notFound } from 'next/navigation';

// Any unknown address inside a language (like /ckb/nothing) shows the translated "not found" page.
export default function CatchAll() {
  notFound();
}
