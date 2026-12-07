'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/admin/Avatar';
import { AnimateIcon, PencilEdit02 } from '@/components/icons/animated';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { useRouter } from '@/i18n/navigation';
import { saveMyAvatar, saveStudentAvatar } from '@/lib/actions/avatar';
import type { ActionFail } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';
import { AVATAR_SETS, avatarKey, avatarSet, avatarSrc, type AvatarKind } from '@/lib/avatars';

/**
 * The person's drawn avatar with a small "change" badge. Tapping it opens the 12 avatars of their set;
 * one tap saves. `studentId` = an admin choosing for a child; without it the person chooses their own.
 */
export function AvatarPicker({ kind, id, avatar, studentId }: { kind: AvatarKind; id: string; avatar: string | null; studentId?: string }) {
  const t = useTranslations('avatar');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(avatarKey(kind, id, avatar));
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);

  async function choose(key: string) {
    if (key === current) {
      setOpen(false);
      return;
    }
    setBusy(key);
    setProblem(null);
    try {
      const result = studentId ? await saveStudentAvatar({ studentId, key }) : await saveMyAvatar(key);
      if (!result.ok) {
        setProblem(result);
        return;
      }
      setCurrent(key);
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <AnimateIcon animateOnHover animateOnTap asChild>
        <button
          type="button"
          className="avatar-edit"
          onClick={() => {
            setSaved(false);
            setProblem(null);
            setOpen(true);
          }}
        >
          <span className="relative">
            <Avatar kind={kind} id={id} avatar={current} size="xl" />
            <span className="avatar-edit-badge" aria-hidden>
              <PencilEdit02 size={14} />
            </span>
          </span>
          <span className="text-sm font-medium text-accent">{t('change')}</span>
        </button>
      </AnimateIcon>
      <span className="sr-only" role="status">
        {saved ? t('saved') : ''}
      </span>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('title')} closeLabel={tc('close')}>
        <p className="mb-4 text-muted">{studentId ? t('hintStudent') : t('hintSelf')}</p>
        <div className="grid grid-cols-4 gap-3" role="radiogroup" aria-label={t('title')}>
          {AVATAR_SETS[avatarSet(kind)].map((key, index) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={key === current}
              aria-label={t('choose', { n: index + 1 })}
              className="avatar-choice"
              data-set={avatarSet(kind)}
              disabled={busy !== null}
              onClick={() => void choose(key)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny local SVG */}
              <img src={avatarSrc(key)} alt="" width={72} height={72} className={busy === key ? 'animate-pulse' : ''} />
            </button>
          ))}
        </div>
        {problem ? (
          <div className="mt-4">
            <Notice tone="error">{errorText(problem)}</Notice>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
